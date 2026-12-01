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
    });
});
