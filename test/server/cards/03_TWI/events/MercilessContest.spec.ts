describe('Merciless Contest', function() {
    integration(function(contextRef) {
        describe('Merciless Contest\'s event ability', function() {
            it('should defeat a non-leader unit picked by each player', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['merciless-contest'],
                        groundArena: ['atst'],
                    },
                    player2: {
                        groundArena: ['wampa'],
                        spaceArena: ['avenger#hunting-star-destroyer'],
                        leader: { card: 'boba-fett#daimyo', deployed: true }
                    }
                });
                const { context } = contextRef;

                const reset = () => {
                    context.player1.moveCard(context.mercilessContest, 'hand');

                    context.player2.passAction();
                };

                // Scenario 1: Both players have a non-leader unit in play
                context.player1.clickCard(context.mercilessContest);

                expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.avenger]);
                context.player2.clickCard(context.wampa);

                expect(context.player1).toBeAbleToSelectExactly([context.atst]);
                context.player1.clickCard(context.atst);

                expect(context.player2).toBeActivePlayer();
                expect(context.atst).toBeInZone('discard');
                expect(context.wampa).toBeInZone('discard');

                reset();

                // Scenario 2: Only one player has a non-leader unit in play
                context.player1.clickCard(context.mercilessContest);

                expect(context.player2).toBeAbleToSelectExactly([context.avenger]);
                context.player2.clickCard(context.avenger);

                expect(context.player2).toBeActivePlayer();
                expect(context.avenger).toBeInZone('discard');

                reset();

                // Scenario 3: No non-leader units in play
                context.player1.clickCard(context.mercilessContest);

                expect(context.player1).toHavePrompt('Playing Merciless Contest will have no effect. Are you sure you want to play it?');
                expect(context.player1).toHaveExactPromptButtons(['Play anyway', 'Cancel']);
                context.player1.clickPrompt('Play anyway');
                expect(context.mercilessContest).toBeInZone('discard', context.player1);

                expect(context.player2).toBeActivePlayer();

                reset();
            });
        });

        describe('Merciless Contest\'s event ability in a Twin Suns game', function() {
            it('has each player choose a non-leader unit they control, round the table ending with its player, and defeats them together', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['merciless-contest'],
                        groundArena: ['atst', 'pyke-sentinel'],
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                        spaceArena: ['cartel-spacer'],
                        leader: { card: 'boba-fett#daimyo', deployed: true }
                    },
                    player3: {
                        groundArena: ['battlefield-marine', 'consular-security-force'],
                    },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.mercilessContest);

                // no opponent is chosen: each player chooses, starting with the player after Merciless Contest's player
                expect(context.player1).not.toHavePrompt('Choose an opponent');
                expect(context.player2).toHavePrompt('Choose a non-leader unit you control to defeat');
                expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.cartelSpacer]);
                expect(context.player2).not.toHavePassAbilityButton();
                context.player2.clickCard(context.cartelSpacer);

                expect(context.player3).toHavePrompt('Choose a non-leader unit you control to defeat');
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.consularSecurityForce]);
                context.player3.clickCard(context.battlefieldMarine);

                // nothing is defeated until every player has chosen
                expect(context.cartelSpacer).toBeInZone('spaceArena');
                expect(context.battlefieldMarine).toBeInZone('groundArena');

                expect(context.player1).toHavePrompt('Choose a non-leader unit you control to defeat');
                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.pykeSentinel]);
                context.player1.clickCard(context.pykeSentinel);

                expect(context.cartelSpacer).toBeInZone('discard', context.player2);
                expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
                expect(context.pykeSentinel).toBeInZone('discard', context.player1);
                expect(context.wampa).toBeInZone('groundArena');
                expect(context.consularSecurityForce).toBeInZone('groundArena');
                expect(context.atst).toBeInZone('groundArena');
                expect(context.bobaFett).toBeInZone('groundArena');
                expect(context.player2).toBeActivePlayer();
            });

            it('skips a player who controls no non-leader unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['merciless-contest'],
                        groundArena: ['atst'],
                        hasInitiative: true,
                    },
                    player2: {
                        leader: { card: 'boba-fett#daimyo', deployed: true }
                    },
                    player3: {
                        groundArena: ['battlefield-marine'],
                    },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.mercilessContest);

                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine]);
                context.player3.clickCard(context.battlefieldMarine);
                expect(context.player1).toBeAbleToSelectExactly([context.atst]);
                context.player1.clickCard(context.atst);

                expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
                expect(context.atst).toBeInZone('discard', context.player1);
                expect(context.bobaFett).toBeInZone('groundArena');
                expect(context.player2).toBeActivePlayer();
            });

            it('has a teammate choose one of their own units too in 2v2', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        hand: ['merciless-contest'],
                        groundArena: ['atst'],
                        hasInitiative: true,
                    },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: ['battlefield-marine'] },
                    player4: { spaceArena: ['cartel-spacer'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.mercilessContest);

                expect(context.player2).toBeAbleToSelectExactly([context.wampa]);
                context.player2.clickCard(context.wampa);
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine]);
                context.player3.clickCard(context.battlefieldMarine);
                expect(context.player4).toBeAbleToSelectExactly([context.cartelSpacer]);
                context.player4.clickCard(context.cartelSpacer);
                expect(context.player1).toBeAbleToSelectExactly([context.atst]);
                context.player1.clickCard(context.atst);

                expect(context.wampa).toBeInZone('discard', context.player2);
                expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
                expect(context.cartelSpacer).toBeInZone('discard', context.player4);
                expect(context.atst).toBeInZone('discard', context.player1);
            });
        });
    });
});
