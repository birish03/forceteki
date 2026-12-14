import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import type { IBoardScore, IBoardScoreWeights } from '../../../server/game/bots/strategies/BoardScore';
import type { IBotBias } from '../../../server/game/bots/strategies/BotBias';
import type { IDeployableLeaderCard } from '../../../server/game/core/card/LeaderUnitCard';
import { BoardScorer, DEFAULT_BOARD_SCORE_WEIGHTS } from '../../../server/game/bots/strategies/BoardScore';
import { EventName } from '../../../server/game/core/Constants';

// Bots (roadmap Track B, B4 step 3): the board score the Hard bot compares the boards its actions lead to by. These check
// that obvious changes score the right way round; the weights themselves are tuned by self-play.
describe('Bot board score', function () {
    integration(function (contextRef) {
        /** Scores boards for player1 against the board as it is now, with these weights and learned unit values */
        const scorerForPlayer1 = (weights: Partial<IBoardScoreWeights> = {}, learnedUnitValues?: Record<string, number>) => {
            const view = new BotBoardView(contextRef.context.game, contextRef.context.player1.player);
            const scorer = new BoardScorer(view, weights, learnedUnitValues);
            return () => scorer.score(view).total;
        };

        it('counts an enemy unit defeated for the bot, and one of its own defeated against it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa', 'battlefield-marine'] },
                player2: { groundArena: ['atst'] },
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.player2.moveCard(context.atst, 'discard');
            const enemyDefeated = score();
            expect(enemyDefeated).toBeGreaterThan(start);

            context.player1.moveCard(context.battlefieldMarine, 'discard');
            expect(score()).toBeLessThan(enemyDefeated);
        });

        it('weighs a rival\'s units by how they stand, as it does damage to their base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['wampa'], base: { card: 'dagobah-swamp', damage: 12 } },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;
            const [weakest, leading] = [context.player2, context.player3];

            /** What defeating a rival's Wampa is worth to player1 */
            const worth = (rival: typeof weakest, rivalUnitFocus: number) => {
                const score = scorerForPlayer1({ rivalUnitFocus });
                const start = score();
                const wampa = rival.findCardByName('wampa');
                rival.moveCard(wampa, 'hand');
                const gain = score() - start;
                rival.moveCard(wampa, 'groundArena');
                return gain;
            };
            expect(worth(weakest, 0)).toBeCloseTo(worth(leading, 0), 6);
            expect(worth(weakest, 0.5)).toBeLessThan(worth(leading, 0.5));
            expect(worth(weakest, 1)).toBeLessThan(worth(weakest, 0.5));
        });

        it('knows what claiming a counter later is worth: the second best of those open, where there is one', async function () {
            await contextRef.setupTestAsync({ phase: 'action', player1: {}, player2: {}, player3: {} });
            const scorer = new BoardScorer(new BotBoardView(contextRef.context.game, contextRef.context.player1.player), { laterClaim: 1 });
            expect(scorer.laterClaim([10, 14.5, 14], 10)).toBe(4);
            expect(scorer.laterClaim([14], 10)).toBe(0);
            expect(scorer.laterClaim([], 10)).toBe(0);
            // an army that could still attack is worth more than any of them
            expect(scorer.laterClaim([2, 6, 7], 10)).toBe(0);
        });

        it('leans towards a plan: the players it goes after count more, and so do the units it picks out', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const [p2Marine] = context.player2.player.getArenaUnits();
            const [p3Marine] = context.player3.player.getArenaUnits();

            /** What losing `unit` and 3 damage to `base` are worth to player1, each on its own */
            const worth = (bias: Partial<IBotBias>, unit: any, base: any) => {
                const view = new BotBoardView(context.game, context.player1.player);
                const scorer = new BoardScorer(view, {}, {}, { playerWeights: new Map(), unitBonuses: new Map(), handCardBonuses: new Map(), ...bias });
                const start = scorer.score(view).total;
                context.setDamage(base, 3);
                const damaged = scorer.score(view).total - start;
                context.setDamage(base, 0);
                const { controller } = unit;
                const units = controller.getArenaUnits.bind(controller);
                spyOn(controller, 'getArenaUnits').and.callFake((filter: any) => units(filter).filter((other: any) => other !== unit));
                const removed = scorer.score(view).total - start;
                controller.getArenaUnits = units;
                return { damaged, removed };
            };

            const plain = worth({}, p2Marine, context.p2Base);
            const weights = (p2: number, p3: number) => ({ playerWeights: new Map([[context.player2.player.id, p2], [context.player3.player.id, p3]]) });
            const targeted = worth(weights(1.5, 0.5), p2Marine, context.p2Base);
            const spared = worth(weights(0.5, 1.5), p2Marine, context.p2Base);
            expect(targeted.damaged).toBeGreaterThan(plain.damaged);
            expect(targeted.removed).toBeGreaterThan(plain.removed);
            expect(spared.damaged).toBeLessThan(plain.damaged);
            expect(spared.removed).toBeLessThan(plain.removed);

            // only how they compare matters
            const allTargets = worth(weights(1.5, 1.5), p2Marine, context.p2Base);
            expect(allTargets.damaged).toBeCloseTo(plain.damaged, 6);
            expect(allTargets.removed).toBeCloseTo(plain.removed, 6);

            const focused = { unitBonuses: new Map([[p2Marine.uuid, 2]]) };
            expect(worth(focused, p2Marine, context.p2Base).removed).toBeCloseTo(plain.removed + 2, 6);
            expect(worth(focused, p3Marine, context.p3Base).removed).toBeCloseTo(worth({}, p3Marine, context.p3Base).removed, 6);
            const kept = { unitBonuses: new Map([[context.wampa.uuid, 2]]) };
            expect(worth(kept, context.wampa, context.p2Base).removed).toBeCloseTo(worth({}, context.wampa, context.p2Base).removed - 2, 6);
        });

        it('counts a unit lost as worse than the same unit damaged', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: {},
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.setDamage(context.wampa, 3);
            const damaged = score();
            context.player1.moveCard(context.wampa, 'discard');

            expect(damaged).toBeLessThan(start);
            expect(score()).toBeLessThan(damaged);
        });

        it('counts damage to an opponent\'s base for the bot, and damage to its own against it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {},
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.setDamage(context.p2Base, 3);
            const dealt = score();
            context.setDamage(context.p2Base, 5);
            const dealtMore = score();
            context.setDamage(context.p1Base, 4);

            expect(dealt).toBeGreaterThan(start);
            expect(dealtMore).toBeGreaterThan(dealt);
            expect(score()).toBeLessThan(dealtMore);
        });

        it('free for all with no standing score, near the end weighs base damage as Normal does: ahead, more on the lowest base, and never less for changing who is lowest', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            context.setDamage(context.p2Base, context.p2Base.getHp() - 5);
            context.setDamage(context.p3Base, context.p3Base.getHp() - 10);
            const score = scorerForPlayer1({ rivalBaseDamage: 0 });
            const start = score();

            context.setDamage(context.p2Base, context.p2Base.damage + 3);
            const onLowest = score();
            context.setDamage(context.p2Base, context.p2Base.damage - 3);
            context.setDamage(context.p3Base, context.p3Base.damage + 3);
            const onOther = score();
            // player3's base, 4 HP now, is the lowest
            context.setDamage(context.p3Base, context.p3Base.damage + 3);
            const onOtherMore = score();

            expect(onOther).toBeGreaterThan(start);
            expect(onLowest).toBeGreaterThan(onOther);
            expect(onOtherMore).toBeGreaterThan(onOther);
        });

        it('free for all with no standing score, early on counts a point of base damage as a point, whoever it is dealt to', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['wampa'] },
                player3: {},
            });
            const { context } = contextRef;
            const score = scorerForPlayer1({ rivalBaseDamage: 0 });
            const start = score();

            context.setDamage(context.p2Base, 3);
            const onPlayer2 = score();
            context.setDamage(context.p2Base, 0);
            context.setDamage(context.p3Base, 3);

            expect(onPlayer2).toBe(start + 3);
            expect(score()).toBe(start + 3);
        });

        it('free for all, counts damage to the leading rival above damage to one far behind, a point a rival in all', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {},
                player3: {},
                player4: {},
            });
            const { context } = contextRef;
            context.setDamage(context.p3Base, 12);
            context.setDamage(context.p4Base, 6);
            const score = scorerForPlayer1();
            const start = score();

            /** The score with `amount` more damage on `base`, which is then put back */
            const withDamage = (base, amount: number) => {
                context.setDamage(base, base.damage + amount);
                const scored = score();
                context.setDamage(base, base.damage - amount);
                return scored - start;
            };

            const onLeader = withDamage(context.p2Base, 2);
            const onMiddle = withDamage(context.p4Base, 2);
            const onTrailing = withDamage(context.p3Base, 2);
            expect(onTrailing).toBeGreaterThan(0);
            expect(onMiddle).toBeGreaterThan(onTrailing);
            expect(onLeader).toBeGreaterThan(onMiddle);
            // in all, rivalBaseDamage a point a rival, as it would be with the rivals level
            expect((onLeader + onMiddle + onTrailing) / 2).toBeCloseTo(3 * DEFAULT_BOARD_SCORE_WEIGHTS.rivalBaseDamage);
            expect(withDamage(context.p1Base, 1)).toBe(-1);
        });

        it('in 2v2, counts an enemy base defeated far above damage, and the win above all', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['wampa'], hasInitiative: true },
                player2: {},
                player3: { groundArena: ['atst'] },
                player4: {},
            });
            const { context } = contextRef;
            context.setDamage(context.p2Base, context.p2Base.getHp() - 3);
            context.setDamage(context.p4Base, context.p4Base.getHp() - 3);
            const score = scorerForPlayer1();
            const start = score();

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.player2.player.baseDefeated).toBeTrue();
            const baseDefeated = score();
            expect(baseDefeated).toBeGreaterThan(start + 30);

            context.player2.claimInitiative();
            context.player3.clickCard(context.atst);
            context.player3.clickCard(context.p4Base);
            expect(context.game.winnerNames).toEqual(jasmine.arrayWithExactContents([context.player1.player.name, context.player3.player.name]));
            expect(score()).toBeGreaterThan(baseDefeated + 50);
            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('in 2v2, counts its teammate\'s base and units as its own', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {},
                player2: {},
                player3: { groundArena: ['atst'] },
                player4: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.setDamage(context.p3Base, 4);
            const teammateBaseDamaged = score();
            context.player3.moveCard(context.atst, 'discard');
            const teammateUnitLost = score();
            context.player4.moveCard(context.wampa, 'discard');

            expect(teammateBaseDamaged).toBeLessThan(start);
            expect(teammateUnitLost).toBeLessThan(teammateBaseDamaged);
            expect(score()).toBeGreaterThan(teammateUnitLost);
        });

        it('counts the cards in hand by their number only', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['battlefield-marine'], deck: ['atst', 'wampa', 'snowtrooper'] },
                player2: { hand: ['wampa'], deck: ['atst', 'snowtrooper'] },
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.player1.setHand(['atst']);
            expect(score()).toBe(start);

            context.player1.setHand(['atst', 'wampa']);
            const drew = score();
            expect(drew).toBeGreaterThan(start);

            context.player2.setHand(['wampa', 'atst']);
            expect(score()).toBeLessThan(drew);
        });

        it('counts its ready units and resources only while it can still use them this phase', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], resources: 4, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.exhaustCard(context.wampa);
            const exhausted = score();
            expect(exhausted).toBeLessThan(start);

            context.readyCard(context.wampa);
            context.player1.claimInitiative();
            // player1 holds the initiative already: claiming it again leaves the ready Wampa and 4 resources with nothing to do
            expect(score()).toBeLessThan(start);
        });

        it('counts no ready unit or resource, the bot\'s or an opponent\'s, once the action phase is over', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'], resources: 4 },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const view = new BotBoardView(context.game, context.player1.player);
            const scorer = new BoardScorer(view);
            // scored as the Hard bot scores an action that ends the phase: as it ends, before the regroup phase draws and readies
            let atPhaseEnd: IBoardScore | null = null;
            context.game.on(EventName.OnPhaseEndedCleanup, () => {
                atPhaseEnd ??= scorer.score(view);
            });

            context.moveToRegroupPhase();

            expect(atPhaseEnd.potential).toBe(0);
            expect(atPhaseEnd.threats).toBe(0);
            context.requireResolvedRegroupPhasePrompts = false;
        });

        it('counts an opponent\'s ready units against the bot while they can still attack', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.exhaustCard(context.wampa);

            expect(score()).toBeGreaterThan(start);
        });

        it('adds each unit\'s learned value to its value by its stats, as much of it as learnedUnitValue says', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['wampa'] },
                player2: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;
            const learned = { wampa: 5, 'battlefield-marine': -2 };
            const byStats = scorerForPlayer1({}, learned);
            const halfLearned = scorerForPlayer1({ learnedUnitValue: 0.5 }, learned);
            const fullyLearned = scorerForPlayer1({ learnedUnitValue: 1 }, learned);
            const starts = [byStats(), halfLearned(), fullyLearned()];
            const changes = () => [byStats(), halfLearned(), fullyLearned()].map((now, index) => now - starts[index]);

            context.player1.moveCard(context.wampa, 'discard');
            const [lostByStats, lostHalf, lostFully] = changes();
            expect(lostHalf).toBeCloseTo(lostByStats - 2.5);
            expect(lostFully).toBeCloseTo(lostByStats - 5);

            context.player2.moveCard(context.battlefieldMarine, 'discard');
            const [bothByStats, , bothFully] = changes();
            // an enemy unit worth less than its stats is less of a loss to its player
            expect(bothFully - lostFully).toBeCloseTo(bothByStats - lostByStats - 2);
        });

        it('counts an opponent\'s leader that can still deploy, and that they can afford, as a share of its value as a unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                // the bot's own leader doesn't count, though it could deploy
                player1: { leader: 'darth-vader#dark-lord-of-the-sith', resources: 10 },
                // the rivals' bases are the same, so that they count alike
                player2: { leader: 'iden-versio#inferno-squad-commander', resources: 10, base: 'dagobah-swamp' },
                // too few resources to deploy
                player3: { leader: 'han-solo#audacious-smuggler', resources: 1, base: 'dagobah-swamp' },
            });
            const { context } = contextRef;
            const leader = context.p2Leader as IDeployableLeaderCard;
            // its value as a unit, by its printed power and HP, as unitValue counts a leader unit
            const asUnit = leader.getPrintedPower() * 2 + leader.getPrintedHp() + 3;
            const withoutReserve = scorerForPlayer1({ leaderInReserve: 0 });
            const withReserve = scorerForPlayer1({ leaderInReserve: 0.5 });
            const starts = [withoutReserve(), withReserve()];
            expect(starts[1] - starts[0]).toBeCloseTo(-asUnit / 2);

            context.player1.clickPrompt('Claim Initiative');
            context.player2.clickCard(leader);
            context.player2.clickPrompt('Deploy Iden Versio');

            // deployed, it counts as a unit either way: the deployment cost the bot only the other half
            const [changeWithout, changeWith] = [withoutReserve(), withReserve()].map((now, index) => now - starts[index]);
            expect(changeWith).toBeCloseTo(changeWithout + asUnit / 2);
            expect(changeWith).toBeLessThan(0);
        });

        it('counts holding the initiative for the bot', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true },
                player2: {},
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.game.initiativePlayer = context.player2.player;

            expect(score()).toBeLessThan(start);
        });
    });
});
