import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import { Diplomat } from '../../../server/game/bots/llm/Diplomat';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import type { IPlanAnswer } from '../../../server/game/bots/llm/Prompts';
import { PlanStance } from '../../../server/game/bots/llm/Prompts';
import type { IStance } from '../../../server/game/bots/llm/Stance';
import { buildStance, DEFAULT_STANCE_WEIGHTS, stanceBias } from '../../../server/game/bots/llm/Stance';
import { describeTable } from '../../../server/game/bots/llm/TableDescriber';
import { DiplomatStrategy } from '../../../server/game/bots/strategies/DiplomatStrategy';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import { LlmFailure, LlmRequestPriority } from '../../../server/utils/llm/LlmClient';
import { FakeLlmClient } from '../../helpers/server/FakeLlmClient';
import { TestScheduler } from '../../helpers/server/TestScheduler';

// Track L (LLM bots), L3: the plan a model makes in the background, and Hard playing by it
describe('Diplomat bot', function () {
    integration(function (contextRef) {
        const plan = (players: Record<string, PlanStance>, rest: Partial<IPlanAnswer> = {}): IPlanAnswer => ({
            read: 'Player 2 leads.',
            players: Object.fromEntries(Object.entries(players).map(([handle, stance]) => [handle, { why: 'Because.', stance }])),
            protect: [],
            focus: [],
            play: [],
            hold: [],
            proposal: null,
            ...rest,
        });
        const neutral = plan({ P2: PlanStance.Neutral, P3: PlanStance.Neutral });

        const tableFor = (player: { player: any }) => describeTable(new BotBoardView(contextRef.context.game, player.player));

        /** The handle the table gives a card */
        const handleOf = (table: ReturnType<typeof describeTable>, card: unknown) => [...table.handles.cards].find(([, other]) => other === card)?.[0];

        describe('reading the model\'s plan', function () {
            it('names players by id and cards by uuid, and drops handles the table doesn\'t have', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['atst', 'vanquish'], groundArena: ['wampa'], hasInitiative: true },
                    player2: { groundArena: ['battlefield-marine'] },
                    player3: {},
                });
                const { context } = contextRef;
                const table = tableFor(context.player1);

                const stance = buildStance(plan({ P2: PlanStance.Target, P3: PlanStance.Ally, P9: PlanStance.Rival }, {
                    protect: [handleOf(table, context.wampa)],
                    focus: [handleOf(table, context.battlefieldMarine), 'U9'],
                    play: [handleOf(table, context.atst)],
                    hold: [handleOf(table, context.vanquish), handleOf(table, context.atst)],
                    proposal: { to: 'P3', say: 'Deal?', terms: [] },
                }), table, context.game);

                expect([...stance.players].map(([id, { stance: towards }]) => [id, towards])).toEqual([
                    [context.player2.player.id, PlanStance.Target],
                    [context.player3.player.id, PlanStance.Ally],
                ]);
                expect([...stance.protect]).toEqual([context.wampa.uuid]);
                expect([...stance.focus]).toEqual([context.battlefieldMarine.uuid]);
                expect([...stance.play]).toEqual([context.atst.uuid]);
                // a card it means both to play and to hold is one to play
                expect([...stance.hold]).toEqual([context.vanquish.uuid]);
                expect(stance.proposal).toEqual({ to: context.player3.player.id, say: 'Deal?' });
                expect(stance.roundNumber).toBe(context.game.roundNumber);

                const bias = stanceBias(stance);
                expect(bias.playerWeights.get(context.player2.player.id)).toBe(DEFAULT_STANCE_WEIGHTS.players[PlanStance.Target]);
                expect(bias.unitBonuses.get(context.battlefieldMarine.uuid)).toBe(DEFAULT_STANCE_WEIGHTS.focus);
                expect(bias.handCardBonuses.get(context.vanquish.uuid)).toBe(-DEFAULT_STANCE_WEIGHTS.hold);
            });
        });

        describe('playing by the plan', function () {
            const stanceFrom = (answer: IPlanAnswer): IStance => buildStance(answer, tableFor(contextRef.context.player1), contextRef.context.game);
            const botWith = (strategy: HardStrategy) => new BotPlayer(contextRef.context.game, contextRef.context.player1.player.id, strategy, seedrandom('diplomat'));

            /** Lets player1's bot play its action, until it has nothing left to answer */
            const takeAction = (strategy: HardStrategy) => {
                const bot = botWith(strategy);
                for (let choice = bot.decide(), answers = 0; choice && answers < 30; choice = bot.decide(), answers++) {
                    bot.sendCommand(choice.command);
                }
            };

            /** player2 and player3 have the same board, so only the plan can choose between them */
            const setupTwinOpponentsAsync = () => contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['atst'], resources: 0, hasInitiative: true },
                player2: { groundArena: ['death-star-stormtrooper', 'wampa'] },
                player3: { groundArena: ['death-star-stormtrooper', 'wampa'] },
            });

            for (const target of ['player2', 'player3'] as const) {
                it(`goes after ${target}, whom it means to, when there is nothing else between them`, async function () {
                    await setupTwinOpponentsAsync();
                    const { context } = contextRef;
                    const other = target === 'player2' ? 'player3' : 'player2';
                    const handles = { player2: 'P2', player3: 'P3' };
                    const stance = stanceFrom(plan({ [handles[target]]: PlanStance.Target, [handles[other]]: PlanStance.Ally }));
                    const unitsLeft = (player: 'player2' | 'player3') => context[player].player.getArenaUnits().length;

                    // without looking ahead, where who answers first would tell the two apart
                    takeAction(new DiplomatStrategy({ stance }, { lookAhead: 0 }));

                    expect(unitsLeft(target)).toBe(1);
                    expect(unitsLeft(other)).toBe(2);
                });
            }

            it('plays the card it means to play now rather than the one it means to hold', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['battlefield-marine', 'echo-base-defender'], resources: 10, hasInitiative: true },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;
                const table = tableFor(context.player1);
                const [marine, defender] = [handleOf(table, context.battlefieldMarine), handleOf(table, context.echoBaseDefender)];
                // weighed so heavily that no counter or attack is worth more
                const choose = (answer: Partial<IPlanAnswer>) => botWith(new DiplomatStrategy(
                    { stance: stanceFrom(plan({ P2: PlanStance.Neutral, P3: PlanStance.Neutral }, answer)) },
                    { stanceWeights: { play: 50, hold: 50 } }
                )).decide().cardUuid;

                expect(choose({ play: [marine], hold: [defender] })).toBe(context.battlefieldMarine.uuid);
                expect(choose({ play: [defender], hold: [marine] })).toBe(context.echoBaseDefender.uuid);
            });

            it('plays exactly as Hard without a plan', async function () {
                await setupTwinOpponentsAsync();

                const asHard = botWith(new HardStrategy()).decide();
                const asDiplomat = botWith(new DiplomatStrategy(null)).decide();

                // a choice's prompt uuid changes whenever the action window reopens, as it does after thinking
                expect(asDiplomat.cardUuid).toBe(asHard.cardUuid);
                expect(asDiplomat.label).toBe(asHard.label);
            });
        });

        describe('planning in the background', function () {
            /** A Diplomat in player1's seat, with the model and the clock in the spec's hands */
            const startDiplomat = () => {
                const client = new FakeLlmClient();
                const scheduler = new TestScheduler();
                const errors: Error[] = [];
                const changes: boolean[] = [];
                const diplomat: Diplomat = new Diplomat(contextRef.context.game, contextRef.context.player1.player.id, getBotPersona(BotPersonaName.K2SO), client, scheduler, {
                    onChanged: () => changes.push(diplomat.isPlanning),
                    onError: (error) => errors.push(error),
                });
                const waitAsync = () => scheduler.advanceAsync(Diplomat.PlanDelayMs);
                return { client, diplomat, errors, changes, waitAsync };
            };

            const setupBoardAsync = () => contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['wampa'], hasInitiative: true },
                player2: { hand: ['superlaser-blast'] },
                player3: {},
            });

            /** As the lobby does after anything happens: an action later */
            const nextAction = (diplomat: Diplomat, by = 1) => {
                contextRef.context.game.actionNumber += by;
                diplomat.onStateChanged();
            };

            it('asks for a plan a moment after the table changes, once however often it is told, and has none until the model answers', async function () {
                await setupBoardAsync();
                const { client, diplomat, changes, errors, waitAsync } = startDiplomat();

                diplomat.onStateChanged();
                diplomat.onStateChanged();
                expect(client.requests.length).toBe(0);
                await waitAsync();
                diplomat.onStateChanged();
                await waitAsync();

                expect(client.requests.length).toBe(1);
                expect(client.lastRequest.request.priority).toBe(LlmRequestPriority.Plan);
                expect(diplomat.isPlanning).toBeTrue();
                expect(diplomat.stance).toBeNull();

                // the bot's own hand is in the question, and nobody else's
                const asked = client.lastRequest.request.messages.map((message) => message.content).join('\n');
                expect(asked).toContain('Wampa');
                expect(asked).not.toContain('Superlaser Blast');

                await client.lastRequest.answerAsync(neutral);
                expect(diplomat.stance?.read).toBe(neutral.read);
                expect(changes).toEqual([true, false]);

                // the same table again: nothing new to ask
                diplomat.onStateChanged();
                await waitAsync();
                expect(client.requests.length).toBe(1);
                expect(errors).toEqual([]);
            });

            it('keeps one question at a time, and asks again about the latest table once the model has answered', async function () {
                await setupBoardAsync();
                const { client, diplomat, waitAsync } = startDiplomat();
                diplomat.onStateChanged();
                await waitAsync();

                nextAction(diplomat);
                await waitAsync();
                nextAction(diplomat);
                await waitAsync();
                expect(client.requests.length).toBe(1);

                await client.lastRequest.answerAsync(neutral);
                // a plan made for an older table is still a plan
                expect(diplomat.stance).not.toBeNull();
                await waitAsync();
                expect(client.requests.length).toBe(2);
            });

            it('keeps the last plan when the model fails, until a round has gone by without a new one', async function () {
                await setupBoardAsync();
                const { context } = contextRef;
                const { client, diplomat, waitAsync } = startDiplomat();
                diplomat.onStateChanged();
                await waitAsync();
                await client.lastRequest.answerAsync(neutral);
                const first = diplomat.stance;

                nextAction(diplomat);
                await waitAsync();
                await client.lastRequest.failAsync(LlmFailure.Unreachable);
                await waitAsync();

                expect(diplomat.lastFailure?.failure).toBe(LlmFailure.Unreachable);
                expect(diplomat.failuresInARow).toBe(1);
                expect(diplomat.stance).toBe(first);
                // it doesn't ask a model that is away about the same table again
                expect(client.requests.length).toBe(2);

                const { roundNumber } = context.game;
                context.game.roundNumber = roundNumber + 1;
                expect(diplomat.stance).toBe(first);
                context.game.roundNumber = roundNumber + 2;
                expect(diplomat.stance).toBeNull();
                context.game.roundNumber = roundNumber;
            });

            it('drops what it asked and was told about a table that has been undone', async function () {
                await setupBoardAsync();
                const { context } = contextRef;
                const { client, diplomat, waitAsync } = startDiplomat();
                nextAction(diplomat, 3);
                await waitAsync();
                await client.lastRequest.answerAsync(neutral);
                nextAction(diplomat);
                await waitAsync();
                expect(client.requests.length).toBe(2);

                context.game.actionNumber -= 2;
                diplomat.onStateChanged();
                expect(client.lastRequest.request.signal.aborted).toBeTrue();
                expect(diplomat.stance).toBeNull();

                // it asks about the table as it now is
                await waitAsync();
                expect(client.requests.length).toBe(3);
                expect(client.lastRequest.request.signal.aborted).toBeFalse();
            });

            it('asks nothing once it has passed for the phase, and drops its question when its seat goes', async function () {
                await setupBoardAsync();
                const { context } = contextRef;
                const { client, diplomat, waitAsync } = startDiplomat();
                diplomat.onStateChanged();
                await waitAsync();

                diplomat.dispose();
                expect(client.lastRequest.request.signal.aborted).toBeTrue();
                expect(diplomat.isPlanning).toBeFalse();
                nextAction(diplomat);
                await waitAsync();
                expect(client.requests.length).toBe(1);

                const passed = startDiplomat();
                context.player1.claimInitiative();
                passed.diplomat.onStateChanged();
                await passed.waitAsync();
                expect(passed.client.requests.length).toBe(0);
            });
        });
    });
});
