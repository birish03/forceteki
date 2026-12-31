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

        describe('Ziro the Hutt ("for each opponent, you may") in a three-player game', function () {
            const setupAsync = (player1: object) => contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true, ...player1 },
                player2: { groundArena: ['battlefield-marine'], spaceArena: ['cartel-spacer'], resources: 4 },
                player3: { groundArena: ['wampa'], spaceArena: ['tieln-fighter'], resources: 4 },
            });

            it('exhausts a unit of each opponent when played, each one optional', async function () {
                await setupAsync({ hand: ['ziro-the-hutt#colorful-schemer'] });
                const { context } = contextRef;

                context.player1.clickCard(context.ziroTheHutt);
                expect(context.player1).toHavePrompt('Exhaust a unit player2 controls');
                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.cartelSpacer]);
                expect(context.player1).toHaveChooseNothingButton();
                context.player1.clickCard(context.cartelSpacer);

                expect(context.player1).toHavePrompt('Exhaust a unit player3 controls');
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.tielnFighter]);
                context.player1.clickCard(context.wampa);

                expect(context.cartelSpacer.exhausted).toBeTrue();
                expect(context.wampa.exhausted).toBeTrue();
                expect(context.battlefieldMarine.exhausted).toBeFalse();
                expect(context.tielnFighter.exhausted).toBeFalse();
                expect(context.player2).toBeActivePlayer();
            });

            it('can skip one opponent and still exhaust a unit of the next', async function () {
                await setupAsync({ hand: ['ziro-the-hutt#colorful-schemer'] });
                const { context } = contextRef;

                context.player1.clickCard(context.ziroTheHutt);
                context.player1.clickPrompt('Choose nothing');
                context.player1.clickCard(context.wampa);

                expect(context.battlefieldMarine.exhausted).toBeFalse();
                expect(context.wampa.exhausted).toBeTrue();
                expect(context.player2).toBeActivePlayer();
            });

            it('exhausts a resource of each opponent on attack, each one optional', async function () {
                await setupAsync({ groundArena: ['ziro-the-hutt#colorful-schemer'] });
                const { context } = contextRef;

                context.player1.clickCard(context.ziroTheHutt);
                context.player1.clickCard(context.player3.base);
                expect(context.player1).toHavePassAbilityPrompt('Exhaust a resource player2 controls');
                context.player1.clickPrompt('Pass');
                expect(context.player1).toHavePassAbilityPrompt('Exhaust a resource player3 controls');
                context.player1.clickPrompt('Trigger');

                expect(context.player2.readyResourceCount).toBe(4);
                expect(context.player3.readyResourceCount).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('Duchess\'s Investigators makes each opponent discard a random card', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['duchesss-investigators', 'waylay'], hasInitiative: true },
                player2: { hand: ['wampa', 'repair'] },
                player3: { hand: ['pyke-sentinel', 'vanquish'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.duchesssInvestigators);
            context.player1.clickCard(context.waylay);
            context.player2.clickDone();
            context.player3.clickDone();

            expect(context.player2.handSize).toBe(1);
            expect(context.player3.handSize).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
