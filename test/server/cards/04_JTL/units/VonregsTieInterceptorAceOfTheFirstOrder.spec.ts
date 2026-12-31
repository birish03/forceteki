describe('Vonreg\'s Tie Interceptor, Ace of the First Order', () => {
    integration(function(contextRef) {
        it('Vonreg\'s Tie Interceptor\'s ability should get Overwhelm for have 4 or more power', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['academy-training'],
                    spaceArena: ['vonregs-tie-interceptor#ace-of-the-first-order']
                },
                player2: {
                    spaceArena: ['tieln-fighter']
                }
            });

            const { context } = contextRef;

            expect(context.vonregsTieInterceptor.getPower()).toBe(3);

            context.player1.clickCard(context.academyTraining);
            context.player1.clickCard(context.vonregsTieInterceptor);

            expect(context.vonregsTieInterceptor.getPower()).toBe(5);
            expect(context.vonregsTieInterceptor.hasSomeKeyword('overwhelm')).toBe(true);

            context.player2.passAction();
            context.player1.clickCard(context.vonregsTieInterceptor);
            context.player1.clickCard(context.tielnFighter);

            expect(context.tielnFighter).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(4);
        });

        it('Vonreg\'s Tie Interceptor\'s ability should get Raid 1 for have 6 or more power', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    spaceArena: [{ card: 'vonregs-tie-interceptor#ace-of-the-first-order', upgrades: ['entrenched'] }]
                },
                player2: {
                    spaceArena: ['tieln-fighter']
                }
            });

            const { context } = contextRef;

            expect(context.vonregsTieInterceptor.getPower()).toBe(6);
            expect(context.vonregsTieInterceptor.hasSomeKeyword('overwhelm')).toBe(true);
            expect(context.vonregsTieInterceptor.hasSomeKeyword('raid')).toBe(true);

            context.player1.clickCard(context.vonregsTieInterceptor);
            context.player1.clickCard(context.tielnFighter);

            expect(context.tielnFighter).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(6);
        });

        // Ruling 2025-11-25: conditional modifiers are applied simultaneously when calculating a unit's
        // power; the unit never actually holds the intermediate value used during calculation. So a unit
        // does not "pass through" a power threshold (to gain a further conditional keyword) if a negative
        // modifier brings it back down at the same time.
        it('does not gain the 6-power Raid when attacking Gold Leader brings its power back below 6', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    // 4 power, 6 while attacking
                    spaceArena: [{ card: 'vonregs-tie-interceptor#ace-of-the-first-order', upgrades: ['experience', 'clone-cohort'] }]
                },
                player2: {
                    spaceArena: ['gold-leader#fastest-ship-in-the-fleet']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.vonregsTieInterceptor);
            context.player1.clickCard(context.goldLeader);

            // 5 power against Gold Leader's 5 remaining HP: with the additional Raid 1, 1 damage would be dealt to the base
            expect(context.goldLeader).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('keeps the Raid from having 6 power when attacking Gold Leader', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    // 6 power, so Raid 1
                    spaceArena: [{ card: 'vonregs-tie-interceptor#ace-of-the-first-order', upgrades: ['battle-fury'] }]
                },
                player2: {
                    spaceArena: ['gold-leader#fastest-ship-in-the-fleet']
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.vonregsTieInterceptor);
            context.player1.clickCard(context.goldLeader);

            // +1 and -1: still 6 power, with Overwhelm
            expect(context.goldLeader).toBeInZone('discard');
            expect(context.p2Base.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});