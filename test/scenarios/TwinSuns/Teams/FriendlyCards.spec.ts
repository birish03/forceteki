// 2v2 Twin Suns (RULES.md "2v2 Twin Suns"): the card sweep. player1 and player3 play player2 and player4. A card that says
// "friendly" counts and affects the teammate's units too (T4), one that says "you control" only the player's own, and one
// that says "enemy" or "opponent" never the teammate's. Seats take turns in order: player1, player2, player3, player4.
describe('2v2 Twin Suns cards that say friendly, you control or enemy', function () {
    integration(function (contextRef) {
        it('gives each other friendly unit, the teammate\'s too, an Experience token when Crucible is played and again when it is defeated', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['crucible#centuries-of-wisdom'],
                    groundArena: ['wampa'],
                    hasInitiative: true,
                },
                player2: {
                    hand: ['vanquish'],
                    groundArena: ['battlefield-marine'],
                },
                player3: {
                    spaceArena: ['alliance-xwing'],
                },
                player4: {
                    groundArena: ['atst'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.crucible);

            expect(context.wampa).toHaveExactUpgradeNames(['experience']);
            expect(context.allianceXwing).toHaveExactUpgradeNames(['experience']);
            expect(context.crucible.isUpgraded()).toBeFalse();
            expect(context.battlefieldMarine.isUpgraded()).toBeFalse();
            expect(context.atst.isUpgraded()).toBeFalse();

            context.player2.clickCard(context.vanquish);
            context.player2.clickCard(context.crucible);

            expect(context.crucible).toBeInZone('discard', context.player1);
            expect(context.wampa).toHaveExactUpgradeNames(['experience', 'experience']);
            expect(context.allianceXwing).toHaveExactUpgradeNames(['experience', 'experience']);
            expect(context.battlefieldMarine.isUpgraded()).toBeFalse();
            expect(context.atst.isUpgraded()).toBeFalse();
        });

        it('gives "each friendly unit" a bonus on the teammate\'s units, not the enemies\' (Encouraging Leadership)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['encouraging-leadership'],
                    groundArena: ['wampa'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['battlefield-marine'],
                },
                player3: {
                    groundArena: ['atst'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.encouragingLeadership);

            expect(context.wampa.getPower()).toBe(context.wampa.printedPower + 1);
            expect(context.atst.getPower()).toBe(context.atst.printedPower + 1);
            expect(context.atst.getHp()).toBe(context.atst.printedHp + 1);
            expect(context.battlefieldMarine.getPower()).toBe(context.battlefieldMarine.printedPower);
        });

        it('counts the teammate\'s units as friendly, but gives the bonus only to the units the player controls (Unity of Purpose)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['unity-of-purpose'],
                    groundArena: ['wampa'],
                    spaceArena: ['alliance-xwing'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['pyke-sentinel'],
                },
                player3: {
                    groundArena: ['atst', 'battlefield-marine'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.unityOfPurpose);

            // four friendly units with different names: Wampa, Alliance X-Wing, AT-ST and Battlefield Marine
            expect(context.wampa.getPower()).toBe(context.wampa.printedPower + 4);
            expect(context.allianceXwing.getHp()).toBe(context.allianceXwing.printedHp + 4);
            expect(context.atst.getPower()).toBe(context.atst.printedPower);
            expect(context.battlefieldMarine.getPower()).toBe(context.battlefieldMarine.printedPower);
            expect(context.pykeSentinel.getPower()).toBe(context.pykeSentinel.printedPower);
        });

        it('triggers "when an enemy unit is defeated" on an opponent\'s unit, never the teammate\'s (Gideon Hask)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['vanquish'],
                    groundArena: ['gideon-hask#ruthless-loyalist'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['battlefield-marine'],
                },
                player3: {
                    hand: ['rivals-fall'],
                    groundArena: ['atst', 'wampa'],
                },
            });
            const { context } = contextRef;

            // the teammate's Wampa is not an enemy unit
            context.player1.clickCard(context.vanquish);
            context.player1.clickCard(context.wampa);
            expect(context.wampa).toBeInZone('discard', context.player3);
            expect(context.player2).toBeActivePlayer();

            // a player can't pass while a counter is unclaimed (Twin Suns)
            context.player2.clickPrompt('Claim Initiative');

            // player2's Marine is: player1 gives an Experience token to a friendly unit, the teammate's AT-ST among them
            context.player3.clickCard(context.rivalsFall);
            context.player3.clickCard(context.battlefieldMarine);
            expect(context.player1).toBeAbleToSelectExactly([context.gideonHask, context.atst]);
            context.player1.clickCard(context.atst);

            expect(context.atst).toHaveExactUpgradeNames(['experience']);
            expect(context.player4).toBeActivePlayer();
        });

        it('counts the teammate\'s unit for "if a friendly unit was defeated this phase" (Last Words)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['last-words'],
                    groundArena: ['wampa'],
                },
                player2: {
                    hand: ['vanquish'],
                    hasInitiative: true,
                },
                player3: {
                    groundArena: ['atst'],
                },
            });
            const { context } = contextRef;

            context.player2.clickCard(context.vanquish);
            context.player2.clickCard(context.atst);
            // a player can't pass while a counter is unclaimed (Twin Suns)
            context.player3.clickPrompt('Claim Initiative');
            context.player4.clickPrompt('Claim Blast');

            context.player1.clickCard(context.lastWords);
            context.player1.clickCard(context.wampa);

            expect(context.wampa).toHaveExactUpgradeNames(['experience', 'experience']);
        });

        it('lets an upgrade that attaches to "a friendly unit" go on the teammate\'s unit, not an enemy\'s (Nimble Prowess)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['nimble-prowess'],
                    groundArena: ['wampa'],
                    hasInitiative: true,
                },
                player2: {
                    groundArena: ['battlefield-marine'],
                },
                player3: {
                    groundArena: ['atst'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.nimbleProwess);
            expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
            context.player1.clickCard(context.atst);

            expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst, context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);

            expect(context.atst).toHaveExactUpgradeNames(['nimble-prowess']);
            expect(context.nimbleProwess.controller).toBe(context.player1Object);
            expect(context.battlefieldMarine.exhausted).toBeTrue();
        });

        it('defeats only resources the player controls to pay for Greater Sarlacc, never the teammate\'s', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: 'maz-kanata#eclectic-pirate-queen', // avoids aspect penalties
                    hand: ['greater-sarlacc'],
                    resources: ['wampa', 'battlefield-marine', 'pyke-sentinel', 'atst', 'cartel-spacer', 'death-star-stormtrooper'],
                    hasInitiative: true,
                },
                player3: {
                    resources: ['alliance-xwing', 'consular-security-force', 'frontier-atrt'],
                },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.greaterSarlacc);
            expect(context.player1).toBeAbleToSelectExactly([
                context.wampa, context.battlefieldMarine, context.pykeSentinel, context.atst, context.cartelSpacer, context.deathStarStormtrooper
            ]);
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.pykeSentinel);
            context.player1.clickPrompt('Done');

            expect(context.greaterSarlacc).toBeInZone('groundArena');
            expect(context.player1.resources.length).toBe(3);
            expect(context.player3.resources.length).toBe(3);
            expect(context.allianceXwing).toBeInZone('resource', context.player3);
        });

        it('has every player resource a card when "each player" does, the teammate included (Galactic Escalation)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    hand: ['galactic-escalation'],
                    hasInitiative: true,
                },
            });
            const { context } = contextRef;

            const players = [context.player1Object, context.player2Object, context.player3Object, context.player4Object];
            const resourcesBefore = players.map((player) => player.resources.length);

            context.player1.clickCard(context.galacticEscalation);

            expect(players.map((player) => player.resources.length)).toEqual(resourcesBefore.map((count) => count + 1));
        });

        it('damages a unit of "each player", the teammate\'s too (Ziton Moj)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['ziton-moj#sowing-chaos'], hasInitiative: true },
                player2: { groundArena: ['atst'] },
                player3: { groundArena: ['consular-security-force', 'wampa'] },
                player4: { groundArena: ['krayt-dragon'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.zitonMoj);
            context.player1.clickCard(context.player2.base);
            context.player1.clickCard(context.zitonMoj);
            context.player1.clickCard(context.atst);
            expect(context.player1).toHavePrompt('Deal 1 damage to a unit player3 controls');
            expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce, context.wampa]);
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.kraytDragon);

            expect(context.zitonMoj.damage).toBe(1);
            expect(context.atst.damage).toBe(1);
            expect(context.wampa.damage).toBe(1);
            expect(context.consularSecurityForce.damage).toBe(0);
            expect(context.kraytDragon.damage).toBe(1);
        });
    });
});
