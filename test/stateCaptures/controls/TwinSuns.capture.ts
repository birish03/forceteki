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

        it('defeating a Credit token can choose any player\'s, which is in their seat', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['arvel-skeen#win-and-walk-away'],
                    resources: 7,
                    hasInitiative: true,
                },
                player2: {
                    resources: 0,
                },
                player3: {
                    resources: 0,
                    credits: 2,
                },
                player4: {
                    resources: 0,
                },
            });
            const { context } = contextRef;
            const [player3Credit] = context.player3.findCardsByName('credit');

            const chain = captureChain(context.game, 'twin-suns-defeat-credit');

            chain.step('player1');
            context.player1.clickCard(context.arvelSkeen);

            // the Credit tokens to choose from are in their owners' seats
            chain.step('player1');
            context.player1.clickCard(player3Credit);

            chain.step('player1');
            context.player1.clickCard(context.p3Base);

            chain.step('player1');
            chain.save();
        });

        it('choosing 2 players lists every player by name, toggled one click at a time, then Done', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'count-dooku#offering-aid',
                    base: { card: 'echo-base', damage: 2 },
                    resources: 1,
                    hasInitiative: true,
                },
                player2: {
                    resources: 0,
                },
                player3: {
                    base: { card: 'tarkintown', damage: 3 },
                    resources: 0,
                },
                player4: {
                    resources: 0,
                },
            });
            const { context } = contextRef;

            const chain = captureChain(context.game, 'twin-suns-choose-players');

            chain.step('player1');
            context.player1.clickCard(context.countDooku);

            // "You" and each player by name, Done disabled until 2 are selected
            chain.step('player1');
            context.player1.clickPrompt('You');

            chain.step('player1');
            context.player1.clickPrompt('player2');

            // deselecting a player
            chain.step('player1');
            context.player1.clickPrompt('player2');

            chain.step('player1');
            context.player1.clickPrompt('player3');

            chain.step('player1');
            context.player1.clickPrompt('Done');

            chain.step('player1');
            chain.save();
        });
    });
});
