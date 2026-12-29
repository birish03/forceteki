// "N enemy resources" may be taken from any opponents, in any split (ruling R29). What then happens to a resource happens
// to its own controller.
describe('Twin Suns "3 enemy resources"', function () {
    integration(function (contextRef) {
        describe('Scanning Officer in a three-player game', function () {
            it('asks how to split the three between the opponents, and each one\'s controller replaces it from their own deck', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['scanning-officer'], hasInitiative: true },
                    player2: { resources: ['wampa', 'pyke-sentinel'], deck: ['atst'] },
                    player3: { resources: ['reckless-gunslinger', 'armed-to-the-teeth'], deck: ['battlefield-marine', 'frontier-atrt', 'cartel-spacer'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.scanningOfficer);
                expect(context.player1).toHavePrompt('Choose whose resources to reveal');

                // no more of a player's than they have
                expect(context.player1).toHaveExactPromptButtons([
                    'Reveal 2 of player2\'s and 1 of player3\'s resources',
                    'Reveal 1 of player2\'s and 2 of player3\'s resources',
                ]);
                context.player1.clickPrompt('Reveal 1 of player2\'s and 2 of player3\'s resources');
                context.player1.clickDone();

                // both of player3's have Smuggle, neither of player2's does
                expect(context.recklessGunslinger).toBeInZone('discard', context.player3);
                expect(context.armedToTheTeeth).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine).toBeInZone('resource', context.player3);
                expect(context.frontierAtrt).toBeInZone('resource', context.player3);
                expect(context.cartelSpacer).toBeInZone('deck', context.player3);
                expect(context.player2.resources.length).toBe(2);
                expect(context.atst).toBeInZone('deck', context.player2);
                expect(context.player2).toBeActivePlayer();
            });

            it('replaces resources of two opponents, each from their own deck', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['scanning-officer'], hasInitiative: true },
                    player2: { resources: ['collections-starhopper'], deck: ['atst'] },
                    player3: { resources: ['reckless-gunslinger', 'wampa'], deck: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                // three enemy resources in all, so there is nothing to ask
                context.player1.clickCard(context.scanningOfficer);
                expect(context.player1).toHaveExactViewableDisplayPromptCards([context.collectionsStarhopper, context.recklessGunslinger, context.wampa]);
                context.player1.clickDone();

                expect(context.collectionsStarhopper).toBeInZone('discard', context.player2);
                expect(context.atst).toBeInZone('resource', context.player2);
                expect(context.recklessGunslinger).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine).toBeInZone('resource', context.player3);
                expect(context.wampa).toBeInZone('resource', context.player3);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('Elia Kane in a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['elia-kane#false-convert'], hasInitiative: true },
                    player2: { resources: ['wampa'], deck: ['atst'] },
                    player3: { resources: ['pyke-sentinel', { card: 'cartel-spacer', exhausted: true }, 'vanquish'], deck: ['battlefield-marine'] },
                });
            });

            it('looks at resources of several opponents, and only the defeated one\'s controller replaces it', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.eliaKane);
                expect(context.player1).toHavePrompt('Choose whose resources to look at');
                expect(context.player1).toHaveExactPromptButtons([
                    'Look at 3 of player3\'s resources',
                    'Look at 1 of player2\'s and 2 of player3\'s resources',
                ]);
                context.player1.clickPrompt('Look at 1 of player2\'s and 2 of player3\'s resources');

                context.player1.clickCardInDisplayCardPrompt(context.wampa);

                expect(context.wampa).toBeInZone('discard', context.player2);
                expect(context.atst).toBeInZone('resource', context.player2);
                expect(context.atst.exhausted).toBeFalse();
                expect(context.player3.resources.length).toBe(3);
                expect(context.battlefieldMarine).toBeInZone('deck', context.player3);
                expect(context.player2).toBeActivePlayer();
            });

            it('says whose each resource is and whether it is ready', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.eliaKane);
                context.player1.clickPrompt('Look at 3 of player3\'s resources');

                expect(context.player1).toHaveExactSelectableDisplayPromptCards([
                    { card: context.pykeSentinel, displayText: 'player3: Ready' },
                    { card: context.cartelSpacer, displayText: 'player3: Exhausted' },
                    { card: context.vanquish, displayText: 'player3: Ready' },
                ]);
                context.player1.clickPrompt('Take nothing');

                expect(context.player3.resources.length).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('readies one opponent\'s resource, and asks for no opponent when a friendly one is chosen instead (Leia Organa, Defiant Princess)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['leia-organa#defiant-princess', 'waylay'], resources: 30, hasInitiative: true },
                player2: { resources: { readyCount: 0, exhaustedCount: 2 } },
                player3: { resources: { readyCount: 0, exhaustedCount: 2 } },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.leiaOrgana);
            context.player1.clickPrompt('Ready an enemy resource');
            expect(context.player1).toHavePrompt('Choose an opponent for \'Ready an enemy resource\'');
            context.player1.clickPrompt('player3');
            expect(context.player2.exhaustedResourceCount).toBe(2);
            expect(context.player3.exhaustedResourceCount).toBe(1);

            // played again: her own resource, without another question
            context.player2.claimInitiative();
            context.player3.clickPrompt('Claim Blast');
            context.player1.clickCard(context.waylay);
            context.player1.clickCard(context.leiaOrgana);
            context.player1.clickCard(context.leiaOrgana);
            const paid = context.player1.exhaustedResourceCount;
            context.player1.clickPrompt('Ready a friendly resource');
            expect(context.player1.exhaustedResourceCount).toBe(paid - 1);
            expect(context.player1).toBeActivePlayer();
        });

        it('never offers the teammate\'s resources in 2v2 (Scanning Officer)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['scanning-officer'], hasInitiative: true },
                player2: { resources: ['wampa', 'pyke-sentinel', 'atst'] },
                player3: { resources: ['reckless-gunslinger', 'armed-to-the-teeth', 'collections-starhopper'] },
                player4: { resources: ['vanquish'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.scanningOfficer);
            expect(context.player1).toHaveExactPromptButtons([
                'Reveal 3 of player2\'s resources',
                'Reveal 2 of player2\'s and 1 of player4\'s resources',
            ]);
            context.player1.clickPrompt('Reveal 3 of player2\'s resources');
            expect(context.player1).toHaveExactViewableDisplayPromptCards([context.wampa, context.pykeSentinel, context.atst]);
            context.player1.clickDone();

            expect(context.player2).toBeActivePlayer();
        });
    });
});
