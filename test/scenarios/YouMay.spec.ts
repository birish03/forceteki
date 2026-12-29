// An effect with "you may" can always be declined, also when it has a target and would do something.
describe('"You may"', function () {
    integration(function (contextRef) {
        it('lets the player decline to deal damage to a unit with a Bounty (Covetous Rivals)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['covetous-rivals'] },
                player2: { groundArena: ['hylobon-enforcer', 'wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.covetousRivals);
            expect(context.player1).toBeAbleToSelectExactly([context.hylobonEnforcer]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickPrompt('Pass');

            expect(context.hylobonEnforcer.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player decline to deal damage to a friendly and an enemy unit (Reckless Torrent)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['reckless-torrent'], groundArena: ['wampa'], spaceArena: ['alliance-xwing'] },
                player2: { spaceArena: ['cartel-spacer'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.recklessTorrent);
            expect(context.player1).toBeAbleToSelectExactly([context.recklessTorrent, context.wampa, context.allianceXwing]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickPrompt('Pass');

            expect(context.recklessTorrent).toBeInZone('spaceArena', context.player1);
            expect(context.allianceXwing.damage).toBe(0);
            expect(context.cartelSpacer.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player decline to exhaust a space unit after the attack (Barrel Roll)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['barrel-roll'], spaceArena: ['alliance-xwing'] },
                player2: { spaceArena: ['cartel-spacer', 'tieln-fighter'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.barrelRoll);
            context.player1.clickCard(context.allianceXwing);
            context.player1.clickCard(context.p2Base);

            expect(context.player1).toBeAbleToSelectExactly([context.allianceXwing, context.cartelSpacer, context.tielnFighter]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickPrompt('Pass');

            expect(context.cartelSpacer.exhausted).toBeFalse();
            expect(context.tielnFighter.exhausted).toBeFalse();
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player decline to take control of an enemy unit (Emperor Palpatine, Consolidating Power)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['emperor-palpatine#consolidating-power'] },
                player2: { groundArena: ['battlefield-marine', 'atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.emperorPalpatine);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickPrompt('Pass');

            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player2);
            expect(context.battlefieldMarine.isUpgraded()).toBeFalse();
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player decline to deal damage to the defender or a base (Sabine Wren, Explosives Artist)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['sabine-wren#explosives-artist'] },
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.sabineWren);
            context.player1.clickCard(context.p2Base);

            expect(context.player1).toBeAbleToSelectExactly([context.p1Base, context.p2Base]);
            expect(context.player1).toHavePassAbilityButton();
            context.player1.clickPrompt('Pass');

            // only the attack's damage
            expect(context.p2Base.damage).toBe(2);
            expect(context.p1Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player keep every unit in play, but still creates the Beast token (Howl)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['howl'] },
                player2: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.howl);
            const beast = context.player1.findCardByName('beast');
            expect(context.player1).toBeAbleToSelectExactly([beast, context.wampa]);
            context.player1.clickPrompt('Choose nothing');

            expect(beast).toBeInZone('groundArena', context.player1);
            expect(context.wampa).toBeInZone('groundArena', context.player2);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
