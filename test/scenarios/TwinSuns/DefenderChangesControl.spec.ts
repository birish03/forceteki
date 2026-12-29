/**
 * A defending unit that changes control during the attack: it stays in the attack if it goes to another enemy of the
 * attacking player, who becomes the defending player (CR 11.4.5), and leaves the attack otherwise (CR 8.27.3).
 */
describe('A defending unit that changes control during the attack', function () {
    integration(function (contextRef) {
        /**
         * Player 2 takes control of `owner`'s Battlefield Marine with Traitorous. Player 1 attacks it with 9 power and
         * Overwhelm, and defeats Traitorous with the attacker's "On Attack" ability.
         */
        async function attackAndDefeatTraitorous(owner: string, teams: boolean) {
            const attacker = { card: 'insurgent-saboteurs', upgrades: ['grievouss-wheel-bike'] };
            const unitsOf = (player: string) => (player === owner ? ['battlefield-marine'] : []);
            await contextRef.setupTestAsync({
                phase: 'action',
                teams,
                player1: { groundArena: [attacker, ...unitsOf('player1')] },
                player2: { hand: ['traitorous'], hasInitiative: true },
                player3: { groundArena: unitsOf('player3') },
                ...(teams ? { player4: { groundArena: unitsOf('player4') } } : {}),
            });
            const { context } = contextRef;

            context.player2.clickCard(context.traitorous);
            context.player2.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player2);
            context.player3.claimInitiative();
            if (teams) {
                // 1 damage to the bases of players 1 and 3
                context.player4.clickPrompt('Claim Blast');
            }

            context.player1.clickCard(context.insurgentSaboteurs);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickPrompt('Defeat an upgrade');
            context.player1.clickCard(context.traitorous);
            expect(context.traitorous).toBeInZone('discard');
            return context;
        }

        it('goes on when the unit goes to a third player: they are the defending player now', async function () {
            const context = await attackAndDefeatTraitorous('player3', false);

            expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
            expect(context.insurgentSaboteurs.damage).toBe(3);
            expect(context.p3Base.damage).toBe(6);
            expect(context.p2Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('ends when the unit goes to the attacking player', async function () {
            const context = await attackAndDefeatTraitorous('player1', false);

            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player1);
            expect(context.battlefieldMarine.damage).toBe(0);
            expect(context.insurgentSaboteurs.damage).toBe(0);
            expect(context.p2Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('goes on in 2v2 when the unit goes to the defending player\'s teammate', async function () {
            const context = await attackAndDefeatTraitorous('player4', true);

            expect(context.battlefieldMarine).toBeInZone('discard', context.player4);
            expect(context.insurgentSaboteurs.damage).toBe(3);
            expect(context.p4Base.damage).toBe(6);
            expect(context.p2Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('ends in 2v2 when the unit goes to the attacking player\'s teammate, who is no enemy', async function () {
            const context = await attackAndDefeatTraitorous('player3', true);

            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player3);
            expect(context.battlefieldMarine.damage).toBe(0);
            expect(context.insurgentSaboteurs.damage).toBe(0);
            expect(context.p3Base.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
