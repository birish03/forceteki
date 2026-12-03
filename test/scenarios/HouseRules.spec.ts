// Rules the host of a private lobby may add to its games (IHouseRules): extra HP for every base, and in Twin Suns and
// Faux Suns the Credit and Restore counters, claimed like the Plan and Blast counters.
describe('House rules', function () {
    integration(function (contextRef) {
        describe('extra base HP', function () {
            it('raises every base\'s HP by the amount', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { extraBaseHp: 10 },
                    player1: { base: 'kestro-city' },
                    player2: { base: { card: 'jedha-city', damage: 4 } },
                });
                const { context } = contextRef;

                // printed HP 30 and 25
                expect(context.p1Base.getHp()).toBe(40);
                expect(context.p2Base.getHp()).toBe(35);
                expect(context.p2Base.remainingHp).toBe(31);
                expect(context.getChatLogs(100).join('\n')).toContain('House rules: every base has 10 extra HP');
            });

            it('defeats a base once its damage reaches the raised HP, not its printed HP', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { extraBaseHp: 3 },
                    player1: { groundArena: ['battlefield-marine'] },
                    player2: { groundArena: ['atst'], base: { card: 'administrators-tower', damage: 30 } },
                });
                const { context } = contextRef;

                // 30 damage is the base's printed HP, but it has 33
                expect(context.game).not.toBeOver();

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.p2Base);

                expect(context.p2Base.damage).toBe(33);
                expect(context.player1).toBeGameWinner();

                // the players are offered to continue playing
                context.ignoreUnresolvedActionPhasePrompts = true;
            });

            it('raises every base in a Twin Suns game', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { extraBaseHp: 5 },
                    player1: { base: 'kestro-city' },
                    player2: { base: 'administrators-tower' },
                    player3: { base: 'jedha-city' },
                });
                const { context } = contextRef;

                expect(context.p1Base.getHp()).toBe(35);
                expect(context.p2Base.getHp()).toBe(35);
                expect(context.p3Base.getHp()).toBe(30);
            });
        });

        describe('the Credit and Restore counters in a three-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { creditCounter: true, restoreCounter: true },
                    player1: { hasInitiative: true, base: { card: 'kestro-city', damage: 5 } },
                    player2: {},
                    player3: {},
                });
            });

            it('are offered with the other counters, and the player must claim one rather than pass', function () {
                const { context } = contextRef;

                expect(context.player1).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Credit', 'Claim Restore']);
                expect(context.player1).toHaveDisabledPromptButton('Pass');
                expect(context.getChatLogs(100).join('\n')).toContain('House rules: the Credit and Restore counters can be claimed too');
            });

            it('claiming Credit creates a Credit token for the claimer and passes for the rest of the phase', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Credit');

                expect(context.player1.credits).toBe(1);
                expect(context.getChatLogs(3).join('\n')).toContain('player1 claims the Credit counter and passes');
                expect(context.player2).toBeActivePlayer();
                expect(context.player2).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Restore']);

                // each player claims at most one counter: once the other two have claimed theirs, the phase ends
                context.player2.clickPrompt('Claim Restore');
                expect(context.player3).toBeActivePlayer();
                context.player3.clickPrompt('Claim Blast');

                expect(context.game.currentPhase).toBe('regroup');
            });

            it('claiming Restore heals 1 damage from the claimer\'s base and passes', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Restore');

                expect(context.p1Base.damage).toBe(4);
                expect(context.getChatLogs(3).join('\n')).toContain('player1 claims the Restore counter and passes');
                expect(context.player2).toBeActivePlayer();
                expect(context.player2).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Credit']);
            });

            it('Restore can be claimed with an undamaged base', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Initiative');
                context.player2.clickPrompt('Claim Restore');

                expect(context.p2Base.damage).toBe(0);
                expect(context.player3).toBeActivePlayer();
            });

            it('can be claimed again in the next round', function () {
                const { context } = contextRef;

                context.player1.clickPrompt('Claim Credit');
                context.player2.clickPrompt('Claim Restore');
                context.player3.clickPrompt('Claim Initiative');

                // every player has claimed a counter, so the regroup phase has begun
                context.nextPhase();

                expect(context.player3).toBeActivePlayer();
                expect(context.player3).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Credit', 'Claim Restore']);
            });
        });

        describe('only one of the two counters', function () {
            it('the Credit counter alone, in a four-player game: every player claims a counter before the phase can end', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { creditCounter: true },
                    player1: { hasInitiative: true },
                    player2: {},
                    player3: {},
                    player4: {},
                });
                const { context } = contextRef;

                expect(context.player1).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Credit']);
                expect(context.getChatLogs(100).join('\n')).toContain('House rules: the Credit counter can be claimed too');

                context.player1.clickPrompt('Claim Credit');
                context.player2.clickPrompt('Claim Initiative');
                context.player3.clickPrompt('Claim Blast');

                // with four counters, the fourth player may not just pass, as they could with only Plan and Blast
                expect(context.player4).toBeActivePlayer();
                expect(context.player4).toHaveExactPromptButtons(['Pass', 'Claim Plan']);
                expect(context.player4).toHaveDisabledPromptButton('Pass');
            });

            it('the Restore counter alone, in a three-player game', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    houseRules: { restoreCounter: true },
                    player1: { hasInitiative: true, base: { card: 'kestro-city', damage: 2 } },
                    player2: {},
                    player3: {},
                });
                const { context } = contextRef;

                expect(context.player1).toHaveExactPromptButtons(['Pass', 'Claim Initiative', 'Claim Plan', 'Claim Blast', 'Claim Restore']);
                expect(context.getChatLogs(100).join('\n')).toContain('House rules: the Restore counter can be claimed too');

                context.player1.clickPrompt('Claim Restore');
                expect(context.p1Base.damage).toBe(1);
            });
        });

        it('the Credit and Restore counters are not offered in a two-player Premier game', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                houseRules: { creditCounter: true, restoreCounter: true },
                player1: {},
                player2: {},
            });
            const { context } = contextRef;

            expect(context.player1).toHaveExactPromptButtons(['Pass', 'Claim Initiative']);
        });

        it('the Credit and Restore counters can be claimed in Faux Suns', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                format: 'fauxSuns',
                houseRules: { creditCounter: true, restoreCounter: true },
                player1: {
                    leader: 'luke-skywalker#faithful-friend',
                    secondLeader: 'saw-gerrera#bring-down-the-empire',
                },
                player2: {
                    leader: 'darth-vader#dark-lord-of-the-sith',
                },
            });
            const { context } = contextRef;

            context.player1.clickPrompt('Claim Credit');
            expect(context.player1.credits).toBe(1);

            context.player2.clickPrompt('Claim Initiative');
            expect(context.game.currentPhase).toBe('regroup');
        });
    });
});
