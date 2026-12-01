// With several players' triggered abilities waiting at once, the active player picks one player at a time to resolve all of
// theirs (CR 7.6.10, extended to more than two players).
describe('Twin Suns trigger order with more than two players', function () {
    integration(function (contextRef) {
        beforeEach(function () {
            return contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['superlaser-blast'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['nightsister-warrior'],
                },
                player3: {
                    groundArena: ['nightsister-warrior'],
                },
                player4: {
                    groundArena: ['nightsister-warrior'],
                },
            });
        });

        it('lets the active player choose the next player to resolve, one at a time', function () {
            const { context } = contextRef;

            const handSizes = () => [context.player2.handSize, context.player3.handSize, context.player4.handSize];
            const startingHandSizes = handSizes();

            context.player1.clickCard(context.superlaserBlast);

            const choiceTitle = 'Several players have triggered abilities in response. Choose the next player to resolve all of their abilities:';
            expect(context.player1).toHavePrompt(choiceTitle);
            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3', 'player4']);

            context.player1.clickPrompt('player4');
            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);

            context.player1.clickPrompt('player2');

            // with one player left, the order is complete and every trigger resolves
            expect(handSizes()).toEqual(startingHandSizes.map((size) => size + 1));

            const drawOrder = context.getChatLogs(6)
                .map((message) => ['player2', 'player3', 'player4'].find((name) => message.startsWith(name) && message.includes('draw')))
                .filter((name) => name);
            expect(drawOrder).toEqual(['player4', 'player2', 'player3']);

            expect(context.player2).toBeActivePlayer();
        });
    });
});
