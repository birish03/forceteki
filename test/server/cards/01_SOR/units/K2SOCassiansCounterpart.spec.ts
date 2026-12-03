describe('K-2SO, Cassian\'s Counterpart', function() {
    integration(function(contextRef) {
        describe('K-2SO\'s When Defeated ability', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['k2so#cassians-counterpart'],
                    },
                    player2: {
                        hand: ['wampa'],
                        groundArena: ['krayt-dragon'],
                    },
                    autoSingleTarget: true
                });
            });

            it('should either deal 3 damage to the opponent\'s base or the opponent discards a card from their hand', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.k2so);
                context.player1.clickCard(context.kraytDragon);
                expect(context.player1).toHaveExactPromptButtons(['Deal 3 damage to opponent\'s base', 'The opponent discards a card']);
                expect(context.player1).not.toHavePassAbilityButton();

                context.player1.clickPrompt('The opponent discards a card');
                expect(context.player2.handSize).toBe(0);
                expect(context.wampa).toBeInZone('discard');

                context.player1.moveCard(context.k2so, 'groundArena');
                context.player2.clickCard(context.kraytDragon);
                context.player2.clickCard(context.k2so);
                expect(context.player1).toHaveExactPromptButtons(['Deal 3 damage to opponent\'s base', 'The opponent discards a card']);
                expect(context.player1).not.toHavePassAbilityButton();

                context.player1.clickPrompt('The opponent discards a card');
                expect(context.player2.handSize).toBe(0);

                context.player1.moveCard(context.k2so, 'groundArena');
                context.moveToNextActionPhase();

                context.player1.clickCard(context.k2so);
                context.player1.clickCard(context.kraytDragon);
                expect(context.p2Base.damage).toBe(2);

                expect(context.player1).toHaveExactPromptButtons(['Deal 3 damage to opponent\'s base', 'The opponent discards a card']);
                expect(context.player1).not.toHavePassAbilityButton();

                context.player1.clickPrompt('Deal 3 damage to opponent\'s base');
                expect(context.p2Base.damage).toBe(5);
            });
        });

        it('should work with No Glory, Only Results', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['k2so#cassians-counterpart', 'wampa']
                },
                player2: {
                    hand: ['no-glory-only-results'],
                    groundArena: ['maul#shadow-collective-visionary'],
                    hasInitiative: true
                }
            });
            const { context } = contextRef;

            context.player2.clickCard(context.noGloryOnlyResults);
            context.player2.clickCard(context.k2so);
            expect(context.player2).toHaveExactPromptButtons(['Deal 3 damage to opponent\'s base', 'The opponent discards a card']);
            context.player2.clickPrompt('Deal 3 damage to opponent\'s base');
            expect(context.p1Base.damage).toBe(3);

            context.player1.passAction();
        });

        describe('K-2SO\'s When Defeated ability in a Twin Suns game', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['k2so#cassians-counterpart'],
                    },
                    player2: {
                        hand: ['wampa'],
                        groundArena: ['krayt-dragon'],
                    },
                    player3: {
                        hand: ['atst', 'vanquish'],
                    }
                });
            });

            it('makes one choice for each opponent, and resolves them together', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.k2so);
                context.player1.clickCard(context.kraytDragon);

                expect(context.player1).toHaveExactPromptButtons(['Deal 3 damage to player2\'s base', 'player2 discards a card']);
                context.player1.clickPrompt('player2 discards a card');
                expect(context.player2).toBeAbleToSelectExactly([context.wampa]);
                context.player2.clickCard(context.wampa);

                expect(context.player1).toHaveExactPromptButtons(['Deal 3 damage to player3\'s base', 'player3 discards a card']);
                expect(context.wampa).toBeInZone('hand');
                context.player1.clickPrompt('Deal 3 damage to player3\'s base');

                expect(context.wampa).toBeInZone('discard');
                expect(context.p3Base.damage).toBe(3);
                expect(context.p2Base.damage).toBe(0);
                expect(context.player3.handSize).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });

            it('lets an opponent with several cards in hand choose the card they discard', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.k2so);
                context.player1.clickCard(context.kraytDragon);

                context.player1.clickPrompt('Deal 3 damage to player2\'s base');
                context.player1.clickPrompt('player3 discards a card');

                expect(context.player3).toBeAbleToSelectExactly([context.atst, context.vanquish]);
                context.player3.clickCard(context.vanquish);

                expect(context.p2Base.damage).toBe(3);
                expect(context.vanquish).toBeInZone('discard');
                expect(context.atst).toBeInZone('hand');
                expect(context.wampa).toBeInZone('hand');
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
