describe('Attack interactions', function() {
    integration(function(contextRef) {
        // Ruling 2025-03-25: "When this unit completes an attack" triggers see the attack complete, and
        // any abilities triggered during or as a result of an attack resolve before the next action in a
        // multi-action ability (7.1.7). So when a unit's completed-attack trigger plays a card that
        // initiates further attacks, those attacks are nested and resolve inside the current attack,
        // before the controlling ability proceeds to its next attack.
        it('Ezra\'s completed-attack trigger plays Rebel Assault, whose attacks nest inside Leia\'s first attack before her second', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'leia-organa#alliance-general', groundArena: ['ezra-bridger#resourceful-troublemaker', 'battlefield-marine', 'fleet-lieutenant', 'rebel-pathfinder'], deck: ['rebel-assault'] },
                player2: {},
            });

            const { context } = contextRef;

            context.player1.clickCard(context.leiaOrgana);
            context.player1.clickPrompt('Attack with a Rebel unit');
            context.player1.clickCard(context.ezraBridger);
            context.player1.clickCard(context.p2Base);
            context.player1.clickDisplayCardPromptButton(context.rebelAssault.uuid, 'play');

            // the two attacks of Rebel Assault come first, with +1/+0
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);
            expect(context.p2Base.damage).toBe(3 + 4);
            context.player1.clickCard(context.fleetLieutenant);
            context.player1.clickCard(context.p2Base);
            expect(context.p2Base.damage).toBe(3 + 4 + 4);

            // then Leia Organa's second one
            expect(context.player1).toBeAbleToSelectExactly([context.rebelPathfinder]);
            context.player1.clickCard(context.rebelPathfinder);
            context.player1.clickCard(context.p2Base);
            expect(context.p2Base.damage).toBe(3 + 4 + 4 + 2);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
