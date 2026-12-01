// "Each opponent" with several opponents affects every one of them (CR 11.4.2), and a hidden-information choice is made
// by each player for themself (CR 7.1.4a).
describe('Twin Suns "each opponent"', function () {
    integration(function (contextRef) {
        describe('No Bargain in a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['no-bargain'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa', 'battlefield-marine'],
                    },
                    player3: {
                        hand: ['pyke-sentinel', 'cartel-spacer'],
                    },
                });
            });

            it('makes each opponent discard a card of their choice, then its player draws', function () {
                const { context } = contextRef;

                const player1HandSize = context.player1.handSize;
                context.player1.clickCard(context.noBargain);

                expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.battlefieldMarine]);
                context.player2.clickCard(context.wampa);

                expect(context.player3).toBeAbleToSelectExactly([context.pykeSentinel, context.cartelSpacer]);
                context.player3.clickCard(context.cartelSpacer);

                expect(context.wampa).toBeInZone('discard', context.player2);
                expect(context.cartelSpacer).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine).toBeInZone('hand', context.player2);
                expect(context.pykeSentinel).toBeInZone('hand', context.player3);

                // No Bargain left the hand and a card was drawn
                expect(context.player1.handSize).toBe(player1HandSize);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('Tip the Scale ("look at an opponent\'s hand") in a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['tip-the-scale'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa', 'repair'],
                    },
                    player3: {
                        hand: ['pyke-sentinel', 'vanquish'],
                    },
                });
            });

            it('looks at the chosen opponent\'s hand and discards a non-unit card from it', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.tipTheScale);
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');

                expect(context.player1).toHaveExactDisplayPromptCards({
                    selectable: [context.vanquish],
                    invalid: [context.pykeSentinel]
                });
                context.player1.clickCardInDisplayCardPrompt(context.vanquish);

                expect(context.vanquish).toBeInZone('discard', context.player3);
                expect(context.repair).toBeInZone('hand', context.player2);
            });
        });
    });
});
