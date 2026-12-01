// Undo with undo requests turned on, in a Twin Suns game (a public lobby's undo mode)
describe('Twin Suns undo with confirmation required', function () {
    integration(function (contextRef) {
        beforeEach(function () {
            return contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['battlefield-marine'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['wampa'],
                },
                player3: {
                    groundArena: ['consular-security-force'],
                },
                player4: {
                    groundArena: ['frontier-atrt'],
                },
                enableConfirmationToUndo: true,
            });
        });

        it('builds every player\'s state after another player\'s action (each opponent is checked for revealed information)', function () {
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);
            expect(context.player2).toBeActivePlayer();

            for (const player of context.allPlayers) {
                expect(context.game.getState(player.id).players[player.id].availableSnapshots).toBeDefined();
            }
        });

        it('refuses an undo that would need approval, since every opponent would have to approve it', function () {
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);

            // the first undo of the game is free
            contextRef.snapshot.quickRollback(context.player1.id);
            expect(context.p3Base.damage).toBe(0);

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);
            expect(context.p3Base.damage).toBe(3);

            // the next one needs the opponents' approval
            expect(contextRef.snapshot.quickRollbackRequiresConfirmation(context.player1.id)).toBeTrue();
            contextRef.snapshot.quickRollback(context.player1.id);

            expect(context.p3Base.damage).toBe(3);
            expect(context.player2).toBeActivePlayer();
            expect(context.getChatLogs(1)[0]).toContain('player1 cannot undo here');
        });
    });
});
