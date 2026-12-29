/**
 * What an ability's later steps know about a card whose defeat was replaced: L3-37 (Get Out Of My Seat) attaches to a Vehicle instead, Luke
 * Skywalker (You Still With Me?) moves from the unit he pilots to the ground arena instead.
 *
 * "If you do" still resolves (CR 8.9), and "that unit" is the one it was at that moment. But the card wasn't defeated (CR 7.7.5.D, official
 * clarification 2025-04-30), so it doesn't count as defeated this way.
 */
describe('Abilities that look back at a defeat that was replaced', function () {
    integration(function (contextRef) {
        describe('Luke Skywalker, You Still With Me?, moves to the ground arena instead of being defeated as an upgrade,', function () {
            const cartelSpacerWithLuke = { card: 'cartel-spacer', upgrades: ['luke-skywalker#you-still-with-me'] };

            it('and Finn still gives a Shield token to the unit he was on', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'finn#this-is-a-rescue', spaceArena: [cartelSpacerWithLuke] },
                    player2: {}
                });

                const { context } = contextRef;

                context.player1.clickCard(context.finn);
                context.player1.clickPrompt('Defeat a friendly upgrade on a unit. If you do, give a Shield token to that unit');
                context.player1.clickCard(context.lukeSkywalker);
                context.player1.clickPrompt('Trigger');

                expect(context.lukeSkywalker).toBeInZone('groundArena');
                expect(context.cartelSpacer).toHaveExactUpgradeNames(['shield']);
                expect(context.player2).toBeActivePlayer();
            });

            it('and Finn does so on attack, when he is deployed', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: { card: 'finn#this-is-a-rescue', deployed: true }, spaceArena: [cartelSpacerWithLuke] },
                    player2: {}
                });

                const { context } = contextRef;

                context.player1.clickCard(context.finn);
                context.player1.clickCard(context.p2Base);
                context.player1.clickCard(context.lukeSkywalker);
                context.player1.clickPrompt('Trigger');

                expect(context.lukeSkywalker).toBeInZone('groundArena');
                expect(context.cartelSpacer).toHaveExactUpgradeNames(['shield']);
                expect(context.player2).toBeActivePlayer();
            });

            it('and Reforge still plays an upgrade on the unit he was on', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['reforge'], spaceArena: [cartelSpacerWithLuke], deck: ['academy-training', 'wampa'] },
                    player2: {}
                });

                const { context } = contextRef;

                context.player1.clickCard(context.reforge);
                context.player1.clickCard(context.lukeSkywalker);
                context.player1.clickPrompt('Trigger');
                context.player1.clickCardInDisplayCardPrompt(context.academyTraining);
                context.player1.clickCard(context.cartelSpacer);

                expect(context.lukeSkywalker).toBeInZone('groundArena');
                expect(context.cartelSpacer).toHaveExactUpgradeNames(['academy-training']);
            });

            it('and System Shock still deals 1 damage to the unit he was on', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['system-shock'] },
                    player2: { spaceArena: [cartelSpacerWithLuke] }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.systemShock);
                context.player1.clickCard(context.lukeSkywalker);
                context.player2.clickPrompt('Trigger');

                expect(context.lukeSkywalker).toBeInZone('groundArena');
                expect(context.cartelSpacer.damage).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('L3-37, Get Out Of My Seat, attaches to a Vehicle instead of being defeated,', function () {
            const attachL337ToAtst = (player) => {
                const { context } = contextRef;

                player.clickPrompt('Trigger');
                player.clickCard(context.atst);

                expect(context.atst).toHaveExactUpgradeNames(['l337#get-out-of-my-seat']);
            };

            it('and Lethal Crackdown still deals damage equal to her power', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['lethal-crackdown'] },
                    player2: { groundArena: [{ card: 'l337#get-out-of-my-seat', upgrades: ['experience'] }, 'atst'] }
                });

                const { context } = contextRef;
                const power = context.l337.getPower();

                context.player1.clickCard(context.lethalCrackdown);
                context.player1.clickCard(context.l337);
                attachL337ToAtst(context.player2);

                expect(power).toBe(context.l337.getPrintedPower() + 1);
                expect(context.p1Base.damage).toBe(power);
                expect(context.player2).toBeActivePlayer();
            });

            it('and Qui-Gon Jinn isn\'t defeated, since she isn\'t a leader unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['quigon-jinn#well-handle-this'] },
                    player2: { groundArena: ['l337#get-out-of-my-seat', 'atst'], hasInitiative: true }
                });

                const { context } = contextRef;

                context.player2.clickCard(context.l337);
                context.player2.clickCard(context.p1Base);

                context.player1.clickCard(context.quigonJinn);
                context.player1.clickCard(context.l337);
                attachL337ToAtst(context.player2);

                expect(context.quigonJinn).toBeInZone('groundArena');
                expect(context.player2).toBeActivePlayer();
            });

            it('and Shoot Down, which asks if the unit was defeated this way, does nothing more', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    // Imposing Scout Walker is the ground arena's version of Shoot Down
                    player1: { hand: ['imposing-scout-walker'], resources: 20 },
                    player2: { groundArena: [{ card: 'l337#get-out-of-my-seat', damage: 1 }, 'atst'] }
                });

                const { context } = contextRef;

                context.player1.clickCard(context.imposingScoutWalker);
                context.player1.clickCard(context.l337);
                attachL337ToAtst(context.player2);

                expect(context.imposingScoutWalker).toHaveExactUpgradeNames([]);
                expect(context.player2).toBeActivePlayer();
            });

            it('and Supreme Leader Snoke doesn\'t draw a card for her', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['supreme-leader-snoke#darkness-rising'],
                        groundArena: ['l337#get-out-of-my-seat', 'atst', 'battlefield-marine'],
                        deck: ['wampa', 'wampa'],
                        resources: 20
                    },
                    player2: {}
                });

                const { context } = contextRef;

                context.player1.clickCard(context.supremeLeaderSnoke);
                attachL337ToAtst(context.player1);

                // one card, for Battlefield Marine
                expect(context.battlefieldMarine).toBeInZone('discard');
                expect(context.player1.handSize).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });

            it('and Choke on Aspirations, which heals if the unit survives, heals', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['choke-on-aspirations'], groundArena: ['l337#get-out-of-my-seat', 'atst'], base: { card: 'echo-base', damage: 10 } },
                    player2: {}
                });

                const { context } = contextRef;
                const remainingHp = context.l337.remainingHp;

                context.player1.clickCard(context.chokeOnAspirations);
                context.player1.setDistributeDamagePromptState(new Map([[context.l337, remainingHp]]));
                attachL337ToAtst(context.player1);

                expect(context.p1Base.damage).toBe(10 - remainingHp);
                expect(context.player2).toBeActivePlayer();
            });
        });

        it('Single Reactor Ignition deals no damage for L3-37, who attached to a Vehicle that wasn\'t defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['single-reactor-ignition'], resources: 20 },
                // enemy card abilities can't defeat Lurking TIE Phantom, so it is still there for her
                player2: { groundArena: ['l337#get-out-of-my-seat', 'wampa'], spaceArena: ['lurking-tie-phantom'] }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.singleReactorIgnition);
            context.player2.clickPrompt('This unit can\'t be captured, damaged, or defeated by enemy card abilities');
            context.player2.clickPrompt('Trigger');
            context.player2.clickCard(context.lurkingTiePhantom);

            // 1 damage, for Wampa
            expect(context.lurkingTiePhantom).toHaveExactUpgradeNames(['l337#get-out-of-my-seat']);
            expect(context.wampa).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('Lethal Crackdown deals damage equal to the power of a unit that can\'t be defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['lethal-crackdown'] },
                player2: { spaceArena: ['lurking-tie-phantom'] }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.lethalCrackdown);
            context.player1.clickCard(context.lurkingTiePhantom);

            expect(context.lurkingTiePhantom).toBeInZone('spaceArena');
            expect(context.p1Base.damage).toBe(2);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
