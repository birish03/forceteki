describe('Fire Across the Galaxy', function () {
    integration(function (contextRef) {
        it('should use all available friendly Spectre When Played abilities', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['fire-across-the-galaxy'],
                    groundArena: [{ card: 'ezra-bridger#spectre-six', damage: 3 }, 'chopper#spectre-three', 'academy-defense-walker'],
                    spaceArena: ['the-ghost#spectre-home-base'],
                },
                player2: {
                    groundArena: ['kanan-jarrus#spectre-one'],
                    spaceArena: ['ruthless-raider']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.fireAcrossTheGalaxy);

            expect(context.player1).toBeAbleToSelectExactly([context.ezraBridger, context.chopper, context.theGhost]);
            expect(context.player1).toHaveChooseNothingButton();
            context.player1.clickCard(context.ezraBridger);

            // Ezra ability should be first
            expect(context.player1).toHavePrompt('Heal 4 damage from a unit');
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger.damage).toBe(0);

            // Chopper after
            expect(context.player1).toBeAbleToSelectExactly([context.chopper, context.theGhost]);
            context.player1.clickCard(context.chopper);
            expect(context.chopper).toHaveExactUpgradeNames(['experience', 'experience']);

            // Ghost last
            expect(context.player1).toBeAbleToSelectExactly([context.theGhost]);
            context.player1.clickCard(context.theGhost);
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger).toHaveExactUpgradeNames(['shield']);

            expect(context.player2).toBeActivePlayer();
        });

        it('should use some of the available friendly Spectre When Played abilities', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['fire-across-the-galaxy'],
                    groundArena: [{ card: 'ezra-bridger#spectre-six', damage: 3 }, 'chopper#spectre-three', 'academy-defense-walker'],
                    spaceArena: ['the-ghost#spectre-home-base'],
                },
                player2: {
                    groundArena: ['kanan-jarrus#spectre-one'],
                    spaceArena: ['ruthless-raider']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.fireAcrossTheGalaxy);

            expect(context.player1).toBeAbleToSelectExactly([context.ezraBridger, context.chopper, context.theGhost]);
            expect(context.player1).toHaveChooseNothingButton();
            context.player1.clickCard(context.ezraBridger);

            // Ezra ability should be first
            expect(context.player1).toHavePrompt('Heal 4 damage from a unit');
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger.damage).toBe(0);

            // Ghost last
            context.player1.clickCard(context.theGhost);
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger).toHaveExactUpgradeNames(['shield']);
            context.player1.clickPrompt('Choose nothing');

            expect(context.player2).toBeActivePlayer();
            // Chopper trigger and resolve shouldn't have happened
            expect(context.chopper.isUpgraded()).toBeFalse();
        });

        it('should not be able to select a spectre that has lost its abilities', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['fire-across-the-galaxy'],
                    groundArena: [{ card: 'ezra-bridger#spectre-six', damage: 3 }, { card: 'chopper#spectre-three', upgrades: ['imprisoned'] }, 'academy-defense-walker'],
                    spaceArena: ['the-ghost#spectre-home-base'],
                },
                player2: {
                    groundArena: ['kanan-jarrus#spectre-one'],
                    spaceArena: ['ruthless-raider']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.fireAcrossTheGalaxy);

            expect(context.player1).toBeAbleToSelectExactly([context.ezraBridger, context.theGhost]);
            expect(context.player1).toHaveChooseNothingButton();
            context.player1.clickCard(context.ezraBridger);

            // Ezra ability should be first
            expect(context.player1).toHavePrompt('Heal 4 damage from a unit');
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger.damage).toBe(0);

            // Ghost last
            context.player1.clickCard(context.theGhost);
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger).toHaveExactUpgradeNames(['shield']);

            expect(context.player2).toBeActivePlayer();
            // Chopper trigger and resolve shouldn't have happened
            expect(context.chopper).toHaveExactUpgradeNames(['imprisoned']);
        });

        // Ruling 2026-05-06: for "use any number of ... abilities" (like Fire Across the Galaxy), the
        // player may see the resolution of each ability before choosing the next one to use — they are
        // NOT required to commit to the full set of abilities up front.
        // NOTE: currently fails — the engine makes you select the entire set of Spectre abilities up
        // front (see the passing tests above, which click all chosen units then 'Done' before any
        // ability resolves) and only then resolves them. This documents the intended choose-as-you-go
        // behavior.
        it('lets the player resolve one Spectre When Played ability and see the result before choosing the next', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['fire-across-the-galaxy'],
                    groundArena: ['sabine-wren#liberator-of-krownest', 'chopper#spectre-three', 'zeb-orrelios#spectre-four'],
                    deck: ['wampa', 'atst']
                },
                player2: {
                    groundArena: ['coastal-catamarans']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.fireAcrossTheGalaxy);
            context.player1.clickCard(context.zebOrrelios);
            context.player1.clickCard(context.coastalCatamarans);
            expect(context.coastalCatamarans.damage).toBe(5);

            expect(context.player1).toBeAbleToSelectExactly([context.sabineWren, context.chopper]);
            context.player1.clickCard(context.chopper);
            expect(context.chopper).toHaveExactUpgradeNames(['experience', 'experience']);

            expect(context.player1).toBeAbleToSelectExactly([context.sabineWren]);
            context.player1.clickPrompt('Choose nothing');
            expect(context.player1.deck.length).toBe(2);
            expect(context.player2).toBeActivePlayer();
        });
    });
});