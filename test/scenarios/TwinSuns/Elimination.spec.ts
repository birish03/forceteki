// Twin Suns elimination and the end of the game (CR 11.3, 12.6.2, 12.7).
describe('Twin Suns elimination', function () {
    integration(function (contextRef) {
        describe('when a player\'s base reaches 0 HP in a four-player game', function () {
            beforeEach(async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: [{ card: 'battlefield-marine', upgrades: [{ card: 'academy-training', ownerAndController: 'player2' }] }],
                        base: { card: 'kestro-city', damage: 8 },
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa', { card: 'death-star-stormtrooper', owner: 'player3' }],
                        spaceArena: ['alliance-xwing'],
                    },
                    player3: {
                        groundArena: ['consular-security-force'],
                        base: { card: 'kestro-city', damage: 10 },
                    },
                    player4: {
                        groundArena: ['frontier-atrt'],
                        base: { card: 'kestro-city', damage: 10 },
                    },
                });

                const { context } = contextRef;

                // player2's base is 5 damage from defeat; player1's marine attacks for 3 + 2 (academy training)
                context.setDamage(context.p2Base, context.p2Base.getHp() - 5);
            });

            it('eliminates that player, removes their cards and returns other players\' cards (CR 11.3.1)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.player2Object.isEliminated).toBeTrue();
                expect(context.getChatLogs(5).join('\n')).toContain('player2 has been eliminated');

                // player2's own cards leave play without being defeated
                expect(context.wampa).toBeInZone('outsideTheGame', context.player2);
                expect(context.allianceXwing).toBeInZone('outsideTheGame', context.player2);
                expect(context.p2Leader).toBeInZone('outsideTheGame', context.player2);

                // player2's upgrade on player1's unit leaves play too, so the marine is back to its printed stats
                expect(context.academyTraining).toBeInZone('outsideTheGame', context.player2);
                expect(context.battlefieldMarine.getPower()).toBe(3);

                // a card player3 owns that player2 controlled goes to player3's discard pile
                expect(context.deathStarStormtrooper).toBeInZone('discard', context.player3);

                // other players' cards are untouched
                expect(context.consularSecurityForce).toBeInZone('groundArena', context.player3);
            });

            it('heals the eliminating player\'s base by 5 (CR 12.6.2)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.p1Base.damage).toBe(3);
                expect(context.getChatLogs(5).join('\n')).toContain('player1 heals 5 damage from their base for eliminating player2');
            });

            it('skips the eliminated player, who is no longer anyone\'s opponent (CR 11.3.2)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.player1Object.opponents).toEqual([context.player3Object, context.player4Object]);

                // player2 is skipped: player3 acts next
                expect(context.player3).toBeActivePlayer();

                // player2's base can no longer be attacked
                context.player3.clickCard(context.consularSecurityForce);
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.frontierAtrt, context.p1Base, context.p4Base]);
                context.player3.clickCard(context.p4Base);

                expect(context.player4).toBeActivePlayer();
            });

            it('ends the game at the end of the phase; the most base HP left wins (CR 12.7.1)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);
                expect(context.getChatLogs(5).join('\n')).toContain('The game will end at the end of this phase');

                // the rest of the action phase still plays out
                expect(context.game.isEnded).toBeFalse();
                context.player3.clickPrompt('Claim Blast');
                context.player4.clickPrompt('Claim Initiative');
                context.player1.clickPrompt('Claim Plan');
                context.player1.clickCard(context.player1.player.hand[0]);

                // all three remaining bases are Kestro City: player1 has 4 damage (8 - 5 healed + 1 Blast), player3 10, player4 11
                expect(context.game.isEnded).toBeTrue();
                expect(context.game.winnerNames).toEqual(['player1']);
                expect(context.player1).toHavePrompt('player1 has won the game!');

                context.ignoreUnresolvedActionPhasePrompts = true;
            });
        });

        describe('when the eliminated player held the initiative', function () {
            beforeEach(async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['battlefield-marine'],
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                    },
                    player3: {
                        groundArena: ['frontier-atrt'],
                    },
                    player4: {},
                });

                const { context } = contextRef;
                context.setDamage(context.p1Base, context.p1Base.getHp() - 4);
            });

            it('returns the initiative counter to the center, where another player can take it (CR 11.3.4)', function () {
                const { context } = contextRef;

                // player1 has the initiative and acts first; then player2 eliminates player1
                context.player1.clickCard(context.battlefieldMarine);
                context.player2.clickCard(context.wampa);
                context.player2.clickCard(context.p1Base);
                expect(context.player1Object.isEliminated).toBeTrue();
                expect(context.game.initiativePlayer).toBeNull();

                // player3 can now claim the initiative
                expect(context.player3).toBeActivePlayer();
                expect(context.player3).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast']);
            });
        });

        describe('when players are tied for the most base HP at the end of the game', function () {
            beforeEach(async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['battlefield-marine'],
                        base: 'kestro-city',
                        hasInitiative: true,
                    },
                    player2: {
                        base: 'kestro-city',
                    },
                    player3: {
                        base: 'kestro-city',
                    },
                });

                const { context } = contextRef;
                context.setDamage(context.p2Base, context.p2Base.getHp() - 3);
                context.setDamage(context.p1Base, 5);
                context.setDamage(context.p3Base, 1);
            });

            it('shares the victory between them (CR 12.7.3)', function () {
                const { context } = contextRef;

                // player1 eliminates player2 and heals 5 (back to 0 damage); player3 has 1 damage
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);
                expect(context.p1Base.damage).toBe(0);

                // player3 takes Blast: player1 is now at 1 damage, the same as player3
                context.player3.clickPrompt('Claim Blast');
                expect(context.p1Base.damage).toBe(1);

                // player1 takes the initiative: everyone still in the game has now passed, so the phase and the game end
                context.player1.clickPrompt('Claim Initiative');

                expect(context.game.isEnded).toBeTrue();
                expect(context.game.winnerNames).toEqual(['player1', 'player3']);
                expect(context.getChatLogs(3).join('\n')).toContain('share the victory');

                context.ignoreUnresolvedActionPhasePrompts = true;
            });
        });
    });
});
