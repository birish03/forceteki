import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import { DeedLog } from '../../../server/game/bots/Deeds';
import { DealLedger } from '../../../server/game/bots/llm/DealLedger';
import { DealTermKind } from '../../../server/game/bots/llm/Deals';
import { describeTreatment, grudgeWeights, soleLeader } from '../../../server/game/bots/llm/Grudges';
import { BotPersonaName, getBotPersona } from '../../../server/game/bots/llm/Personas';
import { describeTable } from '../../../server/game/bots/llm/TableDescriber';
import { describeThreats, findThreats, killersOf, unitsNamedIn } from '../../../server/game/bots/llm/Threats';

// Track L (LLM bots), L4: what a bot makes of how it is treated, and of what stands on the table
describe('What a bot makes of the table', function () {
    integration(function (contextRef) {
        describe('when someone wipes its board', function () {
            const setupAsync = async () => {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['wampa', 'battlefield-marine'] },
                    player2: { hand: ['single-reactor-ignition'], resources: 20, hasInitiative: true },
                    player3: { base: { card: 'echo-base', damage: 10 } },
                });
                const { context } = contextRef;
                const log = new DeedLog(context.game);
                context.player2.clickCard(context.singleReactorIgnition);
                return log;
            };
            const weightsOf = (persona: BotPersonaName, { deeds }: Pick<DeedLog, 'deeds'>) => {
                const { context } = contextRef;
                const weights = grudgeWeights(context.player1.player, deeds, null, getBotPersona(persona).grudge);
                return [context.player2, context.player3].map(({ player }) => weights.get(player.id));
            };

            it('knows who did it, with which card and to which units', async function () {
                const log = await setupAsync();
                const { context } = contextRef;
                expect(describeTreatment(context.player1.player, log.deeds, (player) => player.name)).toEqual([
                    'player2: removed your Wampa and Battlefield Marine with Single Reactor Ignition (this round); dealt 2 damage to your base (this round)',
                ]);

                context.moveToNextActionPhase();
                expect(describeTreatment(context.player1.player, log.deeds, (player) => player.name)).toEqual([
                    // and 1 more, claiming the Blast
                    'player2: removed your Wampa and Battlefield Marine with Single Reactor Ignition (last round); dealt 3 damage to your base (last round)',
                ]);
            });

            it('turns on whoever did it as its persona would, and lets it fade', async function () {
                const log = await setupAsync();
                const [k2so] = weightsOf(BotPersonaName.K2SO, log);
                const [l337] = weightsOf(BotPersonaName.L337, log);

                expect(k2so).toBeGreaterThan(1);
                expect(l337).toBeGreaterThan(k2so);
                // nothing personal
                expect(weightsOf(BotPersonaName.IG88, log)).toEqual([1, 1]);

                contextRef.context.moveToNextActionPhase();
                const [later] = weightsOf(BotPersonaName.K2SO, log);
                expect(later).toBeGreaterThan(1);
                expect(later).toBeLessThan(k2so);
            });

            it('never turns a blind eye to the others for it', async function () {
                const log = await setupAsync();
                const many = { deeds: Array.from({ length: 20 }, () => log.deeds).flat() };
                expect(weightsOf(BotPersonaName.L337, many)).toEqual([1.6, 1]);
            });
        });

        it('thinks better of someone who gives it something', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { hand: ['moment-of-peace'], resources: 5, hasInitiative: true },
                player3: {},
            });
            const { context } = contextRef;
            const log = new DeedLog(context.game);
            context.player2.clickCard(context.momentOfPeace);
            context.player2.clickCard(context.wampa);

            expect(describeTreatment(context.player1.player, log.deeds, (player) => player.name)).toEqual(['player2: gave your Wampa a Shield with Moment of Peace (this round)']);
            const weights = grudgeWeights(context.player1.player, log.deeds, null, getBotPersona(BotPersonaName.L337).grudge);
            expect(weights.get(context.player2.player.id)).toBeLessThan(1);
        });

        it('never forgets a broken deal as K-2SO, and gets over it as the others', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['death-star-stormtrooper'], hasInitiative: true },
                player3: {},
            });
            const { context } = contextRef;
            const log = new DeedLog(context.game);
            const ledger = new DealLedger(context.game, context.player1.player.id, log);
            const breaker = context.player2.player.id;
            ledger.agree(breaker, [{ by: breaker, kind: DealTermKind.NoAttack, player: context.player1.player.id, afterGift: false, lastRound: context.game.roundNumber }]);
            context.player2.clickCard(context.deathStarStormtrooper);
            context.player2.clickCard(context.p1Base);

            const weightFor = (persona: BotPersonaName) => grudgeWeights(context.player1.player, log.deeds, ledger, getBotPersona(persona).grudge).get(breaker);
            const before = [BotPersonaName.K2SO, BotPersonaName.L337].map(weightFor);
            expect(before[0]).toBe(1.6);
            expect(before[1]).toBeGreaterThan(1.4);

            for (let round = 0; round < 3; round++) {
                context.moveToNextActionPhase();
            }
            expect(weightFor(BotPersonaName.K2SO)).toBe(1.6);
            expect(weightFor(BotPersonaName.L337)).toBeLessThan(before[1]);
        });

        it('knows who leads: nobody when it is by a point or two', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { base: { card: 'echo-base', damage: 5 }, hasInitiative: true },
                player2: { base: { card: 'echo-base', damage: 2 } },
                player3: { base: { card: 'echo-base', damage: 9 } },
            });
            const { context } = contextRef;
            expect(soleLeader(context.game)).toBe(context.player2.player);
            context.setDamage(context.p2Base, 3);
            expect(soleLeader(context.game)).toBeNull();
        });

        /** "Player X has attached a bunch of upgrades to a unit, making it super big and scary" */
        describe('when a unit has been built up', function () {
            const setupAsync = async () => {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['atst'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'battlefield-marine', upgrades: ['academy-training', 'resilient'] }, 'death-star-stormtrooper'] },
                    player3: { groundArena: ['snowtrooper-lieutenant'], spaceArena: ['tieln-fighter'] },
                });
                const { context } = contextRef;
                const view = new BotBoardView(context.game, context.player1.player);
                return { view, table: describeTable(view) };
            };

            it('counts it among the threats, and says what made it big and what it does to its base', async function () {
                const { view, table } = await setupAsync();
                const { context } = contextRef;
                expect(findThreats(view)).toEqual([context.battlefieldMarine]);

                const [described, ...others] = describeThreats(view, table);
                expect(others).toEqual([]);
                expect(described).toMatch(/^U\d+ Battlefield Marine, of P2 player2, 5\/8 with 8 HP left; built up with Academy Training and Resilient; hits your base for 5; /);
                expect(described).toContain('nobody can defeat it in one attack now');
            });

            it('works out who can defeat it, and whether they live, so that it can\'t be talked into what it can\'t do', async function () {
                const { view, table } = await setupAsync();
                const { context } = contextRef;
                context.setDamage(context.battlefieldMarine, 3);

                expect(killersOf(context.battlefieldMarine).map(({ player, dies, isReady }) => [player.name, dies, isReady])).toEqual([['player1', false, true]]);
                expect(describeThreats(view, table)[0]).toMatch(/can be defeated in one attack by only you with U\d+ AT-ST\.$/);

                context.setDamage(context.atst, 3);
                context.atst.exhausted = true;
                expect(describeThreats(view, table)[0]).toMatch(/by only you with U\d+ AT-ST \(falling itself unless it has a Shield, exhausted now\)\.$/);
            });

            it('also looks at a unit someone names, however small', async function () {
                const { view, table } = await setupAsync();
                const { context } = contextRef;
                const named = unitsNamedIn('will you kill that stormtrooper for me?', table);
                expect(named).toEqual([context.deathStarStormtrooper]);
                expect(describeThreats(view, table, named)[0]).toContain('Death Star Stormtrooper');
                expect(unitsNamedIn('the star of the show is the base', table)).toEqual([context.deathStarStormtrooper]);
                expect(unitsNamedIn('truce?', table)).toEqual([]);
            });
        });
    });
});
