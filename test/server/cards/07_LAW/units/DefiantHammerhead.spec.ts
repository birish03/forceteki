describe('Defiant Hammerhead', function () {
    integration(function (contextRef) {
        describe('Defiant Hammerhead\'s ability', function () {
            it('should give it +4/+0 and then defeat it after it completes the attack', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['bt1#blastomech', 'battlefield-marine'],
                        spaceArena: ['defiant-hammerhead'],
                        deck: ['daring-raid']
                    },
                    player2: {
                        spaceArena: [{ card: 'graceful-purrgil', upgrades: ['armor-of-fortune', 'legal-authority'] }]
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.defiantHammerhead);
                context.player1.clickCard(context.gracefulPurrgil);
                context.player1.clickPrompt('Trigger');

                expect(context.gracefulPurrgil.damage).toBe(10);
                expect(context.defiantHammerhead).toBeInZone('discard');
                expect(context.player2).toBeActivePlayer();
            });

            it('should be able to be passed', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['bt1#blastomech', 'battlefield-marine'],
                        spaceArena: ['defiant-hammerhead'],
                        deck: ['daring-raid']
                    },
                    player2: {
                        spaceArena: [{ card: 'graceful-purrgil', upgrades: ['armor-of-fortune', 'legal-authority'] }]
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.defiantHammerhead);
                context.player1.clickCard(context.gracefulPurrgil);
                context.player1.clickPrompt('Pass');

                expect(context.gracefulPurrgil.damage).toBe(6);
                expect(context.defiantHammerhead).toBeInZone('spaceArena');
                expect(context.player2).toBeActivePlayer();
            });

            it('should not trigger if not attacking a unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['bt1#blastomech', 'battlefield-marine'],
                        spaceArena: ['defiant-hammerhead'],
                        deck: ['daring-raid']
                    },
                });

                const { context } = contextRef;

                context.player1.clickCard(context.defiantHammerhead);
                context.player1.clickCard(context.p2Base);

                expect(context.p2Base.damage).toBe(6);
                expect(context.defiantHammerhead).toBeInZone('spaceArena');
                expect(context.player2).toBeActivePlayer();
            });

            it('should be defeated after its own attack, not after another attack during it', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        // each other friendly unit gains Ambush
                        groundArena: ['darth-vader#useless-to-resist'],
                        spaceArena: [{ card: 'defiant-hammerhead', upgrades: ['stolen-starpath-unit'] }]
                    },
                    player2: {
                        hand: ['atst'],
                        groundArena: ['wampa'],
                        spaceArena: [{ card: 'graceful-purrgil', upgrades: ['armor-of-fortune', 'legal-authority'] }]
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.defiantHammerhead);
                context.player1.clickCard(context.gracefulPurrgil);

                // Hammerhead's own ability first, then the Spy, which attacks the Wampa with Ambush
                context.player1.clickPrompt('If this unit is attacking a unit, you may give it +4/+0');
                context.player1.chooseListOption('AT-ST');
                context.player1.clickDone();
                context.player1.clickPrompt('Trigger');
                context.player1.clickCard(context.wampa);
                expect(context.wampa.damage).toBe(2);

                // 6 power, +4 for this attack and +1 from the upgrade
                expect(context.gracefulPurrgil.damage).toBe(11);
                expect(context.defiantHammerhead).toBeInZone('discard');
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});