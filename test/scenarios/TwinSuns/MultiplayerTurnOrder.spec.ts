// Twin Suns with 3-4 players: seating, clockwise turns, the counters and passing (CR 11.2, 12.5, 12.6).
describe('Twin Suns with more than two players', function () {
    integration(function (contextRef) {
        describe('a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['battlefield-marine'],
                        deck: ['alliance-xwing'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa'],
                        deck: ['cartel-spacer'],
                    },
                    player3: {
                        hand: ['pyke-sentinel'],
                        deck: ['tie-advanced'],
                    },
                    player4: {
                        hand: ['consular-security-force'],
                        deck: ['green-squadron-awing'],
                    },
                });
            });

            it('seats four players, each with the other three as opponents', function () {
                const { context } = contextRef;

                expect(context.game.format).toBe('twinSuns');
                expect(context.game.getPlayers()).toEqual([context.player1Object, context.player2Object, context.player3Object, context.player4Object]);

                expect(context.player1Object.opponents).toEqual([context.player2Object, context.player3Object, context.player4Object]);
                expect(context.player3Object.opponents).toEqual([context.player4Object, context.player1Object, context.player2Object]);
                expect(context.player2Object.isOpponentOf(context.player4Object)).toBeTrue();
                expect(context.player2Object.isOpponentOf(context.player2Object)).toBeFalse();

                expect(context.p3Base).toBeInZone('base', context.player3);
                expect(context.p4Leader).toBeInZone('base', context.player4);
            });

            it('fails loudly when code assumes a single opponent', function () {
                const { context } = contextRef;

                expect(() => context.player1Object.opponent).toThrowError(/exactly one opponent/);
                expect(context.player1Object.opponents.length).toBe(3);
            });

            it('passes the turn clockwise from the player with the initiative (CR 11.2.3)', function () {
                const { context } = contextRef;

                expect(context.player1).toBeActivePlayer();
                context.player1.clickCard(context.battlefieldMarine);

                expect(context.player2).toBeActivePlayer();
                context.player2.clickCard(context.wampa);

                expect(context.player3).toBeActivePlayer();
                context.player3.clickCard(context.pykeSentinel);

                expect(context.player4).toBeActivePlayer();
                context.player4.clickCard(context.consularSecurityForce);

                expect(context.player1).toBeActivePlayer();
                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player1);
                expect(context.consularSecurityForce).toBeInZone('groundArena', context.player4);
            });

            it('offers every counter, and no Pass, while counters are available (CR 12.6.1a)', function () {
                const { context } = contextRef;

                expect(context.player1).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast']);
                expect(context.player1).toHaveDisabledPromptButton('Pass');
            });

            it('deals 1 damage to each opponent\'s base when a player claims Blast (CR 12.5.2a)', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Blast');

                expect(context.p1Base.damage).toBe(0);
                expect(context.p2Base.damage).toBe(1);
                expect(context.p3Base.damage).toBe(1);
                expect(context.p4Base.damage).toBe(1);
                expect(context.getChatLogs(5).join('\n')).toContain('player1 claims the Blast counter and passes');
                expect(context.player2).toBeActivePlayer();
            });

            it('skips a player who has claimed a counter for the rest of the round (CR 12.5.3)', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Initiative');
                expect(context.player2).toBeActivePlayer();
                context.player2.clickCard(context.wampa);
                context.player3.clickCard(context.pykeSentinel);
                context.player4.clickCard(context.consularSecurityForce);

                // player1 claimed a counter and has passed for the rest of the phase
                expect(context.player2).toBeActivePlayer();
                expect(context.player1.player.passedActionPhase).toBeTrue();
            });

            it('lets the last player keep acting after all three counters are taken, and ends the phase when they pass (CR 12.6.1c)', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Initiative');

                context.player2.clickPrompt('Claim Plan');
                expect(context.player2).toHavePrompt('Choose a card from your hand to put on the bottom of your deck');
                context.player2.clickCard(context.wampa);

                context.player3.clickPrompt('Claim Blast');
                expect(context.p4Base.damage).toBe(1);
                expect(context.p1Base.damage).toBe(1);
                expect(context.p2Base.damage).toBe(1);

                // player4 is the only player left in the phase: no counters remain, and Pass is now allowed
                expect(context.player4).toBeActivePlayer();
                expect(context.player4).toHaveExactPromptButtons(['Pass']);
                expect(context.player4).toHaveEnabledPromptButton('Pass');

                // player4 may keep taking actions until they pass
                context.player4.clickCard(context.consularSecurityForce);
                expect(context.player4).toBeActivePlayer();
                expect(context.game.currentPhase).toBe('action');

                context.player4.clickPrompt('Pass');
                expect(context.game.currentPhase).toBe('regroup');
            });

            it('starts the next round with the player who claimed the initiative', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Blast');
                context.player2.clickPrompt('Claim Initiative');
                context.player3.clickPrompt('Claim Plan');
                context.player3.clickCard(context.pykeSentinel);
                context.player4.clickPrompt('Pass');

                expect(context.game.currentPhase).toBe('regroup');
                context.nextPhase();

                expect(context.player2).toBeActivePlayer();
                expect(context.player2).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast']);
            });
        });

        describe('a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        hand: ['battlefield-marine'],
                        hasInitiative: true,
                    },
                    player2: {
                        hand: ['wampa'],
                    },
                    player3: {
                        hand: ['pyke-sentinel'],
                        deck: ['tie-advanced'],
                    },
                });
            });

            it('seats three players, each with two opponents', function () {
                const { context } = contextRef;

                expect(context.game.getPlayers().length).toBe(3);
                expect(context.player2Object.opponents).toEqual([context.player3Object, context.player1Object]);
                expect(context.player4).toBeUndefined();
            });

            it('ends the action phase when the third player takes the last counter (CR 12.6.1c)', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Blast');
                expect(context.p2Base.damage).toBe(1);
                expect(context.p3Base.damage).toBe(1);

                context.player2.clickCard(context.wampa);
                context.player3.clickPrompt('Claim Initiative');

                // player2 is the only player still taking actions
                expect(context.player2).toBeActivePlayer();
                expect(context.player2).toHaveDisabledPromptButton('Pass');
                context.player2.clickPrompt('Claim Plan');
                context.player2.clickCard(context.player2.player.hand[0]);

                expect(context.game.currentPhase).toBe('regroup');
            });
        });
    });
});
