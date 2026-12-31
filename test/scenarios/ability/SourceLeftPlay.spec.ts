// A triggered ability still resolves if its card has left play (SWU 7.6.3): "this unit" is then the unit as it last was (SWU 8.11),
// and an upgrade that is gone has no "attached unit" (official ruling, 2025-09-29).
describe('A card that leaves play before its triggered ability resolves', function () {
    integration(function (contextRef) {
        describe('an upgrade whose unit is defeated before its When Played ability resolves', function () {
            const upgrades = [
                'durasteel-plating',
                'frozen-in-carbonite',
                'holdout-blaster',
                'jetpack',
                'moral-authority',
                'twice-the-pride',
                'unfettered-ambition',
                'craving-power',
            ];

            for (const upgrade of upgrades) {
                it(`has no attached unit left to use (${upgrade})`, async function () {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        player1: {
                            leader: 'jyn-erso#resisting-oppression',
                            resources: 20,
                            hand: [upgrade],
                            // one remaining HP: Krayt Dragon deals damage equal to the upgrade's cost
                            groundArena: [{ card: 'chopper#metal-menace', damage: 2 }]
                        },
                        player2: {
                            groundArena: ['krayt-dragon', 'battlefield-marine']
                        }
                    });

                    const { context } = contextRef;
                    const upgradeCard = context.player1.findCardByName(upgrade);

                    context.player1.clickCard(upgradeCard);
                    context.player1.clickCard(context.chopper);

                    expect(context.player1).toHaveExactPromptButtons(['You', 'Opponent']);
                    context.player1.clickPrompt('Opponent');
                    context.player2.clickCard(context.chopper);

                    expect(context.chopper).toBeInZone('discard', context.player1);
                    expect(upgradeCard).toBeInZone('discard', context.player1);
                    expect(context.battlefieldMarine.damage).toBe(0);
                    expect(context.battlefieldMarine).toBeInZone('groundArena', context.player2);
                    expect(context.kraytDragon).toBeInZone('groundArena', context.player2);
                    expect(context.player2).toBeActivePlayer();
                });
            }
        });

        describe('an attacker defeated before its On Attack ability resolves', function () {
            it('uses the damage that was on it (Gentle Giant)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: [{ card: 'gentle-giant', damage: 7 }, { card: 'coastal-catamarans', damage: 7 }]
                    },
                    player2: {
                        groundArena: [{ card: 'battlefield-marine', upgrades: ['ddc-defender'] }]
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.gentleGiant);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickPrompt('Opponent');
                context.player2.clickCard(context.gentleGiant);
                expect(context.gentleGiant).toBeInZone('discard', context.player1);

                context.player1.clickCard(context.coastalCatamarans);
                expect(context.coastalCatamarans.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('still knows the defending player (Chopper)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: [{ card: 'chopper#metal-menace', damage: 2 }]
                    },
                    player2: {
                        groundArena: [{ card: 'battlefield-marine', upgrades: ['ddc-defender'] }],
                        deck: ['wampa', 'atst']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.chopper);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickPrompt('Opponent');
                context.player2.clickCard(context.chopper);

                expect(context.chopper).toBeInZone('discard', context.player1);
                expect(context.wampa).toBeInZone('discard', context.player2);
                expect(context.battlefieldMarine.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('still knows the arena it was in (Twin Laser Turret)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: [{ card: 'coastal-catamarans', damage: 9, upgrades: ['twin-laser-turret'] }],
                        spaceArena: ['alliance-xwing']
                    },
                    player2: {
                        groundArena: [{ card: 'battlefield-marine', upgrades: ['ddc-defender'] }, 'wampa'],
                        spaceArena: ['cartel-spacer']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.coastalCatamarans);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickPrompt('Opponent');
                context.player2.clickCard(context.coastalCatamarans);
                expect(context.coastalCatamarans).toBeInZone('discard', context.player1);

                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.wampa]);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.wampa);
                context.player1.clickDone();

                expect(context.battlefieldMarine.damage).toBe(1);
                expect(context.wampa.damage).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('a unit returned to its owner\'s hand before its ability resolves', function () {
            it('uses the power it had in play (Pong Krell)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        // Grit: 4 power
                        groundArena: [{ card: 'pong-krell#its-treason-then', damage: 2 }, 'anakin-skywalker#prescient-podracer']
                    },
                    player2: {
                        groundArena: [{ card: 'coastal-catamarans', damage: 5 }, 'wampa']
                    }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.pongKrell);
                context.player1.clickCard(context.p2Base);

                context.player1.clickPrompt('Return Pong Krell to your hand to heal 2 damage from your base');
                expect(context.pongKrell).toBeInZone('hand', context.player1);

                // 3 remaining HP is less than the 4 power he had
                expect(context.player1).toBeAbleToSelectExactly([context.coastalCatamarans]);
                context.player1.clickCard(context.coastalCatamarans);
                expect(context.coastalCatamarans).toBeInZone('discard', context.player2);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
