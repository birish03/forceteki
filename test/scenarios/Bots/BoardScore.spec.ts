import { BotBoardView } from '../../../server/game/bots/BotBoardView';
import type { IBoardScore } from '../../../server/game/bots/strategies/BoardScore';
import { BoardScorer } from '../../../server/game/bots/strategies/BoardScore';
import { EventName } from '../../../server/game/core/Constants';

// Bots (roadmap Track B, B4 step 3): the board score the Hard bot compares the boards its actions lead to by. These check
// that obvious changes score the right way round; the weights themselves are tuned by self-play.
describe('Bot board score', function () {
    integration(function (contextRef) {
        /** Scores boards for player1 against the board as it is now */
        const scorerForPlayer1 = () => {
            const view = new BotBoardView(contextRef.context.game, contextRef.context.player1.player);
            const scorer = new BoardScorer(view);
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

        it('free for all near the end, weighs base damage as the bases stood: ahead, more on the lowest base, and never less for changing who is lowest', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            context.setDamage(context.p2Base, context.p2Base.getHp() - 5);
            context.setDamage(context.p3Base, context.p3Base.getHp() - 10);
            const score = scorerForPlayer1();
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

        it('early on, counts a point of base damage as a point, whoever it is dealt to', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: { groundArena: ['wampa'] },
                player3: {},
            });
            const { context } = contextRef;
            const score = scorerForPlayer1();
            const start = score();

            context.setDamage(context.p2Base, 3);
            const onPlayer2 = score();
            context.setDamage(context.p2Base, 0);
            context.setDamage(context.p3Base, 3);

            expect(onPlayer2).toBe(start + 3);
            expect(score()).toBe(start + 3);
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
