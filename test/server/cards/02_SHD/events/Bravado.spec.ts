describe('Bravado', function () {
    integration(function (contextRef) {
        it('Bravado readies unit with cost reduction when smuggled', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }, 'tech#source-of-insight'],
                    hand: ['takedown', 'bravado']
                },
                player2: {
                    groundArena: ['rebel-pathfinder']
                }
            });

            const { context } = contextRef;

            context.player1.moveCard(context.bravado, 'resource');
            context.player1.readyResources(10);

            context.player1.clickCard(context.takedown);
            context.player1.clickCard(context.rebelPathfinder);

            context.player2.passAction();
            context.player1.readyResources(10);

            expect(context.battlefieldMarine.exhausted).toBe(true);
            context.player1.clickCard(context.bravado);
            context.player1.clickCard(context.battlefieldMarine);
            // Base cost of 5 plus Tech cost add-on of 2, minus Bravado cost reduction of 2
            expect(context.player1.exhaustedResourceCount).toBe(5);
            expect(context.battlefieldMarine.exhausted).toBe(false);
        });

        // Ruling 2025-04-30 (CR 7.7.5D): if an effect replaces a unit's defeat, the unit is not
        // considered defeated. So a replaced defeat does not count toward Bravado's cost reduction.
        it('does not get its cost reduction when the only enemy "defeat" this phase was replaced (e.g. L3-37 attaches instead)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }],
                    hand: ['takedown', 'bravado']
                },
                player2: {
                    groundArena: ['l337#get-out-of-my-seat', 'atst']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.takedown);
            context.player1.clickCard(context.l337);

            // she attaches to the AT-ST instead, so no unit was defeated
            context.player2.clickPrompt('Trigger');
            context.player2.clickCard(context.atst);
            expect(context.atst).toHaveExactUpgradeNames(['l337#get-out-of-my-seat']);

            context.player2.passAction();
            context.player1.readyResources(20);

            context.player1.clickCard(context.bravado);
            context.player1.clickCard(context.battlefieldMarine);

            // full cost of 5, no reduction
            expect(context.player1.exhaustedResourceCount).toBe(5);
        });

        it('Bravado does not get the cost reduction when only an enemy upgrade was defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }],
                    hand: ['confiscate', 'bravado']
                },
                player2: {
                    groundArena: [{ card: 'wampa', upgrades: ['academy-training'] }]
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.confiscate);
            context.player1.clickCard(context.academyTraining);
            expect(context.academyTraining).toBeInZone('discard', context.player2);

            context.player2.passAction();
            context.player1.readyResources(20);

            context.player1.clickCard(context.bravado);
            context.player1.clickCard(context.battlefieldMarine);

            // full cost of 5, no reduction
            expect(context.player1.exhaustedResourceCount).toBe(5);
            expect(context.player2).toBeActivePlayer();
        });

        it('Bravado does not get the cost reduction when an enemy unit was taken and defeated with No Glory, Only Results', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: [{ card: 'battlefield-marine', exhausted: true }],
                    hand: ['no-glory-only-results', 'bravado']
                },
                player2: {
                    groundArena: ['wampa']
                }
            });

            const { context } = contextRef;

            // Wampa is defeated while player1 controls it, so it was not an enemy unit
            context.player1.clickCard(context.noGloryOnlyResults);
            context.player1.clickCard(context.wampa);
            expect(context.wampa).toBeInZone('discard', context.player2);

            context.player2.passAction();
            context.player1.readyResources(20);

            context.player1.clickCard(context.bravado);
            context.player1.clickCard(context.battlefieldMarine);

            // full cost of 5, no reduction
            expect(context.player1.exhaustedResourceCount).toBe(5);
            expect(context.battlefieldMarine.exhausted).toBe(false);
            expect(context.player2).toBeActivePlayer();
        });
    });
});