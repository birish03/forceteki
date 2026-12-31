describe('Kouhun Assassination', function() {
    integration(function(contextRef) {
        describe('Kouhun Assassination\'s ability', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['kouhun-assassination'],
                        groundArena: ['wampa', 'consular-security-force']
                    },
                    player2: {
                        hand: ['battlefield-marine', 'vanquish'],
                        groundArena: ['mythosaur#folklore-awakened', 'atst'],
                        spaceArena: ['tie-fighter']
                    }
                });
            });

            it('should give -8/-8 to a non-Vehicle unit if opponent discards a card', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.kouhunAssassination);

                expect(context.player2).toHavePrompt('Choose a card to discard from your hand');
                expect(context.player2).toBeAbleToSelectExactly([context.battlefieldMarine, context.vanquish]);
                expect(context.player2).toHaveChooseNothingButton();

                context.player2.clickCard(context.vanquish);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.consularSecurityForce, context.mythosaur]);
                context.player1.clickCard(context.mythosaur);

                expect(context.player2).toBeActivePlayer();
                expect(context.mythosaur.getPower()).toBe(2);
                expect(context.mythosaur.getHp()).toBe(2);

                context.moveToNextActionPhase();

                expect(context.mythosaur.getPower()).toBe(10);
                expect(context.mythosaur.getHp()).toBe(10);
            });

            it('should not give -8/-8 if opponent chooses not to discard', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.kouhunAssassination);
                context.player2.clickPrompt('Choose nothing');

                expect(context.player2).toBeActivePlayer();
                expect(context.wampa.getPower()).toBe(4);
                expect(context.wampa.getHp()).toBe(5);

                expect(context.mythosaur.getPower()).toBe(10);
                expect(context.mythosaur.getHp()).toBe(10);

                expect(context.consularSecurityForce.getPower()).toBe(3);
                expect(context.consularSecurityForce.getHp()).toBe(7);
            });
        });

        it('should not work when opponent has no cards in hand', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['kouhun-assassination'],
                    groundArena: ['wampa']
                },
                player2: {
                    groundArena: ['snowtrooper-lieutenant']
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.kouhunAssassination);
            expect(context.player1).toHavePrompt('Playing Kouhun Assassination will have no effect. Are you sure you want to play it?');
            expect(context.player1).toHaveExactPromptButtons(['Play anyway', 'Cancel']);
            context.player1.clickPrompt('Play anyway');

            expect(context.player2).toBeActivePlayer();

            expect(context.wampa.getPower()).toBe(4);
            expect(context.wampa.getHp()).toBe(5);

            expect(context.snowtrooperLieutenant.getPower()).toBe(2);
            expect(context.snowtrooperLieutenant.getHp()).toBe(2);
        });

        describe('Kouhun Assassination\'s ability in a Twin Suns game', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['kouhun-assassination'],
                        groundArena: ['wampa'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['battlefield-marine', 'vanquish'],
                        groundArena: ['atst'],
                    },
                    player3: {
                        hand: ['millennium-falcon#piece-of-junk'],
                        groundArena: ['consular-security-force'],
                    },
                });
            });

            it('lets only the chosen opponent decide, and only about a card from their own hand', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.kouhunAssassination);
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');

                expect(context.player2).not.toHavePrompt('Choose a card to discard from your hand');
                expect(context.player3).toHavePrompt('Choose a card to discard from your hand');
                expect(context.player3).toBeAbleToSelectExactly([context.millenniumFalcon]);
                expect(context.player3).toHaveChooseNothingButton();

                context.player3.clickCard(context.millenniumFalcon);
                expect(context.millenniumFalcon).toBeInZone('discard', context.player3);

                // AT-ST is a Vehicle
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.consularSecurityForce]);
                context.player1.clickCard(context.consularSecurityForce);
                expect(context.consularSecurityForce).toBeInZone('discard', context.player3);

                expect(context.battlefieldMarine).toBeInZone('hand', context.player2);
                expect(context.vanquish).toBeInZone('hand', context.player2);
                expect(context.player2).toBeActivePlayer();
            });

            it('gives no -8/-8 when the chosen opponent chooses not to discard', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.kouhunAssassination);
                context.player1.clickPrompt('player2');

                expect(context.player2).toBeAbleToSelectExactly([context.battlefieldMarine, context.vanquish]);
                context.player2.clickPrompt('Choose nothing');

                expect(context.battlefieldMarine).toBeInZone('hand', context.player2);
                expect(context.vanquish).toBeInZone('hand', context.player2);
                expect(context.millenniumFalcon).toBeInZone('hand', context.player3);
                expect(context.atst.getPower()).toBe(6);
                expect(context.consularSecurityForce.getHp()).toBe(7);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('should not work when there are only Vehicle units in play', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['kouhun-assassination'],
                    spaceArena: ['awing']
                },
                player2: {
                    hand: ['vanquish'],
                    groundArena: ['atst']
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.kouhunAssassination);
            context.player2.clickCard(context.vanquish);

            expect(context.player2).toBeActivePlayer();

            expect(context.awing.getPower()).toBe(1);
            expect(context.awing.getHp()).toBe(2);
            expect(context.atst.getPower()).toBe(6);
            expect(context.atst.getHp()).toBe(7);
        });
    });
});
