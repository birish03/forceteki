// 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): how a game of player1 and player3 against player2 and player4 ends (T9, T10),
// and what each player sees of the others' hands (T11). Every base is Kestro City, with 30 HP: a defeated base keeps its
// player in the game, and a team loses once both its bases are defeated.
describe('2v2 Twin Suns end of the game', function () {
    integration(function (contextRef) {
        it('lets a player whose base is defeated play on: the base stays defeated, its defeater heals 5, and the game goes on (T9)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    base: { card: 'kestro-city', damage: 25 },
                    hasInitiative: true,
                },
                player2: {
                    hand: ['smugglers-aid'],
                    groundArena: ['battlefield-marine'],
                    // Wampa attacks for 4
                    base: { card: 'kestro-city', damage: 26 },
                },
                player3: {
                    groundArena: ['atst'],
                },
                player4: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);

            expect(context.player2Object.baseDefeated).toBeTrue();
            expect(context.player2Object.isEliminated).toBeFalse();
            expect(context.p1Base.damage).toBe(20);
            expect(context.getChatLogs(3).join('\n')).toContain('player2\'s base has been defeated');
            expect(context.getChatLogs(3).join('\n')).not.toContain('The game will end at the end of this phase');
            expect(context.game.getState(context.player1Object.id).players[context.player2Object.id].baseDefeated).toBeTrue();

            // player2 plays on, but can't heal their base
            expect(context.player2).toBeActivePlayer();
            context.player2.clickCard(context.smugglersAid);
            expect(context.player2).toHaveExactPromptButtons(['Play anyway', 'Cancel']);
            context.player2.clickPrompt('Play anyway');
            expect(context.p2Base.damage).toBe(30);

            // nor can it be attacked again
            context.player3.clickCard(context.atst);
            expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.p4Base]);
            context.player3.clickCard(context.p4Base);

            // nor damaged by the Blast counter
            context.player4.clickPrompt('Claim Initiative');
            context.player1.clickPrompt('Claim Blast');
            expect(context.p2Base.damage).toBe(30);
            expect(context.p4Base.damage).toBe(7);

            // player2 attacks with their marine
            context.player2.clickCard(context.battlefieldMarine);
            context.player2.clickCard(context.p1Base);
            expect(context.p1Base.damage).toBe(23);

            // the phase ends, and the game goes on
            context.moveToRegroupPhase();
            expect(context.game.isEnded).toBeFalse();

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('ends the game at once when both of a team\'s bases are defeated; the other team wins, a player whose base was defeated too (T10)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    base: { card: 'kestro-city', damage: 29 },
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['atst'],
                    base: { card: 'kestro-city', damage: 26 },
                },
                player3: {
                    groundArena: ['battlefield-marine'],
                },
                player4: {
                    base: { card: 'kestro-city', damage: 27 },
                },
            });
            const { context } = contextRef;

            // player2's base falls, and player1 heals 5 for it
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.p1Base.damage).toBe(24);

            // player2 defeats player1's base, and has no base to heal
            context.player2.clickCard(context.atst);
            context.player2.clickCard(context.p1Base);
            expect(context.player1Object.baseDefeated).toBeTrue();
            expect(context.p2Base.damage).toBe(30);
            expect(context.game.isEnded).toBeFalse();

            // player4's base falls too, so their team is out
            context.player3.clickCard(context.battlefieldMarine);
            context.player3.clickCard(context.p4Base);

            expect(context.game.isEnded).toBeTrue();
            expect(context.game.winnerNames).toEqual(['player1', 'player3']);
            expect(context.getChatLogs(3).join('\n')).toContain('player1 and player3 win the game as a team');

            context.ignoreUnresolvedActionPhasePrompts = true;
        });

        it('lets a player\'s teammate play on alone after they concede, until their own base is defeated (T10)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    groundArena: ['wampa'],
                    hasInitiative: true,
                },
                player4: {
                    base: { card: 'kestro-city', damage: 26 },
                },
            });
            const { context } = contextRef;

            context.game.concede(context.player2Object.id);
            expect(context.player2Object.isEliminated).toBeTrue();
            expect(context.game.isEnded).toBeFalse();

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p4Base);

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
