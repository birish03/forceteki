describe('Ziton Moj, Sowing Chaos', function () {
    integration(function (contextRef) {
        describe('Ziton Moj\'s ability', function () {
            it('should deal 1 damage to a friendly unit and 1 damage to an enemy unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['ziton-moj#sowing-chaos'],
                        spaceArena: ['awing']
                    },
                    player2: {
                        groundArena: ['atst', 'yoda#old-master'],
                    }
                });
                const { context } = contextRef;

                context.player1.clickCard(context.zitonMoj);
                context.player1.clickCard(context.p2Base);

                expect(context.player1).toBeAbleToSelectExactly([context.zitonMoj, context.awing]);
                expect(context.player1).not.toHavePassAbilityButton();
                expect(context.player1).not.toHaveChooseNothingButton();
                context.player1.clickCard(context.awing);

                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.yoda]);
                expect(context.player1).not.toHavePassAbilityButton();
                expect(context.player1).not.toHaveChooseNothingButton();
                context.player1.clickCard(context.atst);

                expect(context.player2).toBeActivePlayer();
                expect(context.awing.damage).toBe(1);
                expect(context.atst.damage).toBe(1);
            });

            it('should deal 1 damage to a friendly unit when there are no enemy units', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['ziton-moj#sowing-chaos'],
                        spaceArena: ['awing']
                    },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.zitonMoj);
                context.player1.clickCard(context.p2Base);
                expect(context.player1).toBeAbleToSelectExactly([context.zitonMoj, context.awing]);
                expect(context.player1).not.toHavePassAbilityButton();
                expect(context.player1).not.toHaveChooseNothingButton();
                context.player1.clickCard(context.awing);

                expect(context.player2).toBeActivePlayer();
                expect(context.awing.damage).toBe(1);
            });
        });

        describe('Ziton Moj\'s ability in a Twin Suns game', function () {
            it('picks a unit for each player, its controller\'s first and then each opponent\'s in player order, and damages them together', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['ziton-moj#sowing-chaos'],
                        spaceArena: ['awing']
                    },
                    player2: {
                        groundArena: ['atst', 'yoda#old-master'],
                    },
                    player3: {
                        groundArena: ['wampa'],
                        spaceArena: ['cartel-spacer'],
                    }
                });
                const { context } = contextRef;

                context.player1.clickCard(context.zitonMoj);
                context.player1.clickCard(context.p3Base);

                expect(context.player1).toBeAbleToSelectExactly([context.zitonMoj, context.awing]);
                expect(context.player1).not.toHavePassAbilityButton();
                context.player1.clickCard(context.awing);

                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.yoda]);
                expect(context.player1).not.toHavePassAbilityButton();
                context.player1.clickCard(context.atst);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.cartelSpacer]);
                expect(context.player1).not.toHavePassAbilityButton();

                // nothing is damaged until a unit has been picked for every player
                expect(context.awing.damage).toBe(0);
                expect(context.atst.damage).toBe(0);
                context.player1.clickCard(context.cartelSpacer);

                expect(context.awing.damage).toBe(1);
                expect(context.atst.damage).toBe(1);
                expect(context.cartelSpacer.damage).toBe(1);
                expect(context.yoda.damage).toBe(0);
                expect(context.wampa.damage).toBe(0);
                expect(context.p3Base.damage).toBe(4);
                expect(context.player2).toBeActivePlayer();
            });

            it('skips a player who controls no units', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['ziton-moj#sowing-chaos'],
                    },
                    player3: {
                        groundArena: ['wampa', 'atst'],
                    }
                });
                const { context } = contextRef;

                context.player1.clickCard(context.zitonMoj);
                context.player1.clickCard(context.p2Base);

                expect(context.player1).toBeAbleToSelectExactly([context.zitonMoj]);
                context.player1.clickCard(context.zitonMoj);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
                context.player1.clickCard(context.wampa);

                expect(context.zitonMoj.damage).toBe(1);
                expect(context.wampa.damage).toBe(1);
                expect(context.atst.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
