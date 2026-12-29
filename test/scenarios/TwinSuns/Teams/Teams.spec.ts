// 2v2 Twin Suns, the fork's house format (RULES.md "2v2 Twin Suns"): player1 and player3 play player2 and player4, with
// teammates sitting across from each other. What follows from the teams alone: who is an opponent, the turn order,
// what a unit may attack and what the Blast counter hits.
describe('2v2 Twin Suns teams', function () {
    integration(function (contextRef) {
        describe('a game of player1 and player3 against player2 and player4', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        groundArena: ['battlefield-marine'],
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                    },
                    player3: {
                        groundArena: ['pyke-sentinel'],
                    },
                    player4: {
                        spaceArena: ['alliance-xwing'],
                    },
                });
            });

            it('makes the other team\'s players the only opponents, and the player across a teammate (T2, T3)', function () {
                const { context } = contextRef;

                expect(context.player1Object.opponents).toEqual([context.player2Object, context.player4Object]);
                expect(context.player1Object.teammates).toEqual([context.player3Object]);
                expect(context.player2Object.opponents).toEqual([context.player3Object, context.player1Object]);
                expect(context.player2Object.teammates).toEqual([context.player4Object]);

                expect(context.player1Object.isFriendlyTo(context.player3Object)).toBeTrue();
                expect(context.player1Object.isFriendlyTo(context.player1Object)).toBeTrue();
                expect(context.player1Object.isFriendlyTo(context.player2Object)).toBeFalse();
                expect(context.player1Object.isOpponentOf(context.player3Object)).toBeFalse();
            });

            it('gives turns clockwise, so the teams alternate (T2)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);
                expect(context.player2).toBeActivePlayer();

                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                expect(context.player3).toBeActivePlayer();

                context.player3.clickCard(context.pykeSentinel);
                context.player3.clickCard(context.p4Base);
                expect(context.player4).toBeActivePlayer();
            });

            it('lets a unit attack either enemy\'s units and base, but never the teammate\'s (T3)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.p2Base, context.p4Base]);

                context.player1.clickCard(context.p4Base);
                expect(context.p4Base.damage).toBe(3);
                expect(context.p3Base.damage).toBe(0);
            });

            it('deals the Blast counter\'s damage to both enemy bases only (T3, CR 12.5.2a)', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Blast');

                expect(context.p2Base.damage).toBe(1);
                expect(context.p4Base.damage).toBe(1);
                expect(context.p3Base.damage).toBe(0);
                expect(context.p1Base.damage).toBe(0);
            });

            it('tells the client who is on each team', function () {
                const { context } = contextRef;

                const state = context.game.getState(context.player1Object.id);

                expect(state.teams).toEqual([[context.player1Object.id, context.player3Object.id], [context.player2Object.id, context.player4Object.id]]);
            });
        });

        it('lets an enemy\'s Sentinel protect only that enemy, not their teammate (T7, CR 11.4.4)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['battlefield-marine'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['wampa'],
                },
                player4: {
                    groundArena: ['pyke-sentinel'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);

            expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.p2Base, context.pykeSentinel]);
            context.player1.clickCard(context.p2Base);

            expect(context.p2Base.damage).toBe(3);
            expect(context.player2).toBeActivePlayer();
        });

        it('leaves a game without teams as it was: every other player an opponent, and no teams in its state', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {},
                player2: {},
                player3: {},
                player4: {},
            });
            const { context } = contextRef;

            expect(context.player1Object.opponents).toEqual([context.player2Object, context.player3Object, context.player4Object]);
            expect(context.player1Object.teammates).toEqual([]);
            expect(context.player1Object.isFriendlyTo(context.player3Object)).toBeFalse();
            expect(context.game.getState(context.player1Object.id).teams).toBeUndefined();
        });

        it('offers only the player\'s own copies for the uniqueness rule, while the teammate has one too', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['synara-san#loyal-to-kragan'], groundArena: ['synara-san#loyal-to-kragan'], hasInitiative: true },
                player3: { groundArena: ['synara-san#loyal-to-kragan'] },
            });
            const { context } = contextRef;
            const inPlay = context.player1.findCardByName('synara-san#loyal-to-kragan', 'groundArena');
            const played = context.player1.findCardByName('synara-san#loyal-to-kragan', 'hand');
            const teammates = context.player3.findCardByName('synara-san#loyal-to-kragan', 'groundArena');

            context.player1.clickCard(played);
            expect(context.player1).toHavePrompt('Choose which copy of Synara San, Loyal to Kragan to defeat');
            expect(context.player1).toBeAbleToSelectExactly([inPlay, played]);
            context.player1.clickCard(played);
            expect(played).toBeInZone('discard');
            expect(inPlay).toBeInZone('groundArena');
            expect(teammates).toBeInZone('groundArena');
            expect(context.player2).toBeActivePlayer();
        });
    });
});
