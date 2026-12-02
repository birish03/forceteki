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

        it('lets a player undo without anyone\'s approval, however many undos they have used', function () {
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);

            // the first undo of the game is free in a 1v1 game too
            contextRef.snapshot.quickRollback(context.player1.id);
            expect(context.p3Base.damage).toBe(0);

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);
            expect(context.p3Base.damage).toBe(3);

            // in a 1v1 game the next one would need the opponent's approval; here it goes straight through
            expect(contextRef.snapshot.quickRollbackRequiresConfirmation(context.player1.id)).toBeFalse();
            contextRef.snapshot.quickRollback(context.player1.id);

            expect(context.p3Base.damage).toBe(0);
            expect(context.player1).toBeActivePlayer();
            expect(context.player1).toBeAbleToSelect(context.battlefieldMarine);
        });

        it('lets a player undo straight after an opponent\'s action, without that opponent\'s approval', function () {
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p3Base);
            context.player2.clickCard(context.wampa);
            context.player2.clickCard(context.p4Base);
            expect(context.p4Base.damage).toBe(4);

            expect(contextRef.snapshot.quickRollbackRequiresConfirmation(context.player1.id)).toBeFalse();
            contextRef.snapshot.quickRollback(context.player1.id);
            expect(context.p4Base.damage).toBe(0);
        });
    });
});
