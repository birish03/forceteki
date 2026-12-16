import seedrandom from 'seedrandom';
import { BotPlayer } from '../../../server/game/bots/BotPlayer';
import type { IBotStrategy, IBotThinking } from '../../../server/game/bots/strategies/IBotStrategy';
import { HardStrategy } from '../../../server/game/bots/strategies/HardStrategy';
import { RulesOfThumbStrategy } from '../../../server/game/bots/strategies/RulesOfThumbStrategy';
import { GameChat } from '../../../server/game/core/chat/GameChat';
import { participantStatesNow, settledParticipantStates } from '../../helpers/ParticipantStates';

// Bots (roadmap Track B, B4 step 4): the Hard bot plays its actions out in simulations before it chooses. Thinking must
// leave the game exactly as it was, send nobody anything, and (in a lobby) let other messages in between its tries.
// What it chooses is judged by the test positions (HardPositions.spec.ts).
describe('Hard bot', function () {
    integration(function (contextRef) {
        const participants = () => [...contextRef.context.allPlayers.map((player) => player.id), 'spectator'];
        const botFor = (playerId: string, strategy: IBotStrategy = new HardStrategy()) => new BotPlayer(contextRef.context.game, playerId, strategy, seedrandom('hard-strategy'));

        /** A thinking clock that counts its yields, and runs `onYield` at each one */
        const countingClock = (onYield: (yields: number) => void = () => undefined, now: () => number = () => 0) => {
            const clock = {
                yields: 0,
                yieldAsync: () => {
                    clock.yields++;
                    onYield(clock.yields);
                    return Promise.resolve(true);
                },
                now,
                hurried: () => false,
            };
            return clock;
        };

        const setupBoardAsync = () => contextRef.setupTestAsync({
            phase: 'action',
            player1: {
                hand: ['atst', 'repair'],
                groundArena: ['wampa', 'battlefield-marine'],
                resources: 8,
                hasInitiative: true,
            },
            player2: { groundArena: ['consular-security-force', 'death-star-stormtrooper'], hand: ['vanquish'] },
            player3: { spaceArena: ['alliance-xwing'] },
        });

        it('leaves the board as it was after thinking, and its answer can be sent', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            const before = settledParticipantStates(context.game, participants());
            const bot = botFor(context.player1.player.id);

            const choice = bot.decide();

            expect(participantStatesNow(context.game, participants())).toEqual(before);
            expect(context.player1).toBeActivePlayer();

            // the game takes it: player1's state is not what it was
            bot.sendCommand(choice.command);
            expect(participantStatesNow(context.game, participants())[0]).not.toEqual(before[0]);
            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('sends nobody anything while it thinks', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            const pushUpdate = jasmine.createSpy('pushUpdate');
            context.game.gameChat = new GameChat(pushUpdate);

            botFor(context.player1.player.id).decide();

            expect(pushUpdate).not.toHaveBeenCalled();
        });

        it('thinks in slices, with the game as it was at every one of them', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            const before = settledParticipantStates(context.game, participants());
            const statesAtYields: unknown[] = [];
            const clock = countingClock(() => statesAtYields.push(participantStatesNow(context.game, participants())));

            const choice = await botFor(context.player1.player.id).decideAsync(clock);

            expect(choice).not.toBeNull();
            expect(clock.yields).toBeGreaterThan(1);
            for (const states of statesAtYields) {
                expect(states).toEqual(before);
            }
        });

        it('gives up its answer when the game moves on while it thinks', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            // as if the seat's player acted from elsewhere between two tries
            const clock = countingClock((yields) => {
                if (yields === 2) {
                    context.player1.claimInitiative();
                }
            });

            const choice = await botFor(context.player1.player.id).decideAsync(clock);

            expect(choice).toBeNull();
            expect(clock.yields).toBe(2);
            expect(context.player2).toBeActivePlayer();
        });

        it('stops thinking when its time is up, and answers with the best it found', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            let time = 0;
            const clock = countingClock(() => undefined, () => time);
            const strategy = new HardStrategy({ maxThinkMs: 1000 });
            // each try takes the clock on by 400 ms: it has time for three
            const slowClock: IBotThinking = { yieldAsync: () => {
                time += 400;
                return clock.yieldAsync();
            }, now: clock.now, hurried: clock.hurried };

            const choice = await botFor(context.player1.player.id, strategy).decideAsync(slowClock);

            expect(choice).not.toBeNull();
            expect(clock.yields).toBe(3);
        });

        it('stops thinking after its most tries', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            const clock = countingClock();

            const choice = await botFor(context.player1.player.id, new HardStrategy({ maxTries: 4, lookAhead: 0 })).decideAsync(clock);

            expect(choice).not.toBeNull();
            expect(clock.yields).toBe(4);
        });

        it('keeps some of its tries for looking ahead, within the same most tries', async function () {
            await setupBoardAsync();
            const { context } = contextRef;
            const clock = countingClock();

            const choice = await botFor(context.player1.player.id, new HardStrategy({ maxTries: 4, lookAhead: 2 })).decideAsync(clock);

            expect(choice).not.toBeNull();
            expect(clock.yields).toBe(4);
        });

        it('pays with its resources first, and with Credits for a second unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['wampa', 'death-star-stormtrooper'], resources: 4, credits: 3, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            const bot = botFor(context.player1.player.id);
            const playTurn = () => {
                for (let choice = bot.decide(); choice; choice = bot.decide()) {
                    bot.sendCommand(choice.command);
                }
            };

            playTurn();
            expect(context.wampa).toBeInZone('groundArena');
            expect(context.player1.player.creditTokenCount).toBe(3);

            context.player2.claimInitiative();
            context.player3.clickPrompt('Claim Blast');
            playTurn();
            expect(context.deathStarStormtrooper).toBeInZone('groundArena');
            expect(context.player1.player.creditTokenCount).toBe(2);
        });

        it('answers as Normal does outside its action window', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['atst', 'wampa', 'battlefield-marine', 'repair'] },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            context.moveToRegroupPhase();

            const hard = botFor(context.player1.player.id).decide();
            const normal = botFor(context.player1.player.id, new RulesOfThumbStrategy()).decide();

            expect(hard.label).toBe(normal.label);
            context.requireResolvedRegroupPhasePrompts = false;
        });
    });
});
