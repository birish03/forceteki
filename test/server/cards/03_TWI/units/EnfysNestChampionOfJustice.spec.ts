describe('Enfys Nest, Champion of Justice', function () {
    integration(function (contextRef) {
        describe('Enfys Nest\'s ability', function () {
            it('can return an enemy non-leader unit with less power than this unit to its owner\'s hand', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['enfys-nest#champion-of-justice', 'academy-training'],
                        groundArena: ['consular-security-force']
                    },
                    player2: {
                        groundArena: ['battlefield-marine', 'wampa', 'atst', 'maul#shadow-collective-visionary']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.enfysNest);

                // can bounce back unit which have power less or equal than 4
                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.wampa]);
                expect(context.player1).toHavePassAbilityButton();
                context.player1.clickCard(context.wampa);

                expect(context.player2).toBeActivePlayer();
                expect(context.wampa).toBeInZone('hand');

                context.player2.passAction();

                // add power to enfysNest
                context.player1.clickCard(context.academyTraining);
                context.player1.clickCard(context.enfysNest);

                context.readyCard(context.enfysNest);
                context.player2.passAction();

                context.player1.clickCard(context.enfysNest);
                context.player1.clickCard(context.p2Base);

                // can bounce back unit which have power less or equal than 6
                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.atst]);
                expect(context.player1).toHavePassAbilityButton();
                context.player1.clickCard(context.atst);

                expect(context.player2).toBeActivePlayer();
                expect(context.atst).toBeInZone('hand');
            });

            it('uses the power the unit last had when it is the copy defeated for uniqueness', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['enfys-nest#champion-of-justice'],
                        groundArena: [{ card: 'enfys-nest#champion-of-justice', upgrades: ['academy-training'] }]
                    },
                    player2: {
                        groundArena: ['battlefield-marine', 'wampa', 'atst']
                    }
                });

                const { context } = contextRef;
                const newCopy = context.player1.findCardByName('enfys-nest#champion-of-justice', 'hand');

                context.player1.clickCard(newCopy);
                context.player1.clickCard(newCopy);
                expect(newCopy).toBeInZone('discard', context.player1);

                // less than its own 5 power, not the 7 of the copy still in play
                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.wampa]);
                context.player1.clickCard(context.wampa);

                expect(context.wampa).toBeInZone('hand', context.player2);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
