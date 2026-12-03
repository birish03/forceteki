describe('Emissary\'s Sheathipede', function () {
    integration(function (contextRef) {
        it('Emissary\'s Sheathipede\'s ability should allow opponent to choose to ready a resource when defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['takedown'],
                    leader: 'chewbacca#walking-carpet',
                    resources: 4
                },
                player2: {
                    spaceArena: ['emissarys-sheathipede'],
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.takedown);
            context.player1.clickCard(context.emissarysSheathipede);

            expect(context.player1).toHavePassAbilityPrompt('Ready a resource');
            context.player1.clickPrompt('Trigger');
            expect(context.player1.readyResourceCount).toBe(1);
        });

        it('Emissary\'s Sheathipede\'s ability should allow player to choose to ready a resource when defeated (defeat by No Glory Only Results)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['no-glory-only-results'],
                },
                player2: {
                    spaceArena: ['emissarys-sheathipede'],
                }
            });
            const { context } = contextRef;

            context.player2.exhaustResources(context.player2.resources.length);

            context.player1.clickCard(context.noGloryOnlyResults);
            context.player1.clickCard(context.emissarysSheathipede);

            expect(context.player2).toHavePassAbilityPrompt('Ready a resource');
            context.player2.clickPrompt('Trigger');
            expect(context.player2.readyResourceCount).toBe(1);
        });

        it('Emissary\'s Sheathipede\'s ability should not trigger if there no resource to ready', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    spaceArena: ['relentless#konstantines-folly']
                },
                player2: {
                    spaceArena: ['emissarys-sheathipede'],
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.relentless);
            context.player1.clickCard(context.emissarysSheathipede);

            expect(context.player1).not.toHavePassAbilityPrompt('Ready a resource');
            expect(context.player2).toBeActivePlayer();
            expect(context.emissarysSheathipede).toBeInZone('discard', context.player2);
        });

        describe('Emissary\'s Sheathipede\'s ability in a Twin Suns game', function () {
            beforeEach(async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['takedown'],
                        leader: 'chewbacca#walking-carpet',
                        resources: 4
                    },
                    player2: {
                        spaceArena: ['emissarys-sheathipede'],
                    },
                    player3: {
                        resources: 3
                    }
                });
            });

            it('lets each opponent decide for themselves whether to ready a resource', function () {
                const { context } = contextRef;
                context.player3.exhaustResources(3);

                context.player1.clickCard(context.takedown);
                context.player1.clickCard(context.emissarysSheathipede);

                expect(context.player1).toHavePassAbilityPrompt('Ready a resource');
                context.player1.clickPrompt('Trigger');

                expect(context.player3).toHavePassAbilityPrompt('Ready a resource');
                context.player3.clickPrompt('Pass');

                expect(context.player1.readyResourceCount).toBe(1);
                expect(context.player3.readyResourceCount).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('doesn\'t ask an opponent who has no exhausted resource', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.takedown);
                context.player1.clickCard(context.emissarysSheathipede);

                expect(context.player1).toHavePassAbilityPrompt('Ready a resource');
                context.player1.clickPrompt('Trigger');

                expect(context.player1.readyResourceCount).toBe(1);
                expect(context.player3.readyResourceCount).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
