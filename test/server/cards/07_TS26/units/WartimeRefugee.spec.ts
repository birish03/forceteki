describe('Wartime Refugee', function () {
    integration(function (contextRef) {
        it('Wartime Refugee\'s ability should heal 1 damage on opponent\'s base', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['wartime-refugee'],
                    base: { card: 'echo-base', damage: 3 }
                },
                player2: {
                    base: { card: 'jabbas-palace', damage: 3 }
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.wartimeRefugee);
            context.player1.clickCard(context.p2Base);

            expect(context.player2).toBeActivePlayer();
            expect(context.p1Base.damage).toBe(3);
            // Should be 5 but heals 1
            expect(context.p2Base.damage).toBe(4);
        });

        it('Wartime Refugee\'s ability lets its controller choose which opponent heals, in a Twin Suns game', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['wartime-refugee'],
                },
                player2: {
                    base: { card: 'jabbas-palace', damage: 3 }
                },
                player3: {
                    base: { card: 'echo-base', damage: 3 }
                }
            });

            const { context } = contextRef;

            context.player1.clickCard(context.wartimeRefugee);
            context.player1.clickCard(context.p2Base);

            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
            context.player1.clickPrompt('player3');

            expect(context.player2).toBeActivePlayer();
            expect(context.p2Base.damage).toBe(5);
            expect(context.p3Base.damage).toBe(2);
        });
    });
});
