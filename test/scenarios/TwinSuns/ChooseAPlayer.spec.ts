// "Choose a player" with more than two players: every opponent can be chosen, each named (CR 11.4.2).
describe('Twin Suns choosing a player', function () {
    integration(function (contextRef) {
        describe('Mission Briefing in a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['mission-briefing'],
                        hasInitiative: true,
                    },
                    player2: {},
                    player3: {},
                    player4: {},
                });
            });

            it('offers the player and each opponent by name', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.missionBriefing);
                expect(context.player1).toHaveEnabledPromptButtons(['You', 'Opponent: player2', 'Opponent: player3', 'Opponent: player4']);

                // Mission Briefing is still in hand while its target is chosen
                const handSizes = context.allPlayers.map((player) => player.handSize);
                context.player1.clickPrompt('Opponent: player3');

                expect(context.allPlayers.map((player) => player.handSize))
                    .toEqual([handSizes[0] - 1, handSizes[1], handSizes[2] + 2, handSizes[3]]);
                expect(context.player2).toBeActivePlayer();
            });

            it('still lets the player choose themself', function () {
                const { context } = contextRef;

                const handSize = context.player1.handSize;
                context.player1.clickCard(context.missionBriefing);
                context.player1.clickPrompt('You');

                // Mission Briefing left the hand, then 2 cards were drawn
                expect(context.player1.handSize).toBe(handSize + 1);
            });
        });

        describe('Pillage in a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['pillage'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa', 'battlefield-marine'],
                    },
                    player3: {
                        hand: ['pyke-sentinel', 'cartel-spacer', 'alliance-xwing'],
                    },
                });
            });

            it('makes the chosen opponent discard, choosing their own cards', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.pillage);
                expect(context.player1).toHaveEnabledPromptButtons(['You discard', 'Opponent discards: player2', 'Opponent discards: player3']);
                context.player1.clickPrompt('Opponent discards: player3');

                expect(context.player3).toBeAbleToSelectExactly([context.pykeSentinel, context.cartelSpacer, context.allianceXwing]);
                context.player3.clickCard(context.pykeSentinel);
                context.player3.clickCard(context.allianceXwing);
                context.player3.clickDone();

                expect(context.pykeSentinel).toBeInZone('discard', context.player3);
                expect(context.allianceXwing).toBeInZone('discard', context.player3);
                expect(context.cartelSpacer).toBeInZone('hand', context.player3);
                expect(context.wampa).toBeInZone('hand', context.player2);
                expect(context.player2).toBeActivePlayer();
            });
        });

        // the player is chosen as part of an effect here, rather than as the ability's target
        describe('chosen by part of an ability, in a three-player game', function () {
            const setupAsync = (player1: object) => contextRef.setupTestAsync({
                phase: 'action',
                player1: { hasInitiative: true, resources: 5, ...player1 },
                player2: { spaceArena: ['cartel-spacer'], resources: 4 },
                player3: { spaceArena: ['tieln-fighter'], groundArena: ['wampa'], resources: 4 },
            });

            it('Regulations Bureaucrat exhausts a resource of any player', async function () {
                await setupAsync({ groundArena: ['regulations-bureaucrat'] });
                const { context } = contextRef;

                context.player1.clickCard(context.regulationsBureaucrat);
                context.player1.clickPrompt('Exhaust a resource');
                expect(context.player1).toHaveExactPromptButtons(['You', 'Opponent: player2', 'Opponent: player3']);
                context.player1.clickPrompt('Opponent: player3');

                expect(context.player3.readyResourceCount).toBe(3);
                expect(context.player2.readyResourceCount).toBe(4);
                expect(context.player2).toBeActivePlayer();
            });

            it('Sabine\'s Masterpiece exhausts a resource of any player', async function () {
                await setupAsync({ spaceArena: ['sabines-masterpiece#crazy-colorful'], groundArena: ['greedo#slow-on-the-draw'] });
                const { context } = contextRef;

                context.player1.clickCard(context.sabinesMasterpiece);
                context.player1.clickCard(context.player2.base);
                context.player1.clickPrompt('Exhaust a resource');
                context.player1.clickPrompt('Opponent: player3');

                expect(context.player3.readyResourceCount).toBe(3);
                expect(context.player2.readyResourceCount).toBe(4);
            });

            it('R2-D2 readies a resource of any player', async function () {
                await setupAsync({ groundArena: ['r2d2#the-first-protagonist'] });
                const { context } = contextRef;
                context.player3.setExactReadyResources(1);

                context.player1.clickCard(context.r2d2);
                context.player1.clickCard(context.player2.base);
                context.player1.clickPrompt('Ready a resource');
                context.player1.clickPrompt('Opponent: player3');

                expect(context.player3.readyResourceCount).toBe(2);
            });

            it('Allegiant General Pryde deals 2 indirect damage to any player', async function () {
                await setupAsync({ groundArena: ['allegiant-general-pryde#ruthless-and-loyal'] });
                const { context } = contextRef;

                context.player1.clickCard(context.allegiantGeneralPryde);
                context.player1.clickCard(context.player2.base);
                context.player1.clickPrompt('Deal indirect damage to opponent: player3');
                context.player3.setDistributeIndirectDamagePromptState(new Map([[context.wampa, 2]]));

                expect(context.wampa.damage).toBe(2);
            });

            it('Boba Fett, Collecting the Bounty readies up to 2 resources of any player', async function () {
                await setupAsync({
                    leader: { card: 'boba-fett#collecting-the-bounty', deployed: true },
                    groundArena: ['atst'],
                });
                const { context } = contextRef;
                context.player3.setExactReadyResources(1);

                // an enemy unit leaves play, then Boba Fett completes an attack
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.wampa);
                context.player2.clickCard(context.cartelSpacer);
                context.player2.clickCard(context.player1.base);
                context.player3.clickCard(context.tielnFighter);
                context.player3.clickCard(context.player1.base);
                context.player1.clickCard(context.bobaFett);
                context.player1.clickCard(context.player2.base);
                expect(context.player1).toHavePrompt('Choose a player to ready resources');
                context.player1.clickPrompt('Opponent: player3');
                context.player1.chooseListOption('2');

                expect(context.player3.readyResourceCount).toBe(3);
            });
        });
    });
});
