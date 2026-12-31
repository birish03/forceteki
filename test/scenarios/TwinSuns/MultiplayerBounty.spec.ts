// Bounty with more than two players: only the opponent who defeated or captured the unit collects it (CR 7.5.13g). When
// its controller defeated it, the controller chooses which opponent collects it (7.5.13f).
describe('Twin Suns Bounty', function () {
    integration(function (contextRef) {
        describe('in a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['guavian-antagonizer'],
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                    },
                    player3: {
                        hand: ['vanquish'],
                    },
                    player4: {},
                });
            });

            it('is collected by the opponent whose unit defeated it', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);

                // player1 attacks player2's Wampa and the Guavian Antagonizer is defeated by Wampa's damage
                context.player1.clickCard(context.guavianAntagonizer);
                context.player1.clickCard(context.wampa);

                expect(context.player2).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                expect(context.player3).not.toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                expect(context.player4).not.toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player2.clickPrompt('Trigger');

                expect(context.allPlayers.map((player) => player.handSize))
                    .toEqual([handSizes[0], handSizes[1] + 1, handSizes[2], handSizes[3]]);
                expect(context.player2).toBeActivePlayer();
            });

            it('is collected by the opponent whose event defeated it', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Initiative');
                context.player2.clickPrompt('Claim Plan');
                context.player2.clickCard(context.player2.player.hand[0]);

                const handSizes = context.allPlayers.map((player) => player.handSize);

                context.player3.clickCard(context.vanquish);
                context.player3.clickCard(context.guavianAntagonizer);

                expect(context.player3).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                expect(context.player2).not.toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player3.clickPrompt('Trigger');

                // player3 played Vanquish (-1) and drew a card (+1)
                expect(context.player3.handSize).toBe(handSizes[2]);
                expect(context.player2.handSize).toBe(handSizes[1]);
                expect(context.guavianAntagonizer).toBeInZone('discard', context.player1);
            });
        });

        describe('when its controller defeats it', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['vanquish'],
                        groundArena: ['guavian-antagonizer'],
                        hasInitiative: true,
                    },
                    player2: {},
                    player3: {},
                    player4: {},
                });
            });

            it('is collected by the opponent its controller chooses', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);

                context.player1.clickCard(context.vanquish);
                context.player1.clickCard(context.guavianAntagonizer);

                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3', 'player4']);
                context.player1.clickPrompt('player3');

                expect(context.player3).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                expect(context.player2).not.toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                expect(context.player4).not.toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player3.clickPrompt('Trigger');

                // player1 played Vanquish; only player3 drew
                expect(context.allPlayers.map((player) => player.handSize))
                    .toEqual([handSizes[0] - 1, handSizes[1], handSizes[2] + 1, handSizes[3]]);
                expect(context.player2).toBeActivePlayer();
            });

            it('can be declined by the chosen opponent', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);

                context.player1.clickCard(context.vanquish);
                context.player1.clickCard(context.guavianAntagonizer);
                context.player1.clickPrompt('player4');

                expect(context.player4).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player4.clickPrompt('Pass');

                expect(context.allPlayers.map((player) => player.handSize))
                    .toEqual([handSizes[0] - 1, handSizes[1], handSizes[2], handSizes[3]]);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('in a three-player game, when its controller defeats it', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['vanquish'],
                        groundArena: ['guavian-antagonizer'],
                        hasInitiative: true,
                    },
                    player2: {},
                    player3: {},
                });
            });

            it('is collected by the opponent its controller chooses', function () {
                const { context } = contextRef;

                const handSizes = context.allPlayers.map((player) => player.handSize);

                context.player1.clickCard(context.vanquish);
                context.player1.clickCard(context.guavianAntagonizer);

                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player2');
                context.player2.clickPrompt('Trigger');

                expect(context.allPlayers.map((player) => player.handSize))
                    .toEqual([handSizes[0] - 1, handSizes[1] + 1, handSizes[2]]);
            });
        });

        describe('when units defeat it', function () {
            it('is collected by the controller of the unit that dealt the damage, not by the player of the event (Caught in the Crossfire)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['caught-in-the-crossfire'], hasInitiative: true },
                    player2: { groundArena: ['atst'] },
                    player3: { groundArena: ['guavian-antagonizer'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.caughtInTheCrossfire);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.guavianAntagonizer);
                context.player1.clickPrompt('Done');

                expect(context.guavianAntagonizer).toBeInZone('discard', context.player3);
                expect(context.player2).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player2.clickPrompt('Trigger');
                expect(context.player2).toBeActivePlayer();
            });

            it('is collected by the controller of the unit whose ability another player used (C-3PO, Die Jedi Dogs)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hasInitiative: true },
                    player2: { groundArena: [{ card: 'c3po#die-jedi-dogs', upgrades: ['grievouss-wheel-bike'] }] },
                    player3: { groundArena: ['guavian-antagonizer'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.c3po);
                context.player1.clickCard(context.guavianAntagonizer);

                expect(context.guavianAntagonizer).toBeInZone('discard', context.player3);
                expect(context.player2).toHavePassAbilityPrompt('Collect Bounty: Draw a card');
                context.player2.clickPrompt('Trigger');
                expect(context.player2).toBeActivePlayer();
            });

            it('is collected by one of two opponents whose units defeated the attacker together, whom its controller chooses (Darth Maul, Revenge At Last)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: [{ card: 'darth-maul#revenge-at-last', upgrades: ['death-mark'] }], hasInitiative: true },
                    player2: { groundArena: ['atst'] },
                    player3: { groundArena: ['wampa'] },
                    player4: { groundArena: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.wampa);
                context.player1.clickPrompt('Done');

                expect(context.darthMaul).toBeInZone('discard', context.player1);
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');
                expect(context.player3).toHavePassAbilityPrompt('Collect Bounty: Draw 2 cards');
                context.player3.clickPrompt('Trigger');
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
