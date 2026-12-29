describe('Desperate Commando', function () {
    integration(function (contextRef) {
        it('Desperate Commando\'s ability should give a unit -1/-1 on defeat', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['desperate-commando', 'battlefield-marine'],
                    spaceArena: ['tie-advanced']
                },
                player2: {
                    hand: ['takedown', 'rivals-fall'],
                    groundArena: ['battle-droid', 'pyke-sentinel', 'admiral-motti#brazen-and-scornful'],
                    spaceArena: ['cartel-spacer'],
                    hasInitiative: true
                }
            });

            const { context } = contextRef;
            // Defeat Desperate Commando
            context.player2.clickCard(context.takedown);
            context.player2.clickCard(context.desperateCommando);
            expect(context.player1).toHavePassAbilityButton();
            expect(context.player1).toBeAbleToSelectExactly([
                context.battlefieldMarine,
                context.battleDroid,
                context.pykeSentinel,
                context.admiralMotti,
                context.cartelSpacer,
                context.tieAdvanced
            ]);

            // Apply "When Defeated Ability"
            context.player1.clickCard(context.pykeSentinel);
            expect(context.pykeSentinel.getPower()).toBe(1);
            expect(context.pykeSentinel.getHp()).toBe(2);

            // Reset for new test
            context.desperateCommando.moveTo('hand');
            context.moveToNextActionPhase();

            // Ensure "For Phase" only
            expect(context.pykeSentinel.getPower()).toBe(2);
            expect(context.pykeSentinel.getHp()).toBe(3);

            // Defeat a unit using the "When Defeated Ability"
            context.player2.passAction();
            context.player1.clickCard(context.desperateCommando);
            context.player2.clickCard(context.rivalsFall);
            context.player2.clickCard(context.desperateCommando);
            context.player1.clickCard(context.battleDroid);
            expect(context.battleDroid).toBeInZone('outsideTheGame');
        });

        // Ruling 2025-05-19: the end of a phase is a single moment in time. If Desperate Commando is
        // buffed by a "for this phase" effect (e.g. Overwhelming Barrage) and that buff expiring at the
        // end of the action phase defeats it, its "When Defeated: give a unit -1/-1 for this phase"
        // resolves when the action phase is already over, so the -1/-1 lasts until the end of the
        // regroup phase instead.
        it('its When-Defeated -1/-1 lasts into the regroup phase when it is defeated by a buff expiring at end of action phase', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['overwhelming-barrage'],
                    resources: 20,
                    groundArena: ['desperate-commando']
                },
                player2: {
                    hand: ['daring-raid'],
                    groundArena: ['wampa', 'coastal-catamarans']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.overwhelmingBarrage);
            context.player1.clickCard(context.desperateCommando);
            context.player1.setDistributeDamagePromptState(new Map([[context.coastalCatamarans, 4]]));
            context.player2.clickCard(context.daringRaid);
            context.player2.clickCard(context.desperateCommando);
            expect(context.desperateCommando).toBeInZone('groundArena');

            context.player1.claimInitiative();
            context.player2.passAction();

            expect(context.desperateCommando).toBeInZone('discard');
            context.player1.clickCard(context.wampa);
            expect(context.wampa.getPower()).toBe(3);
            expect(context.wampa.getHp()).toBe(4);

            // it's gone once the regroup phase is over
            context.player1.clickDone();
            context.player2.clickDone();
            expect(context.wampa.getPower()).toBe(4);
            expect(context.wampa.getHp()).toBe(5);
        });

        it('Desperate Commando\'s ability should be resolved by the new controller when defeated by No Glory, Only Results', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['desperate-commando', 'battlefield-marine']
                },
                player2: {
                    hand: ['no-glory-only-results'],
                    groundArena: ['pyke-sentinel'],
                    hasInitiative: true
                }
            });

            const { context } = contextRef;

            context.player2.clickCard(context.noGloryOnlyResults);
            context.player2.clickCard(context.desperateCommando);

            // player2 controlled Desperate Commando when it was defeated, so player2 resolves the ability
            expect(context.player2).toHavePassAbilityButton();
            expect(context.player2).toBeAbleToSelectExactly([context.battlefieldMarine, context.pykeSentinel]);
            context.player2.clickCard(context.battlefieldMarine);

            expect(context.battlefieldMarine.getPower()).toBe(2);
            expect(context.battlefieldMarine.getHp()).toBe(2);
            expect(context.pykeSentinel.getPower()).toBe(2);
            expect(context.desperateCommando).toBeInZone('discard', context.player1);
            expect(context.player1).toBeActivePlayer();
        });
    });
});
