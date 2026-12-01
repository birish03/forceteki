// Attacks with more than two players: a unit may attack any opponent's units or base (CR 11.2.2, 11.4.4).
describe('Twin Suns attacks with more than two players', function () {
    integration(function (contextRef) {
        describe('a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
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

            it('can attack any opponent\'s ground unit or base, except where that opponent has a Sentinel (CR 11.4.4)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);

                // player3's Pyke Sentinel protects only player3's base; player2's Wampa and base stay attackable
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.pykeSentinel, context.p2Base, context.p4Base]);

                context.player1.clickCard(context.p4Base);
                expect(context.p4Base.damage).toBe(3);
                expect(context.p2Base.damage).toBe(0);
                expect(context.p3Base.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('can attack a third player\'s unit, which deals combat damage back', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.pykeSentinel);

                expect(context.pykeSentinel).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine.damage).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
