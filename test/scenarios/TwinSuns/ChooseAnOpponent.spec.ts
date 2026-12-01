// "An opponent" with several opponents: the ability's player chooses which opponent it affects (CR 11.4.2).
describe('Twin Suns choosing an opponent', function () {
    integration(function (contextRef) {
        describe('Viper Probe Droid ("look at an opponent\'s hand") in a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['viper-probe-droid'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa'],
                    },
                    player3: {
                        hand: ['pyke-sentinel', 'cartel-spacer'],
                    },
                    player4: {
                        hand: ['alliance-xwing'],
                    },
                });
            });

            it('asks which opponent, then shows only that opponent\'s hand', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.viperProbeDroid);

                expect(context.player1).toHavePrompt('Choose an opponent for \'Look at an opponent\'s hand.\'');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3', 'player4']);
                context.player1.clickPrompt('player3');

                expect(context.player1).toHaveExactViewableDisplayPromptCards([context.pykeSentinel, context.cartelSpacer]);
                context.player1.clickDone();

                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
