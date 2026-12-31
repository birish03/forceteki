// "A unit that opponent controls", "that player controls", "the defending player controls": of the units of several opponents,
// only that one's can be chosen.
describe('Twin Suns "a unit that opponent controls"', function () {
    integration(function (contextRef) {
        const player2 = { groundArena: ['battlefield-marine'], spaceArena: ['cartel-spacer'] };
        const player3 = { groundArena: ['consular-security-force', 'wampa'], spaceArena: ['tieln-fighter'] };

        const setupAsync = (player1: object) => contextRef.setupTestAsync({
            phase: 'action',
            player1: { hasInitiative: true, ...player1 },
            player2,
            player3,
        });

        it('Air Superiority: the opponent whose space units were counted', async function () {
            await setupAsync({ hand: ['air-superiority'], spaceArena: ['alliance-xwing', 'inferno-four#unforgetting'] });
            const { context } = contextRef;

            context.player1.clickCard(context.airSuperiority);
            context.player1.clickPrompt('player3');
            expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa]);
            context.player1.clickCard(context.wampa);
            expect(context.wampa.damage).toBe(4);
        });

        it('Beguile: the opponent whose hand was looked at', async function () {
            await setupAsync({ hand: ['beguile'] });
            const { context } = contextRef;

            context.player1.clickCard(context.beguile);
            context.player1.clickPrompt('player3');
            expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa, context.tielnFighter]);
            context.player1.clickCard(context.wampa);
            expect(context.wampa).toBeInZone('hand', context.player3);
        });

        it('Seventh Sister: the opponent whose base was damaged', async function () {
            await setupAsync({ groundArena: ['seventh-sister#implacable-inquisitor'] });
            const { context } = contextRef;

            context.player1.clickCard(context.seventhSister);
            context.player1.clickCard(context.player3.base);
            expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa]);
            context.player1.clickCard(context.wampa);
            expect(context.wampa.damage).toBe(3);
        });

        it('Maul, Master of the Shadow Collective: the player whose base was damaged, by Overwhelm too', async function () {
            await setupAsync({ groundArena: ['maul#master-of-the-shadow-collective'] });
            const { context } = contextRef;

            context.player1.clickCard(context.maul);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.player2.base.damage).toBeGreaterThan(0);
            expect(context.player1).toBeAbleToSelectExactly([context.cartelSpacer]);
            context.player1.clickCard(context.cartelSpacer);
            expect(context.cartelSpacer).toBeInZone('spaceArena', context.player1);
        });

        it('Superheavy Ion Cannon: the defending player', async function () {
            await setupAsync({ spaceArena: [{ card: 'jedi-light-cruiser', upgrades: ['superheavy-ion-cannon'] }] });
            const { context } = contextRef;

            context.player1.clickCard(context.jediLightCruiser);
            context.player1.clickCard(context.player3.base);
            expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa, context.tielnFighter]);
            context.player1.clickCard(context.wampa);
            expect(context.wampa.exhausted).toBeTrue();
            expect(context.player3).toHavePrompt('Distribute 4 indirect damage among targets');
            context.ignoreUnresolvedActionPhasePrompts = true;
        });
    });
});
