import { captureChain } from '../StateCapture';

describe('Control captures: Twin Suns', function() {
    integration(function(contextRef) {
        it('a unit attacks a unit of an opponent who is not next in turn order', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['wampa'],
                    resources: 0,
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['consular-security-force'],
                    resources: 0,
                },
                player3: {
                    groundArena: ['battlefield-marine'],
                    resources: 0,
                },
                player4: {
                    groundArena: ['death-star-stormtrooper'],
                    resources: 0,
                },
            });
            const { context } = contextRef;

            const chain = captureChain(context.game, 'twin-suns-attack');

            chain.step('player1');
            context.player1.clickCard(context.wampa);

            // every opponent's ground units and bases can be attacked
            chain.step('player1');
            context.player1.clickCard(context.battlefieldMarine);

            chain.step('player1');
            chain.save();
        });

        it('an ability that affects "an opponent" asks which one', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['viper-probe-droid'],
                    resources: 2,
                    hasInitiative: true,
                },
                player2: {
                    hand: ['wampa'],
                    resources: 0,
                },
                player3: {
                    hand: ['pyke-sentinel', 'cartel-spacer'],
                    resources: 0,
                },
                player4: {
                    hand: ['alliance-xwing'],
                    resources: 0,
                },
            });
            const { context } = contextRef;

            const chain = captureChain(context.game, 'twin-suns-choose-opponent');

            chain.step('player1');
            context.player1.clickCard(context.viperProbeDroid);

            chain.step('player1');
            context.player1.clickPrompt('player3');

            chain.step('player1');
            context.player1.clickDone();

            chain.step('player1');
            chain.save();
        });
    });
});
