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

        it('triggers "when a friendly unit is defeated" on the teammate\'s unit, whose ability the player then uses as their own (Shadow Caster, Just Business)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { spaceArena: ['shadow-caster#just-business'] },
                player2: { groundArena: ['wampa'], hasInitiative: true },
                player3: { groundArena: ['vanguard-infantry', 'atst'] },
            });
            const { context } = contextRef;

            context.player2.clickCard(context.wampa);
            context.player2.clickCard(context.vanguardInfantry);

            // the teammate uses it first, then player1 chooses for themselves (ruling R25)
            context.player3.clickCard(context.atst);
            expect(context.player1).toHavePassAbilityPrompt('Use Vanguard Infantry\'s "When Defeated" ability again');
            context.player1.clickPrompt('Trigger');
            context.player1.clickCard(context.shadowCaster);

            expect(context.atst).toHaveExactUpgradeNames(['experience']);
            expect(context.shadowCaster).toHaveExactUpgradeNames(['experience']);
            expect(context.player3).toBeActivePlayer();
        });

        it('uses a "When Defeated" ability on the teammate\'s unit as the player\'s own (Chimaera, Reinforcing the Center)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['chimaera#reinforcing-the-center'], resources: 10, hasInitiative: true },
                player2: { groundArena: ['oomseries-officer'] },
                player3: { groundArena: ['vanguard-infantry', 'atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.chimaera);
            expect(context.player1).toBeAbleToSelectExactly([context.vanguardInfantry]);
            context.player1.clickCard(context.vanguardInfantry);

            // player1 chooses for it, not the teammate
            context.player1.clickCard(context.chimaera);
            expect(context.chimaera).toHaveExactUpgradeNames(['experience']);
            expect(context.vanguardInfantry).toBeInZone('groundArena', context.player3);
            expect(context.player2).toBeActivePlayer();
        });

        it('attaches the teammate\'s Pilot, who keeps control of it (Corvus; ruling R52)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['corvus#inferno-squadron-raider'], resources: 10, hasInitiative: true },
                player2: { groundArena: ['academy-graduate'] },
                player3: { groundArena: ['iden-versio#adapt-or-die', 'battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.corvus);
            expect(context.player1).toBeAbleToSelectExactly([context.idenVersioAdaptOrDie]);
            context.player1.clickCard(context.idenVersioAdaptOrDie);
            expect(context.corvus).toHaveExactUpgradeNames(['iden-versio#adapt-or-die', 'shield']);
            expect(context.idenVersioAdaptOrDie.controller).toBe(context.player3Object);
            expect(context.player2).toBeActivePlayer();
        });

        it('uses the "When Played" abilities on the teammate\'s units too (Fire Across the Galaxy)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['fire-across-the-galaxy'], groundArena: ['chopper#spectre-three'], resources: 12, hasInitiative: true },
                player2: { groundArena: ['kanan-jarrus#spectre-one'] },
                player3: { groundArena: [{ card: 'ezra-bridger#spectre-six', damage: 3 }] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.fireAcrossTheGalaxy);
            expect(context.player1).toBeAbleToSelectExactly([context.ezraBridger, context.chopper]);
            context.player1.clickCard(context.ezraBridger);

            expect(context.player1).toHavePrompt('Heal 4 damage from a unit');
            context.player1.clickCard(context.ezraBridger);
            expect(context.ezraBridger.damage).toBe(0);

            expect(context.player1).toBeAbleToSelectExactly([context.chopper]);
            context.player1.clickPrompt('Choose nothing');
            expect(context.player2).toBeActivePlayer();
        });

        it('captures "that unit from your discard pile" when the teammate controlled the player\'s own unit, not one of the teammate\'s (Bothan-5)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { spaceArena: ['bothan5#new-republic-prison-ship'] },
                player2: { groundArena: ['wampa'], hand: ['takedown'], hasInitiative: true },
                player3: { groundArena: [{ card: 'battlefield-marine', owner: 'player1' }, 'pyke-sentinel'] },
                player4: { hand: ['takedown'] },
            });
            const { context } = contextRef;

            // the teammate's own unit goes to their discard pile
            context.player2.clickCard(context.player2.findCardByName('takedown'));
            context.player2.clickCard(context.pykeSentinel);
            expect(context.pykeSentinel).toBeInZone('discard', context.player3);
            expect(context.player3).toBeActivePlayer();
            context.player3.claimInitiative();

            context.player4.clickCard(context.player4.findCardByName('takedown'));
            context.player4.clickCard(context.battlefieldMarine);
            expect(context.player1).toHavePassAbilityPrompt('Bothan-5 captures Battlefield Marine from your discard pile');
            context.player1.clickPrompt('Trigger');
            expect(context.battlefieldMarine).toBeCapturedBy(context.bothan5);
        });

        it('replaces the teammate\'s attacker, "a friendly non-leader ground unit" (Asajj Ventress, Death From Above)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['asajj-ventress#death-from-above'], leader: 'asajj-ventress#unparalleled-adversary', resources: 10 },
                player3: { groundArena: ['battlefield-marine'], hasInitiative: true },
            });
            const { context } = contextRef;

            context.player3.clickCard(context.battlefieldMarine);
            context.player3.clickCard(context.p2Base);
            expect(context.player1).toHavePassAbilityPrompt('Reveal Asajj Ventress and pay 5 resources (Cunning, Villainy) to return Battlefield Marine to its owner\'s hand and put Asajj Ventress into play as the attacker');
            context.player1.clickPrompt('Trigger');

            expect(context.battlefieldMarine).toBeInZone('hand', context.player3);
            expect(context.asajjVentressDeathFromAbove).toBeInZone('groundArena', context.player1);
            expect(context.asajjVentressDeathFromAbove.exhausted).toBeTrue();
            expect(context.p2Base.damage).toBe(5);
            expect(context.player1.exhaustedResourceCount).toBe(5);
            expect(context.player4).toBeActivePlayer();
        });

        it('counts damage to the teammate\'s unit as damage to a friendly unit (AAT Incinerator)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['aat-incinerator'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.aatIncinerator);
            context.player1.clickCard(context.atst);
            context.player1.clickCard(context.wampa);
            context.player1.clickDone();
            expect(context.atst.damage).toBe(1);
            expect(context.wampa.damage).toBe(1);
            expect(context.p1Base.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('offers the teammate\'s base, "a friendly base" (Pelta Relief Frigate)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['pelta-relief-frigate'], base: { card: 'echo-base', damage: 5 }, hasInitiative: true },
                player3: { groundArena: [{ card: 'atst', damage: 3 }], base: { card: 'kestro-city', damage: 5 } },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.peltaReliefFrigate);
            expect(context.player1).toBeAbleToSelectExactly([context.peltaReliefFrigate, context.atst]);
            context.player1.clickCard(context.atst);
            expect(context.player1).toBeAbleToSelectExactly([context.p1Base, context.player3.base]);
            context.player1.clickCard(context.player3.base);
            expect(context.atst.damage).toBe(1);
            expect(context.player3.base.damage).toBe(3);
            expect(context.p1Base.damage).toBe(5);
            expect(context.player2).toBeActivePlayer();
        });

        it('counts and offers the teammate\'s units for "any number of friendly units" (The Marauder, A New Home)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: 'hera-syndulla#spectre-two',
                    hand: ['the-marauder#a-new-home'],
                    groundArena: ['battlefield-marine'],
                    resources: 5,
                    hasInitiative: true
                },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            // it costs 7, so with 5 resources both friendly units are needed, the teammate's too
            expect(context.theMarauder).toHaveAvailableActionWhenClickedBy(context.player1);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.atst]);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.atst);
            context.player1.clickDone();
            expect(context.theMarauder).toBeInZone('spaceArena', context.player1);
            expect(context.player1.exhaustedResourceCount).toBe(5);
            expect(context.battlefieldMarine.damage).toBe(1);
            expect(context.atst.damage).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });

        it('lets the player pay by exhausting the teammate\'s Droids, but not the enemies\' (Vuutun Palaa)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: 'nute-gunray#vindictive-viceroy',
                    hand: ['pyke-sentinel'],
                    spaceArena: ['vuutun-palaa#droid-control-ship'],
                    resources: 0,
                    hasInitiative: true
                },
                player2: { groundArena: ['generals-guardian'] },
                player3: { groundArena: ['battle-droid', 'separatist-commando', 'wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.pykeSentinel);
            context.player1.clickPrompt('Pay cost by exhausting units');
            expect(context.player1).toBeAbleToSelectExactly([context.battleDroid, context.separatistCommando]);
            context.player1.clickCard(context.battleDroid);
            context.player1.clickCard(context.separatistCommando);
            context.player1.clickDone();
            expect(context.pykeSentinel).toBeInZone('groundArena', context.player1);
            expect(context.battleDroid.exhausted).toBeTrue();
            expect(context.separatistCommando.exhausted).toBeTrue();
            expect(context.player2).toBeActivePlayer();
        });

        it('combines Exploit, only with the player\'s own units, with exhausting the teammate\'s Droids (Vuutun Palaa)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: {
                    leader: 'nute-gunray#vindictive-viceroy',
                    hand: ['droideka-security'],
                    spaceArena: ['vuutun-palaa#droid-control-ship'],
                    groundArena: ['pyke-sentinel'],
                    resources: 1,
                    hasInitiative: true
                },
                player3: { groundArena: ['battle-droid', 'separatist-commando', 'generals-guardian'] },
            });
            const { context } = contextRef;

            // it costs 6: 2 less for Pyke Sentinel, 3 Droids and 1 resource. Without Vuutun Palaa the Droids can't pay
            context.player1.clickCard(context.droidekaSecurity);
            context.player1.clickPrompt('Trigger Exploit');
            context.player1.clickCard(context.pykeSentinel);
            context.player1.clickDone();
            expect(context.player1).toBeAbleToSelectExactly([context.battleDroid, context.separatistCommando, context.generalsGuardian]);
            context.player1.clickCard(context.battleDroid);
            context.player1.clickCard(context.separatistCommando);
            context.player1.clickCard(context.generalsGuardian);
            context.player1.clickDone();
            expect(context.pykeSentinel).toBeInZone('discard');
            expect(context.droidekaSecurity).toBeInZone('groundArena', context.player1);
            expect(context.player1.exhaustedResourceCount).toBe(1);
            expect(context.vuutunPalaa).toBeInZone('spaceArena', context.player1);
        });
    });
});
