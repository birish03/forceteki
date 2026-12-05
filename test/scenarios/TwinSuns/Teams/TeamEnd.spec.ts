// 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): how a game of player1 and player3 against player2 and player4 ends (T9, T10),
// and what each player sees of the others' hands (T11). Every base is Kestro City, with 30 HP.
describe('2v2 Twin Suns end of the game', function () {
    integration(function (contextRef) {
        it('ends the game at the end of the phase, the team with the most base HP left winning, an eliminated player\'s team too (T9, T10)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    base: { card: 'kestro-city', damage: 25 },
                    hasInitiative: true,
                },
                player2: {
                    // Wampa attacks for 4
                    base: { card: 'kestro-city', damage: 26 },
                },
                player3: {
                    base: { card: 'kestro-city', damage: 25 },
                },
                player4: {
                    base: { card: 'kestro-city', damage: 0 },
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);

            expect(context.player2Object.isEliminated).toBeTrue();
            expect(context.p1Base.damage).toBe(20);
            expect(context.getChatLogs(5).join('\n')).toContain('The game will end at the end of this phase');

            // the teammate plays on alone, and the eliminated player is skipped
            expect(context.player3).toBeActivePlayer();
            expect(context.game.isEnded).toBeFalse();
            context.player3.clickPrompt('Claim Blast');
            context.player4.clickPrompt('Claim Initiative');
            context.player1.clickPrompt('Claim Plan');
            context.player1.clickCard(context.player1.player.hand[0]);

            // player1 10 + player3 5 = 15 HP left, against player2 0 (eliminated) + player4 29 (1 from the Blast)
            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player2', 'player4']);
            expect(context.getChatLogs(3).join('\n')).toContain('player2 and player4 win the game as a team');

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('lets tied teams share the victory (T10, CR 12.7.3)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    base: { card: 'kestro-city', damage: 25 },
                    hasInitiative: true,
                },
                player2: {
                    base: { card: 'kestro-city', damage: 26 },
                },
                player3: {
                    base: { card: 'kestro-city', damage: 20 },
                },
                player4: {
                    base: { card: 'kestro-city', damage: 12 },
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);

            context.player3.clickPrompt('Claim Initiative');
            context.player4.clickPrompt('Claim Blast');
            context.player1.clickPrompt('Claim Plan');
            context.player1.clickCard(context.player1.player.hand[0]);

            // player1 9 (5 healed, then 1 from the Blast) + player3 9 = 18 HP left, against player2 0 + player4 18
            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player1', 'player3', 'player2', 'player4']);
            expect(context.getChatLogs(3).join('\n')).toContain('share the victory');

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('ends the game at once when a whole team has been eliminated (T10)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    hasInitiative: true,
                },
                player2: {
                    base: { card: 'kestro-city', damage: 26 },
                },
                player3: {
                    // AT-ST attacks for 6
                    groundArena: ['atst'],
                },
                player4: {
                    base: { card: 'kestro-city', damage: 24 },
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.game.isEnded).toBeFalse();

            context.player3.clickCard(context.atst);
            context.player3.clickCard(context.p4Base);

            expect(context.player4Object.isEliminated).toBeTrue();
            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player1', 'player3']);

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('makes a loss from a card effect the whole team\'s (T10, upstream ruling R50, Final Showdown)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['final-showdown'],
                    hasInitiative: true,
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.finalShowdown);
            context.moveToRegroupPhase();

            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player2', 'player4']);

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        describe('Confidence in Victory, which wins for the only player with units in an arena (T10, upstream ruling R50)', function () {
            it('makes the win the whole team\'s', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        hand: ['confidence-in-victory'],
                        groundArena: ['wampa'],
                        hasInitiative: true,
                    },
                    player3: {
                        spaceArena: ['alliance-xwing'],
                    },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.confidenceInVictory);
                context.player1.clickPrompt('Ground');
                context.moveToRegroupPhase();

                expect(context.game.isEnded).toBeTrue();
                expect(context.game.winnerNames).toEqual(['player1', 'player3']);

                context.ignoreUnresolvedActionPhasePrompts = true;
            });

            it('counts the teammate\'s units as another player\'s', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        hand: ['confidence-in-victory'],
                        groundArena: ['wampa'],
                        hasInitiative: true,
                    },
                    player3: {
                        groundArena: ['atst'],
                    },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.confidenceInVictory);
                context.player1.clickPrompt('Ground');
                context.moveToRegroupPhase();

                expect(context.game.isEnded).toBeFalse();
            });
        });

        it('shows each player their teammate\'s hand, but never an enemy\'s (T11)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['wampa'],
                    hasInitiative: true,
                },
                player2: {
                    hand: ['atst'],
                },
                player3: {
                    hand: ['battlefield-marine'],
                },
            });
            const { context } = contextRef;

            const handAsSeenBy = (viewer: string, handOwner: string) =>
                context.game.getState(viewer).players[handOwner].cardPiles.hand;
            const [p1, p2, p3] = [context.player1Object.id, context.player2Object.id, context.player3Object.id];

            expect(handAsSeenBy(p1, p3).map((card) => card.name)).toEqual(['Battlefield Marine']);
            expect(handAsSeenBy(p3, p1).map((card) => card.name)).toEqual(['Wampa']);

            // the enemies see neither hand, and neither teammate sees theirs
            expect(handAsSeenBy(p2, p1).map((card) => card.name)).toEqual([undefined]);
            expect(handAsSeenBy(p2, p3).map((card) => card.name)).toEqual([undefined]);
            expect(handAsSeenBy(p1, p2).map((card) => card.name)).toEqual([undefined]);
            expect(handAsSeenBy('spectator', p1).map((card) => card.name)).toEqual([undefined]);
        });
    });
});
