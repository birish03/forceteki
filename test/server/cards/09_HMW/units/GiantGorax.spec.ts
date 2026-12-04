describe('Giant Gorax', function () {
    integration(function (contextRef) {
        const damagePrompt = 'Your opponent deals 3 damage to your base or a unit you control';
        const discardPrompt = 'Discard a card from your hand and defeat a resource you control';

        describe('Giant Gorax\'s on attack ability (controlling an Endor base)', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['giant-gorax'],
                        base: 'shield-generator-complex'
                    },
                    player2: {
                        hand: ['protector', 'awing'],
                        groundArena: ['atst'],
                        resources: ['yoda#old-master', 'rey#skywalker']
                    }
                });
            });

            it('should deal 3 damage to an enemy base or an enemy unit', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.giantGorax);
                context.player1.clickCard(context.p2Base);

                expect(context.player2).toHavePrompt('Choose an effect for Giant Gorax');
                expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);
                expect(context.player1).toHavePrompt('Waiting for opponent to choose an effect for Giant Gorax');
                expect(context.player2.currentPrompt().promptDescription).toBe('You\'re choosing for your opponent\'s ability.');

                context.player2.clickPrompt(damagePrompt);

                expect(context.player1).toHavePrompt('Deal 3 damage to an enemy unit or base');
                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.p2Base]);
                context.player1.clickCard(context.atst);

                expect(context.player2).toBeActivePlayer();
                expect(context.atst.damage).toBe(3);
            });

            it('should make your opponent discard a card from hand and defeat a resource', function () {
                const { context } = contextRef;

                const player2ResourceCount = context.player2.resources.length;

                context.player1.clickCard(context.giantGorax);
                context.player1.clickCard(context.p2Base);

                expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

                context.player2.clickPrompt(discardPrompt);

                expect(context.player2).toHavePrompt('Choose a card to discard for Giant Gorax\'s effect');
                expect(context.player2).toBeAbleToSelectExactly([context.awing, context.protector]);
                context.player2.clickCard(context.awing);

                expect(context.player2).toHavePrompt('Defeat a resource you control');
                expect(context.player2).toBeAbleToSelectExactly([context.yoda, context.rey]);
                context.player2.clickCard(context.rey);

                expect(context.player2).toBeActivePlayer();
                expect(context.rey).toBeInZone('discard');
                expect(context.awing).toBeInZone('discard');
                expect(context.player2.resources.length).toBe(player2ResourceCount - 1);
            });
        });

        it('Giant Gorax\'s on attack ability (controlling an Endor base) should make your opponent defeat a resource (no hand)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'shield-generator-complex'
                },
                player2: {
                    groundArena: ['atst'],
                    resources: ['yoda#old-master', 'rey#skywalker']
                }
            });
            const { context } = contextRef;

            const player2ResourceCount = context.player2.resources.length;

            context.player1.clickCard(context.giantGorax);
            context.player1.clickCard(context.p2Base);

            expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

            context.player2.clickPrompt(discardPrompt);

            expect(context.player2).toBeAbleToSelectExactly([context.yoda, context.rey]);
            context.player2.clickCard(context.rey);

            expect(context.player2).toBeActivePlayer();
            expect(context.rey).toBeInZone('discard');
            expect(context.player2.resources.length).toBe(player2ResourceCount - 1);
        });

        it('Giant Gorax\'s on attack ability (controlling an Endor base) should make your opponent discard a card from hand (no resource)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'shield-generator-complex'
                },
                player2: {
                    hand: ['yoda#old-master', 'rey#skywalker'],
                    resources: []
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.giantGorax);
            context.player1.clickCard(context.p2Base);

            expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

            context.player2.clickPrompt(discardPrompt);

            expect(context.player2).toBeAbleToSelectExactly([context.yoda, context.rey]);
            context.player2.clickCard(context.rey);

            expect(context.player2).toBeActivePlayer();
            expect(context.rey).toBeInZone('discard');
            expect(context.player2.resources.length).toBe(0);
        });

        it('Giant Gorax\'s on attack ability (controlling an Endor base) lets the opponent choose the discard option with no cards in hand or resources', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'shield-generator-complex'
                },
                player2: {
                    groundArena: ['atst'],
                    hand: [],
                    resources: []
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.giantGorax);
            context.player1.clickCard(context.p2Base);

            expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

            context.player2.clickPrompt(discardPrompt);

            expect(context.player2).toBeActivePlayer();
            expect(context.atst.damage).toBe(0);
            expect(context.player2.resources.length).toBe(0);
        });

        describe('Giant Gorax\'s when defeated ability (controlling an Endor base)', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['giant-gorax'],
                        base: 'shield-generator-complex'
                    },
                    player2: {
                        hasInitiative: true,
                        hand: ['protector', 'rivals-fall', 'awing'],
                        groundArena: ['atst'],
                        resources: ['yoda#old-master', 'rey#skywalker', 'wampa', 'porg', 'echo#restored', 'wrecker#boom']
                    }
                });
            });

            it('should deal 3 damage to a enemy base or an enemy unit', function () {
                const { context } = contextRef;

                context.player2.clickCard(context.rivalsFall);
                context.player2.clickCard(context.giantGorax);

                expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

                context.player2.clickPrompt(damagePrompt);

                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.p2Base]);
                context.player1.clickCard(context.atst);

                expect(context.player1).toBeActivePlayer();
                expect(context.atst.damage).toBe(3);
            });

            it('should make your opponent discard a card from hand and defeat a resource', function () {
                const { context } = contextRef;

                const player2ResourceCount = context.player2.resources.length;

                context.player2.clickCard(context.rivalsFall);
                context.player2.clickCard(context.giantGorax);

                expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

                context.player2.clickPrompt(discardPrompt);

                expect(context.player2).toBeAbleToSelectExactly([context.awing, context.protector]);
                context.player2.clickCard(context.awing);

                expect(context.player2).toBeAbleToSelectExactly([context.yoda, context.rey, context.wampa, context.porg, context.wrecker, context.echo]);
                context.player2.clickCard(context.rey);

                expect(context.player1).toBeActivePlayer();
                expect(context.rey).toBeInZone('discard');
                expect(context.awing).toBeInZone('discard');
                expect(context.player2.resources.length).toBe(player2ResourceCount - 1);
            });
        });

        describe('Giant Gorax\'s when defeated ability (No Glory Only Results, controlling an Endor base)', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['protector', 'awing'],
                        groundArena: ['giant-gorax', 'atst'],
                        resources: ['yoda#old-master', 'rey#skywalker', 'wampa', 'porg', 'echo#restored', 'wrecker#boom']
                    },
                    player2: {
                        hasInitiative: true,
                        base: 'shield-generator-complex',
                        hand: ['no-glory-only-results'],
                    }
                });
            });

            it('should deal 3 damage to a enemy base or an enemy unit', function () {
                const { context } = contextRef;

                context.player2.clickCard(context.noGloryOnlyResults);
                context.player2.clickCard(context.giantGorax);

                expect(context.player1).toHaveExactPromptButtons([damagePrompt, discardPrompt]);

                context.player1.clickPrompt(damagePrompt);

                expect(context.player2).toBeAbleToSelectExactly([context.atst, context.p1Base]);
                context.player2.clickCard(context.atst);

                expect(context.player1).toBeActivePlayer();
                expect(context.atst.damage).toBe(3);
            });

            it('should make your opponent discard a card from hand and defeat a resource', function () {
                const { context } = contextRef;

                const player2ResourceCount = context.player1.resources.length;

                context.player2.clickCard(context.noGloryOnlyResults);
                context.player2.clickCard(context.giantGorax);

                expect(context.player1).toHaveExactPromptButtons([damagePrompt, discardPrompt]);
                context.player1.clickPrompt(discardPrompt);

                expect(context.player1).toBeAbleToSelectExactly([context.awing, context.protector]);
                context.player1.clickCard(context.awing);

                expect(context.player1).toBeAbleToSelectExactly([context.yoda, context.rey, context.wampa, context.porg, context.wrecker, context.echo]);
                context.player1.clickCard(context.rey);

                expect(context.player1).toBeActivePlayer();
                expect(context.rey).toBeInZone('discard');
                expect(context.awing).toBeInZone('discard');
                expect(context.player1.resources.length).toBe(player2ResourceCount - 1);
            });
        });

        it('Giant Gorax\'s on attack ability should not trigger when not controlling an Endor base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'colossus'
                },
                player2: {
                    hand: ['protector', 'awing'],
                    groundArena: ['atst'],
                    resources: ['yoda#old-master', 'rey#skywalker']
                }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.giantGorax);
            context.player1.clickCard(context.p2Base);

            expect(context.player2).toBeActivePlayer();
        });

        it('Giant Gorax\'s when defeated ability should not trigger when not controlling an Endor base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'colossus'
                },
                player2: {
                    hasInitiative: true,
                    hand: ['protector', 'awing', 'rivals-fall'],
                    groundArena: ['atst'],
                }
            });
            const { context } = contextRef;

            context.player2.clickCard(context.rivalsFall);
            context.player2.clickCard(context.giantGorax);

            expect(context.player1).toBeActivePlayer();
        });

        it('Giant Gorax\'s when defeated ability should not trigger when not controlling an Endor base (No Glory Only Results)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['giant-gorax'],
                    base: 'shield-generator-complex'
                },
                player2: {
                    hasInitiative: true,
                    base: 'colossus',
                    hand: ['no-glory-only-results'],
                    groundArena: ['atst'],
                }
            });
            const { context } = contextRef;

            context.player2.clickCard(context.noGloryOnlyResults);
            context.player2.clickCard(context.giantGorax);

            expect(context.player1).toBeActivePlayer();
        });

        describe('Giant Gorax\'s on attack ability in a Twin Suns game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['giant-gorax'],
                        base: 'shield-generator-complex'
                    },
                    player2: {
                        hand: ['protector'],
                        groundArena: ['atst'],
                        resources: ['yoda#old-master', 'rey#skywalker']
                    },
                    player3: {
                        hand: ['awing', 'vanquish'],
                        groundArena: ['wampa'],
                        resources: ['battlefield-marine', 'cartel-spacer']
                    }
                });
            });

            it('lets each opponent choose an effect in turn, and resolves what they chose together', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.giantGorax);
                context.player1.clickCard(context.p2Base);

                // player2 chooses first: the damage, dealt to one of their own cards
                expect(context.player2).toHavePrompt('Choose an effect for Giant Gorax');
                expect(context.player2).toHaveExactPromptButtons([damagePrompt, discardPrompt]);
                expect(context.player3).not.toHaveExactPromptButtons([damagePrompt, discardPrompt]);
                context.player2.clickPrompt(damagePrompt);

                expect(context.player1).toHavePrompt('Deal 3 damage to a unit or base player2 controls');
                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.p2Base]);
                context.player1.clickCard(context.atst);

                // then player3 makes their own choice; nothing has happened yet
                expect(context.atst.damage).toBe(0);
                expect(context.player3).toHavePrompt('Choose an effect for Giant Gorax');
                expect(context.player3).toHaveExactPromptButtons([damagePrompt, discardPrompt]);
                context.player3.clickPrompt(discardPrompt);

                expect(context.player3).toBeAbleToSelectExactly([context.awing, context.vanquish]);
                context.player3.clickCard(context.vanquish);
                expect(context.player3).toHavePrompt('Defeat a resource you control');
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.cartelSpacer]);
                context.player3.clickCard(context.cartelSpacer);

                expect(context.atst.damage).toBe(3);
                expect(context.p2Base.damage).toBe(7);
                expect(context.vanquish).toBeInZone('discard', context.player3);
                expect(context.cartelSpacer).toBeInZone('discard', context.player3);
                expect(context.player3.resources.length).toBe(1);
                expect(context.protector).toBeInZone('hand', context.player2);
                expect(context.player2.resources.length).toBe(2);
                expect(context.wampa.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('deals each opponent\'s damage only to a card that opponent controls', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.giantGorax);
                context.player1.clickCard(context.p2Base);

                context.player2.clickPrompt(discardPrompt);
                context.player2.clickCard(context.protector);
                context.player2.clickCard(context.yoda);

                context.player3.clickPrompt(damagePrompt);
                expect(context.player1).toHavePrompt('Deal 3 damage to a unit or base player3 controls');
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.p3Base]);
                context.player1.clickCard(context.p3Base);

                expect(context.p3Base.damage).toBe(3);
                expect(context.protector).toBeInZone('discard', context.player2);
                expect(context.yoda).toBeInZone('discard', context.player2);
                expect(context.player2.resources.length).toBe(1);
                expect(context.awing).toBeInZone('hand', context.player3);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});