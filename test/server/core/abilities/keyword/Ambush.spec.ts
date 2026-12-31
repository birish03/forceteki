describe('Ambush keyword', function() {
    integration(function(contextRef) {
        describe('When a unit with the Ambush keyword', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['syndicate-lackeys'],
                        groundArena: ['wampa']
                    },
                    player2: {
                        groundArena: ['consular-security-force', 'snowspeeder'],
                        spaceArena: ['cartel-spacer'],
                        hand: ['waylay']
                    },

                    // IMPORTANT: this is here for backwards compatibility of older tests, don't use in new code
                    autoSingleTarget: true
                });
            });

            it('enters play, Ambush allows readying and attacking an enemy unit', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.syndicateLackeys);
                expect(context.player1).toHavePassAbilityPrompt('Ambush');
                context.player1.clickPrompt('Trigger');

                expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.snowspeeder]);

                context.player1.clickCard(context.consularSecurityForce);
                expect(context.syndicateLackeys.exhausted).toBe(true);
                expect(context.p2Base.damage).toBe(0);
                expect(context.syndicateLackeys.damage).toBe(3);
                expect(context.consularSecurityForce.damage).toBe(5);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('When a unit with the Ambush keyword', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['syndicate-lackeys'],
                        groundArena: ['wampa']
                    },
                    player2: {
                        groundArena: ['consular-security-force'],
                        spaceArena: ['cartel-spacer']
                    },

                    // IMPORTANT: this is here for backwards compatibility of older tests, don't use in new code
                    autoSingleTarget: true
                });
            });

            it('enters play and there is only one target, Ambush will automatically choose it', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.syndicateLackeys);
                expect(context.player1).toHavePassAbilityPrompt('Ambush');
                context.player1.clickPrompt('Trigger');

                expect(context.syndicateLackeys.exhausted).toBe(true);
                expect(context.p2Base.damage).toBe(0);
                expect(context.syndicateLackeys.damage).toBe(3);
                expect(context.consularSecurityForce.damage).toBe(5);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('When a unit with the Ambush keyword', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['syndicate-lackeys'],
                        groundArena: ['wampa']
                    },
                    player2: {
                        spaceArena: ['cartel-spacer']
                    },

                    // IMPORTANT: this is here for backwards compatibility of older tests, don't use in new code
                    autoSingleTarget: true
                });
            });

            it('enters play and there is no target, the Ambush prompt will not happen', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.syndicateLackeys);
                expect(context.syndicateLackeys.exhausted).toBe(true);
                expect(context.player2).toBeActivePlayer();
            });
        });
        describe('When a unit with the Ambush keyword', function() {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['wampa', 'syndicate-lackeys']
                    },
                    player2: {
                        groundArena: ['consular-security-force', 'snowspeeder'],
                        spaceArena: ['cartel-spacer'],
                        hand: ['waylay']
                    },

                    // IMPORTANT: this is here for backwards compatibility of older tests, don't use in new code
                    autoSingleTarget: true
                });
            });

            it('enters play after being returned to hand should ready and attack an enemy unit once', function () {
                const { context } = contextRef;

                context.player1.passAction();
                context.player2.clickCard(context.waylay);
                context.player2.clickCard(context.syndicateLackeys);

                context.player1.clickCard(context.syndicateLackeys);
                expect(context.player1).toHavePassAbilityPrompt('Ambush');
                context.player1.clickPrompt('Trigger');

                expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.snowspeeder]);

                context.player1.clickCard(context.snowspeeder);
                expect(context.syndicateLackeys.exhausted).toBe(true);
                expect(context.p2Base.damage).toBe(0);
                expect(context.syndicateLackeys.damage).toBe(3);
                expect(context.snowspeeder.damage).toBe(5);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('When a unit with Ambush is captured', function() {
            it('it should not trigger ambush when it returns to play', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['wampa', 'wampa'],
                        hand: ['sanctioners-shuttle']
                    },
                    player2: {
                        groundArena: ['cloudrider'],
                        hand: ['vanquish']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.sanctionersShuttle);
                context.player1.clickCard(context.cloudrider);
                expect(context.cloudrider).toBeCapturedBy(context.sanctionersShuttle);
                context.player2.clickCard(context.vanquish);
                context.player2.clickCard(context.sanctionersShuttle);
                expect(context.cloudrider).toBeInZone('groundArena');
                expect(context.player1).toBeActivePlayer();
            });
        });

        describe('When Ambush triggers nested inside an ongoing attack', function() {
            // Ruling 2026-02-10: an Ambush triggered during an opponent's attack (e.g. tokens created by
            // a defender's When Defeated, entering with Ambush) is nested and resolves within that
            // attack. Because the attack is still ongoing, all "while attacking" abilities — including
            // Raid — remain active on the attacker during the nested ambush.
            it('resolves the nested ambush within the attack, with the attacker\'s "while attacking" abilities (Raid) still active', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        // Raid 2
                        spaceArena: [{ card: 'jedi-starfighter', upgrades: ['clone-cohort'] }]
                    },
                    player2: {
                        // Vehicles get +1/+1 and Ambush
                        groundArena: ['wedge-antilles#star-of-the-rebellion'],
                        spaceArena: [{ card: 'chimaera#reinforcing-the-center', damage: 6 }]
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.jediStarfighter);
                context.player1.clickCard(context.chimaera);
                context.player1.clickCard(context.chimaera);
                expect(context.chimaera).toBeInZone('discard');
                context.player2.clickPrompt('Resolve next');
                context.player2.clickPrompt('Trigger');
                context.player2.clickCard(context.jediStarfighter);

                // the first TIE Fighter (2/2 with Wedge) is dealt 3 damage: Raid 2 is still active
                expect(context.jediStarfighter.damage).toBe(2);
                expect(context.jediStarfighter.getPower()).toBe(3);
                expect(context.player2.findCardsByName('tie-fighter', 'spaceArena').length).toBe(1);

                context.player2.clickPrompt('Trigger');
                context.player2.clickCard(context.jediStarfighter);
                expect(context.jediStarfighter).toBeInZone('discard');
            });

            it('and a defender attacked by the nested ambush is still defending in the attack it is nested in', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['wedge-antilles#star-of-the-rebellion'],
                        spaceArena: ['quasar-tie-carrier']
                    },
                    player2: {
                        // +2/+0 while defending
                        spaceArena: ['concord-dawn-interceptors']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.quasarTieCarrier);
                context.player1.clickCard(context.concordDawnInterceptors);

                // the TIE Fighter (2/2 with Wedge) that the On Attack ability created uses Ambush
                context.player1.clickPrompt('Trigger');
                context.player1.clickCard(context.concordDawnInterceptors);
                expect(context.player1.findCardsByName('tie-fighter', 'spaceArena').length).toBe(0);

                expect(context.concordDawnInterceptors).toBeInZone('discard');
                expect(context.quasarTieCarrier.damage).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });

            it('and the effects "for this attack" of the attack it is nested in are still active afterwards', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['flash-the-vents'],
                        spaceArena: ['jedi-starfighter']
                    },
                    player2: {
                        groundArena: ['wedge-antilles#star-of-the-rebellion'],
                        spaceArena: [{ card: 'chimaera#reinforcing-the-center', damage: 6 }]
                    }
                });

                const { context } = contextRef;

                // +2/+0 and Overwhelm for this attack
                context.player1.clickCard(context.flashTheVents);
                context.player1.clickCard(context.jediStarfighter);
                context.player1.clickCard(context.chimaera);
                context.player1.clickCard(context.chimaera);

                context.player2.clickPrompt('Resolve next');
                context.player2.clickPrompt('Trigger');
                context.player2.clickCard(context.jediStarfighter);
                context.player2.clickPrompt('Pass');

                // the defender is gone, so all of the damage is dealt to the base, and then Flash the Vents defeats the unit
                expect(context.p2Base.damage).toBe(3);
                expect(context.jediStarfighter).toBeInZone('discard');
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
