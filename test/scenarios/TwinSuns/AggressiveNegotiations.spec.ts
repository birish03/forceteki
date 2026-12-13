// What the Diplomats' guide to the Aggressive Negotiations precon says its leaders can do together
// (server/game/bots/llm/Dossiers.ts), from a player's notes on the deck
describe('Aggressive Negotiations: Anakin Skywalker and Padmé Amidala together', function() {
    integration(function(contextRef) {
        it('deploys both in one phase: each shield goes out first, and Anakin attacks a second time after Padmé', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'anakin-skywalker#protect-her-at-all-costs',
                    secondLeader: 'padme-amidala#follow-my-lead',
                    hand: ['battlefield-marine'],
                    resources: 6,
                    hasInitiative: true
                },
                player2: {
                    groundArena: ['wampa', 'death-star-stormtrooper']
                }
            });
            const { context } = contextRef;

            // one unit from hand, then Padmé: two friendly units have entered play
            context.player1.clickCard(context.battlefieldMarine);
            context.player2.passAction();
            context.player1.clickCard(context.padmeAmidala);
            context.player1.clickPrompt('Deploy Padmé Amidala');
            context.player2.passAction();

            // Anakin's leader side shields Padmé, and he still deploys afterwards, ready
            context.player1.clickCard(context.anakinSkywalker);
            context.player1.clickPrompt('Give a Shield token to a friendly unit that entered play this phase');
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.padmeAmidala]);
            context.player1.clickCard(context.padmeAmidala);
            expect(context.anakinSkywalker.exhausted).toBeTrue();
            context.player2.passAction();
            context.player1.clickCard(context.anakinSkywalker);
            context.player1.clickPrompt('Deploy Anakin Skywalker');
            expect(context.anakinSkywalker).toBeInZone('groundArena');
            expect(context.anakinSkywalker.exhausted).toBeFalse();
            context.player2.passAction();

            // his attack shields the marine
            context.player1.clickCard(context.anakinSkywalker);
            context.player1.clickCard(context.p2Base);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.padmeAmidala]);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine).toHaveExactUpgradeNames(['shield']);
            expect(context.p2Base.damage).toBe(4);
            context.player2.passAction();

            // Padmé kills the Wampa behind her Shield, then Anakin attacks again though exhausted, and shields her once more
            context.player1.clickCard(context.padmeAmidala);
            context.player1.clickCard(context.wampa);
            expect(context.wampa).toBeInZone('discard');
            expect(context.padmeAmidala.damage).toBe(0);
            expect(context.padmeAmidala).toHaveExactUpgradeNames([]);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.anakinSkywalker]);
            context.player1.clickCard(context.anakinSkywalker);
            context.player1.clickCard(context.deathStarStormtrooper);
            context.player1.clickCard(context.padmeAmidala);
            expect(context.deathStarStormtrooper).toBeInZone('discard');
            expect(context.padmeAmidala).toHaveExactUpgradeNames(['shield']);
            expect(context.player2).toBeActivePlayer();
        });

        it('counts a Battle Droid that another player\'s Count Dooku gives them as the second unit', async function() {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'anakin-skywalker#protect-her-at-all-costs',
                    secondLeader: 'padme-amidala#follow-my-lead',
                    hand: ['battlefield-marine'],
                    resources: 4,
                    hasInitiative: true
                },
                player2: { leader: 'count-dooku#offering-aid', resources: 1 },
                player3: { groundArena: ['death-star-stormtrooper'] }
            });
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player2.clickCard(context.countDooku);
            context.player2.clickPrompt('You');
            context.player2.clickPrompt('player1');
            context.player2.clickPrompt('Done');
            context.player3.clickPrompt('Claim Initiative');

            // a Shield for the marine, which then attacks by Padmé's leader side and takes no damage
            const droid = context.player1.findCardByName('battle-droid');
            context.player1.clickCard(context.anakinSkywalker);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, droid]);
            context.player1.clickCard(context.battlefieldMarine);
            context.player2.clickPrompt('Claim Blast');
            context.player1.clickCard(context.padmeAmidala);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, droid]);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.deathStarStormtrooper);

            expect(context.deathStarStormtrooper).toBeInZone('discard');
            expect(context.battlefieldMarine).toBeInZone('groundArena');
            expect(context.battlefieldMarine.damage).toBe(0);
            expect(context.battlefieldMarine).toHaveExactUpgradeNames([]);
        });
    });
});
