describe('Ability limits', function() {
    integration(function(contextRef) {
        // Ruling 2024: a "once per round" (or similar) ability-use limit is attached to the specific
        // copy of the card, not tracked per controlling player. So if a card uses such an ability and
        // then control of the card changes to another player in the same round, the new controller
        // cannot use that ability again this round — the limit already counted for that card copy.
        describe('When a card with a once-per-round ability changes control after using it', function() {
            it('does not let the new controller use the once-per-round ability again in the same round', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: [{ card: 'hondo-ohnaka#plays-by-his-own-rules', exhausted: true }], deck: ['battlefield-marine', 'wampa'] },
                    player2: { hand: ['change-of-heart'], deck: ['pyke-sentinel'] },
                });

                const { context } = contextRef;

                context.player1.clickCard(context.hondoOhnaka);
                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player1);

                context.player2.clickCard(context.changeOfHeart);
                context.player2.clickCard(context.hondoOhnaka);
                expect(context.hondoOhnaka).toBeInZone('groundArena', context.player2);
                context.player1.passAction();

                // the limit belongs to the copy of the card, not to the player
                expect(context.player2).not.toBeAbleToSelect(context.hondoOhnaka);
            });
        });
    });
});
