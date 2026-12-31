// 2v2 Twin Suns (RULES.md T4 and T6): "a resource you control" and "your resources" are the player's own, never the
// teammate's, while "each player", "another player", "a deck" and "any player" take the teammate in. player1 and player3
// play player2 and player4.
describe('2v2 Twin Suns: what is yours alone, and what is every player\'s', function () {
    integration(function (contextRef) {
        describe('a choice from your own resources offers none of the teammate\'s:', function () {
            it('"a resource you control" (Frontier Trader)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['frontier-trader'], resources: ['wampa', 'atst', 'atst', 'atst', 'atst', 'atst'], hasInitiative: true },
                    player3: { resources: ['battlefield-marine', 'pyke-sentinel'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.frontierTrader);
                expect(context.player1).toBeAbleToSelectExactly(context.player1.resources);
                context.player1.clickCard(context.wampa);
                expect(context.wampa).toBeInZone('hand', context.player1);
                context.player1.clickPrompt('Trigger');
                expect(context.player1.resources.length).toBe(6);
            });

            it('"a resource you control" on a leader (Hunter, Outcast Sergeant)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'hunter#outcast-sergeant', resources: ['wampa', 'atst'], hasInitiative: true },
                    player3: { resources: ['battlefield-marine'], groundArena: ['chewbacca#loyal-companion'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.hunter);
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
                context.player1.clickCard(context.wampa);

                // both opponents are shown it
                context.player2.clickDone();
                context.player4.clickDone();
                expect(context.wampa).toBeInZone('resource', context.player1);
                expect(context.player2).toBeActivePlayer();
            });

            it('"defeat a resource you control" in the next action phase (Han Solo, Audacious Smuggler)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'han-solo#audacious-smuggler', hand: ['wampa'], resources: ['atst'], hasInitiative: true },
                    player3: { resources: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.hanSolo);
                context.player1.clickCard(context.wampa);
                context.moveToNextActionPhase();

                expect(context.player1).toHavePrompt('Choose a resource to defeat');
                expect(context.player1).toBeAbleToSelectExactly([context.atst, context.wampa]);
                context.player1.clickCard(context.wampa);
                expect(context.wampa).toBeInZone('discard', context.player1);
            });

            it('"any number of resources you control" (Endless Legions)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['endless-legions'], leader: 'grand-moff-tarkin#oversector-governor', base: 'echo-base', resources: 20, hasInitiative: true },
                    player3: { resources: ['battlefield-marine', 'wampa'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.endlessLegions);
                expect(context.player1).toBeAbleToSelectExactly(context.player1.resources);
                context.player1.clickPrompt('Choose nothing');
                expect(context.player2).toBeActivePlayer();
            });

            it('"play a card with Plot from your resources" (When Has Become Now)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['when-has-become-now'], resources: ['armor-of-fortune', ...Array(12).fill('atst')], groundArena: ['wampa'], hasInitiative: true },
                    player3: { resources: ['dogmatic-shock-squad'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.whenHasBecomeNow);
                expect(context.player1).toBeAbleToSelectExactly([context.armorOfFortune]);
                context.player1.clickCard(context.armorOfFortune);
                context.player1.clickCard(context.wampa);
                expect(context.wampa).toHaveExactUpgradeNames(['armor-of-fortune']);
            });

            it('"play an upgrade from your resources on a friendly unit" (The Armorer, Steel Shapes Us)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: { card: 'the-armorer#steel-shapes-us', deployed: true }, resources: ['protector', 'atst', 'atst', 'atst', 'atst'], hasInitiative: true },
                    player3: { resources: ['resilient'], groundArena: ['wampa'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.theArmorer);
                context.player1.clickCard(context.p2Base);
                expect(context.player1).toBeAbleToSelectExactly([context.protector]);
                context.player1.clickCard(context.protector);

                // the teammate's unit is friendly
                expect(context.player1).toBeAbleToSelectExactly([context.theArmorer, context.wampa]);
                context.player1.clickCard(context.wampa);
                expect(context.wampa).toHaveExactUpgradeNames(['protector']);
            });

            it('"play a Villainy unit from your resources" (Osha, Haunted by Her Past)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: { card: 'osha#haunted-by-her-past', deployed: true }, resources: ['underworld-thug', 'mandalorian-super-commandos', 'atst', 'atst'], hasInitiative: true },
                    player3: { resources: ['death-trooper', 'cell-block-guard'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.osha);
                context.player1.clickPrompt('Play a Villainy unit from your resources, ignoring its Villainy aspect penalties');
                expect(context.player1).not.toBeAbleToSelect(context.deathTrooper);
                expect(context.player1).not.toBeAbleToSelect(context.cellBlockGuard);
                context.player1.clickCard(context.mandalorianSuperCommandos);
                expect(context.mandalorianSuperCommandos).toBeInZone('groundArena', context.player1);
            });

            it('"play a card using Smuggle" and "a resource you own and control" (Lando Calrissian, With Impeccable Taste)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'lando-calrissian#with-impeccable-taste', resources: ['zorii-bliss#valiant-smuggler', ...Array(9).fill('atst')], hasInitiative: true },
                    player3: { resources: ['collections-starhopper', 'reckless-gunslinger'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.landoCalrissian);
                context.player1.clickPrompt('Play a card using Smuggle. It costs 2 resources less. Defeat a resource you own and control.');
                expect(context.player1).toBeAbleToSelectExactly([context.zoriiBliss]);
                context.player1.clickCard(context.zoriiBliss);

                expect(context.zoriiBliss).toBeInZone('groundArena', context.player1);
                expect(context.player1).toBeAbleToSelectExactly(context.player1.resources);
                context.player1.clickCard(context.player1.resources[0]);
                expect(context.player1.resources.length).toBe(9);
            });
        });

        it('gives its bonus only to a unit you control, when it must be "the only unit you control in its arena" (Baylan Skoll, Power Beyond Dream)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { leader: 'baylan-skoll#power-beyond-dream', groundArena: ['wampa'], hasInitiative: true },
                player3: { spaceArena: ['alliance-xwing'], groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;

            // player1 has no unit in space, but the teammate's unit there isn't one player1 controls
            context.player1.clickCard(context.baylanSkoll);
            context.player1.clickPrompt('Give a friendly unit +2/+2 for this phase');
            expect(context.player1).toBeAbleToSelectExactly([context.wampa]);
            context.player1.clickCard(context.wampa);
            expect(context.wampa.getPower()).toBe(6);
        });

        it('attacks only with a unit you control, though the teammate\'s count as friendly units that entered play (Padmé Amidala, Follow My Lead)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { leader: 'padme-amidala#follow-my-lead', hand: ['wampa'], hasInitiative: true },
                player2: { groundArena: ['atst'] },
                player3: { hand: ['battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player2.claimInitiative();
            context.player3.clickCard(context.battlefieldMarine);
            context.player4.clickPrompt('Claim Blast');

            context.player1.clickCard(context.padmeAmidala);
            context.player1.clickPrompt('Attack with a friendly unit that entered play this phase even if it\'s exhausted. It can\'t attack bases for this attack');
            expect(context.player1).toBeAbleToSelectExactly([context.wampa]);
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.atst);
            expect(context.atst.damage).toBe(4);
        });

        it('makes each enemy\'s controller choose among their own units only (The Eye of Aldhani)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['the-eye-of-aldhani'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['battlefield-marine'] },
                player4: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.theEyeOfAldhani);
            context.moveToNextActionPhase();

            expect(context.player2).toBeAbleToSelectExactly([context.wampa]);
            context.player2.clickCard(context.wampa);
            context.player2.clickDone();
            expect(context.player4).toBeAbleToSelectExactly([context.atst]);
            context.player4.clickPrompt('Choose nothing');

            expect(context.wampa.exhausted).toBeFalse();
            expect(context.player2.exhaustedResourceCount).toBe(1);
            expect(context.atst.exhausted).toBeTrue();
            expect(context.battlefieldMarine.exhausted).toBeFalse();
        });

        it('returns "3 friendly resources", the teammate\'s too, to their owners\' hands (Lando Calrissian, Check This Out)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['lando-calrissian#check-this-out'], leader: 'fennec-shand#honoring-the-deal', base: 'jabbas-palace', resources: ['atst'], credits: 2, hasInitiative: true },
                player3: { resources: ['battlefield-marine', 'pyke-sentinel'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.landoCalrissian);
            context.player1.clickPrompt('Use 2 Credits');
            expect(context.player1).toBeAbleToSelectExactly([context.atst, context.battlefieldMarine, context.pykeSentinel]);
            context.player1.clickCard(context.atst);
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.pykeSentinel);
            context.player1.clickDone();

            expect(context.battlefieldMarine).toBeInZone('hand', context.player3);
            expect(context.pykeSentinel).toBeInZone('hand', context.player3);
            expect(context.atst).toBeInZone('hand', context.player1);

            // the cards to resource come from the player's own hand
            expect(context.player1).toBeAbleToSelectExactly([context.atst]);
            context.player1.clickPrompt('Choose nothing');
        });

        describe('"you control" leaves the teammate\'s units out:', function () {
            it('"each leader unit you control" gets +0/+1 (Pau City)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { base: 'pau-city', leader: { card: 'luke-skywalker#faithful-friend', deployed: true }, hasInitiative: true },
                    player3: { leader: { card: 'chewbacca#walking-carpet', deployed: true } },
                });
                const { context } = contextRef;

                expect(context.lukeSkywalker.getHp()).toBe(8);
                expect(context.chewbacca.getHp()).toBe(9);
            });

            it('"each leader unit you control" gets +1/+0 (Petranaki Arena)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { base: 'petranaki-arena', leader: { card: 'luke-skywalker#faithful-friend', deployed: true }, hasInitiative: true },
                    player3: { leader: { card: 'chewbacca#walking-carpet', deployed: true } },
                });
                const { context } = contextRef;

                expect(context.lukeSkywalker.getPower()).toBe(5);
                expect(context.chewbacca.getPower()).toBe(2);
            });

            it('"each arena in which you control the most units" needs more than the teammate has too (Crix Madine)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        leader: 'luke-skywalker#faithful-friend',
                        base: 'echo-base',
                        hand: ['crix-madine#strike-team-strategist', 'consular-security-force'],
                        spaceArena: ['alliance-xwing'],
                        hasInitiative: true,
                    },
                    player3: { groundArena: ['wampa', 'pyke-sentinel'] },
                });
                const { context } = contextRef;

                // the most units in the space arena, but not in the ground arena: Crix Madine alone against the teammate's 2
                context.player1.clickCard(context.crixMadine);
                expect(context.player1).toHavePrompt('Play a Heroism unit from your hand. It costs 2 resources less.');
                context.player1.clickCard(context.consularSecurityForce);
                expect(context.player1.exhaustedResourceCount).toBe(5);
            });
        });

        describe('"friendly" takes the teammate\'s units in, also for an effect on how units enter play:', function () {
            it('"friendly units enter play ready" (Ritual Dragon)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['ritual-dragon'], base: 'dune-sea' },
                    player2: { hand: ['atst'], hasInitiative: true },
                    player3: { hand: ['wampa'] },
                });
                const { context } = contextRef;

                context.player2.clickCard(context.atst);
                expect(context.atst.exhausted).toBeTrue();
                context.player3.clickCard(context.wampa);
                expect(context.wampa.exhausted).toBeFalse();
            });

            it('"friendly units that are rescued enter play ready" (DJ, Need a Lift?)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: { card: 'dj#need-a-lift', deployed: true } },
                    player2: { hand: ['discerning-veteran'], hasInitiative: true },
                    player3: { hand: ['waylay'], groundArena: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player2.clickCard(context.discerningVeteran);
                context.player2.clickCard(context.battlefieldMarine);
                expect(context.battlefieldMarine).toBeCapturedBy(context.discerningVeteran);

                context.player3.clickCard(context.waylay);
                context.player3.clickCard(context.discerningVeteran);
                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player3);
                expect(context.battlefieldMarine.exhausted).toBeFalse();
            });
        });

        describe('the teammate is included in', function () {
            it('"choose a player" (Mission Briefing)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['mission-briefing'], hasInitiative: true },
                    player3: { hand: [], deck: ['wampa', 'atst', 'battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.missionBriefing);
                expect(context.player1).toHaveEnabledPromptButtons(['You', 'Opponent: player2', 'Teammate: player3', 'Opponent: player4']);
                context.player1.clickPrompt('Teammate: player3');

                expect(context.player3.handSize).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });

            it('the chosen opponent may play a unit "from its owner\'s discard pile", their teammate\'s too (Stolen AT-Hauler)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['takedown'], hasInitiative: true },
                    player2: { spaceArena: [{ card: 'stolen-athauler', owner: 'player3' }] },
                    player4: { groundArena: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.takedown);
                context.player1.clickCard(context.stolenAthauler);
                context.player2.clickPrompt('player1');
                expect(context.stolenAthauler).toBeInZone('discard', context.player3);

                context.player2.claimInitiative();
                context.player3.clickPrompt('Claim Blast');
                context.player4.clickCard(context.battlefieldMarine);
                context.player4.clickCard(context.p1Base);

                const readyResources = context.player1.readyResourceCount;
                context.player1.clickCard(context.stolenAthauler);
                expect(context.stolenAthauler).toBeInZone('spaceArena', context.player1);
                expect(context.player1.readyResourceCount).toBe(readyResources);
            });

            it('the owner of a returned unit may play it for free (A New Adventure)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['a-new-adventure'], hasInitiative: true },
                    player3: { groundArena: [{ card: 'battlefield-marine', damage: 2 }], resources: 0 },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.aNewAdventure);
                context.player1.clickCard(context.battlefieldMarine);
                expect(context.battlefieldMarine).toBeInZone('hand', context.player3);
                expect(context.player3).toHavePassAbilityPrompt('Play Battlefield Marine for free');
                context.player3.clickPrompt('Trigger');
                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player3);
                expect(context.battlefieldMarine.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('"a player chooses a non-leader unit they control" (Mysterious Disappearance)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['mysterious-disappearance'], groundArena: ['wampa'], hasInitiative: true },
                    player2: { groundArena: ['pyke-sentinel'] },
                    player3: { groundArena: ['battlefield-marine', 'atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.mysteriousDisappearance);
                context.player1.clickPrompt('Teammate: player3');
                expect(context.player3).toHavePrompt('Choose a non-leader unit. Your teammate may defeat it.');
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.atst]);
                context.player3.clickCard(context.battlefieldMarine);

                expect(context.player1).toHavePassAbilityPrompt('Defeat Battlefield Marine');
                context.player1.clickPrompt('Trigger');
                expect(context.battlefieldMarine).toBeInZone('discard', context.player3);
                expect(context.player3.findCardsByName('beast').length).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });

            it('"deal indirect damage to a player" (Torpedo Barrage)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['torpedo-barrage'], hasInitiative: true },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.torpedoBarrage);
                expect(context.player1).toHaveEnabledPromptButtons([
                    'Deal indirect damage to yourself',
                    'Deal indirect damage to opponent: player2',
                    'Deal indirect damage to teammate: player3',
                    'Deal indirect damage to opponent: player4',
                ]);
                context.player1.clickPrompt('Deal indirect damage to teammate: player3');
                expect(context.p3Base.damage).toBe(5);
            });

            it('"a player", but not "opponents", for a teammate dealt indirect damage (Devastator, Hunting the Rebellion; Hunting Aggressor)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['torpedo-barrage'], spaceArena: ['devastator#hunting-the-rebellion', 'hunting-aggressor'], hasInitiative: true },
                    player3: { groundArena: ['wampa'] },
                });
                const { context } = contextRef;

                // the teammate assigns it, and it is not increased
                context.player1.clickCard(context.torpedoBarrage);
                context.player1.clickPrompt('Deal indirect damage to teammate: player3');
                expect(context.player3).toBeAbleToSelectExactly([context.wampa, context.p3Base]);
                context.player3.setDistributeIndirectDamagePromptState(new Map([
                    [context.wampa, 2],
                    [context.p3Base, 3],
                ]));
                expect(context.wampa.damage).toBe(2);
                expect(context.p3Base.damage).toBe(3);
            });

            it('"any number of players" (Yoda, Old Master)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['vanquish'], groundArena: ['yoda#old-master'], deck: ['wampa'], hasInitiative: true },
                    player3: { hand: [], deck: ['atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.vanquish);
                context.player1.clickCard(context.yoda);
                expect(context.player1).toHaveEnabledPromptButtons(['You', 'Opponent: player2', 'Teammate: player3', 'Opponent: player4']);
                context.player1.clickPrompt('You');
                context.player1.clickPrompt('Teammate: player3');
                context.player1.clickDone();

                expect(context.wampa).toBeInZone('hand', context.player1);
                expect(context.atst).toBeInZone('hand', context.player3);
                expect(context.player2.handSize).toBe(0);
                expect(context.player4.handSize).toBe(0);
            });

            it('"ready a resource", any player\'s (Emperor\'s Messenger)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['emperors-messenger'], hasInitiative: true },
                    player3: { resources: { readyCount: 1, exhaustedCount: 3 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.emperorsMessenger);
                context.player1.clickCard(context.p2Base);
                context.player1.clickPrompt('Teammate: player3');
                expect(context.player3.readyResourceCount).toBe(2);
            });

            it('"a ready non-leader unit controlled by each player" (Impropriety Among Thieves)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['impropriety-among-thieves'], groundArena: ['battlefield-marine'], hasInitiative: true },
                    player2: { groundArena: ['wampa'] },
                    player3: { groundArena: ['atst', 'pyke-sentinel'] },
                    player4: { groundArena: ['frontier-atrt'] },
                });
                const { context } = contextRef;

                // your own first, not the teammate's
                context.player1.clickCard(context.improprietyAmongThieves);
                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
                context.player1.clickCard(context.battlefieldMarine);

                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst, context.pykeSentinel, context.frontierAtrt]);
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.frontierAtrt);
                context.player1.clickDone();

                // each player takes the chosen unit of the player to their right (the previous player in turn order)
                expect(context.battlefieldMarine.controller).toBe(context.player2Object);
                expect(context.wampa.controller).toBe(context.player3Object);
                expect(context.atst.controller).toBe(context.player4Object);
                expect(context.frontierAtrt.controller).toBe(context.player1Object);
                expect(context.pykeSentinel.controller).toBe(context.player3Object);
            });

            it('"another player" (Blade Squadron B-Wing)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['blade-squadron-bwing'], groundArena: ['consular-security-force'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'wampa', exhausted: true }] },
                    player3: { groundArena: [{ card: 'atst', exhausted: true }, { card: 'battlefield-marine', exhausted: true }, { card: 'pyke-sentinel', exhausted: true }] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.bladeSquadronBwing);
                context.player1.clickCard(context.consularSecurityForce);
                expect(context.consularSecurityForce).toHaveExactUpgradeNames(['shield']);
            });

            it('"each player\'s base" (The Chaos of War)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['the-chaos-of-war', 'wampa'], hasInitiative: true },
                    player2: { hand: ['atst', 'atst'] },
                    player3: { hand: ['atst', 'atst', 'atst'] },
                    player4: { hand: [] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.theChaosOfWar);

                expect(context.p1Base.damage).toBe(1);
                expect(context.p2Base.damage).toBe(2);
                expect(context.p3Base.damage).toBe(3);
                expect(context.p4Base.damage).toBe(0);
            });

            it('"each player defeats a resource they control" (Guerilla Insurgency)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['guerilla-insurgency'], resources: 10, hasInitiative: true },
                    player2: { resources: ['wampa', 'atst'] },
                    player3: { resources: ['battlefield-marine', 'pyke-sentinel'] },
                    player4: { resources: ['cartel-spacer'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.guerillaInsurgency);
                expect(context.player1).toBeAbleToSelectExactly(context.player1.resources);
                context.player1.clickCard(context.player1.resources[0]);
                expect(context.player2).toBeAbleToSelectExactly([context.wampa, context.atst]);
                context.player2.clickCard(context.wampa);
                expect(context.player3).toBeAbleToSelectExactly([context.battlefieldMarine, context.pykeSentinel]);
                context.player3.clickCard(context.pykeSentinel);
                context.player4.clickCard(context.cartelSpacer);

                expect(context.player1.resources.length).toBe(9);
                expect(context.wampa).toBeInZone('discard', context.player2);
                expect(context.pykeSentinel).toBeInZone('discard', context.player3);
                expect(context.cartelSpacer).toBeInZone('discard', context.player4);
            });

            it('"each player\'s deck" (Grand Admiral Thrawn, Patient and Insightful)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'grand-admiral-thrawn#patient-and-insightful', deck: Array(5).fill('takedown'), hasInitiative: true },
                    player2: { deck: Array(5).fill('wampa') },
                    player3: { deck: Array(5).fill('atst') },
                    player4: { deck: Array(5).fill('battlefield-marine') },
                    phaseTransitionHandler: (phase) => {
                        if (phase === 'action') {
                            contextRef.context.player1.clickDone();
                        }
                    }
                });
                const { context } = contextRef;

                context.moveToRegroupPhase();
                for (const player of [context.player1, context.player2, context.player3, context.player4]) {
                    player.clickDone();
                }

                expect(context.player1).toHaveExactViewableDisplayPromptCards([
                    { card: context.player1.deck[0], displayText: 'Yourself' },
                    { card: context.player2.deck[0], displayText: 'player2' },
                    { card: context.player3.deck[0], displayText: 'player3' },
                    { card: context.player4.deck[0], displayText: 'player4' },
                ]);
                context.player1.clickDone();
                expect(context.player1).toBeActivePlayer();
            });

            it('"a deck" (Lando Calrissian, Full Sabacc)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'lando-calrissian#full-sabacc', hasInitiative: true },
                    player3: { deck: ['wampa', 'atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.landoCalrissian);
                context.player1.clickPrompt('Choose an Aspect, then discard the top card from a deck');
                context.player1.clickPrompt('Aggression');
                expect(context.player1).toHaveExactPromptButtons(['Your deck', 'player2\'s deck', 'player3\'s deck', 'player4\'s deck', 'Cancel']);
                context.player1.clickPrompt('player3\'s deck');

                expect(context.wampa).toBeInZone('discard', context.player3);
                expect(context.player1.credits).toBe(1);
            });

            it('"units you own but don\'t control" (Tobias Beckett, People Are Predictable)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'tobias-beckett#people-are-predictable', groundArena: ['pyke-sentinel'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'wampa', owner: 'player1' }, 'frontier-atrt'] },
                    player3: { groundArena: [{ card: 'battlefield-marine', owner: 'player1' }, 'atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.tobiasBeckett);
                context.player1.clickPrompt('Deploy Tobias Beckett');
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.battlefieldMarine]);
                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickPrompt('Done');

                expect(context.wampa).toBeInZone('discard', context.player1);
                expect(context.battlefieldMarine).toBeInZone('discard', context.player1);
                expect(context.player1.credits).toBe(2);
            });
        });

        it('"your base" is never the teammate\'s (Enoch, Solemn Servant)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['enoch#solemn-servant'] },
                player2: { hand: ['vanquish'], hasInitiative: true },
                player3: {},
            });
            const { context } = contextRef;

            context.player2.clickCard(context.vanquish);
            context.player2.clickCard(context.enoch);
            expect(context.player1).toBeAbleToSelectExactly([context.p1Base]);
            context.player1.setDistributeDamagePromptState(new Map([[context.p1Base, 2]]));
            expect(context.p1Base.damage).toBe(2);
        });

        it('"units you control" are counted and changed without the teammate\'s (Obi-Wan Kenobi, Protector of Felucia)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['obiwan-kenobi#protector-of-felucia', 'battlefield-marine', 'wampa', 'porg', 'atst', 'pyke-sentinel', 'death-trooper'], hasInitiative: true },
                player3: { groundArena: ['vanguard-infantry'] },
            });
            const { context } = contextRef;

            expect(context.battlefieldMarine.getPower()).toBe(7);
            expect(context.battlefieldMarine.getHp()).toBe(7);
            expect(context.vanguardInfantry.getPower()).toBe(1);
            expect(context.vanguardInfantry.getHp()).toBe(2);
        });

        it('creates tokens for the player of the event, though the teammate\'s unit captures (Prisoner of War)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['prisoner-of-war'], hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.prisonerOfWar);
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.battlefieldMarine);

            expect(context.battlefieldMarine).toBeCapturedBy(context.wampa);
            expect(context.player1.findCardsByName('battle-droid').length).toBe(2);
            expect(context.player3.findCardsByName('battle-droid').length).toBe(0);
        });

        it('offers only the player\'s own copies for the uniqueness rule, while the teammate has one too', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { hand: ['synara-san#loyal-to-kragan'], groundArena: ['synara-san#loyal-to-kragan'], hasInitiative: true },
                player3: { groundArena: ['synara-san#loyal-to-kragan'] },
            });
            const { context } = contextRef;
            const inPlay = context.player1.findCardByName('synara-san#loyal-to-kragan', 'groundArena');
            const played = context.player1.findCardByName('synara-san#loyal-to-kragan', 'hand');
            const teammates = context.player3.findCardByName('synara-san#loyal-to-kragan', 'groundArena');

            context.player1.clickCard(played);
            expect(context.player1).toHavePrompt('Choose which copy of Synara San, Loyal to Kragan to defeat');
            expect(context.player1).toBeAbleToSelectExactly([inPlay, played]);
            context.player1.clickCard(played);
            expect(played).toBeInZone('discard');
            expect(inPlay).toBeInZone('groundArena');
            expect(teammates).toBeInZone('groundArena');
            expect(context.player2).toBeActivePlayer();
        });

        describe('exchanging control with a teammate\'s unit gives the enemy unit to the teammate (upstream ruling R22):', function () {
            it('Choose Sides', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['choose-sides'], groundArena: ['pyke-sentinel'], hasInitiative: true },
                    player3: { groundArena: ['battlefield-marine'] },
                    player4: { groundArena: ['wampa'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.chooseSides);
                expect(context.player1).toBeAbleToSelectExactly([context.pykeSentinel, context.battlefieldMarine]);
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.wampa);

                expect(context.battlefieldMarine).toBeInZone('groundArena', context.player4);
                expect(context.wampa).toBeInZone('groundArena', context.player3);
                expect(context.player2).toBeActivePlayer();
            });

            it('Double-Cross, with the Credit tokens for whoever takes the unit that costs less', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['doublecross'], hasInitiative: true },
                    player3: { groundArena: ['atst'] },
                    player4: { groundArena: ['wampa'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.doublecross);
                context.player1.clickCard(context.atst);
                context.player1.clickCard(context.wampa);

                expect(context.atst).toBeInZone('groundArena', context.player4);
                expect(context.wampa).toBeInZone('groundArena', context.player3);
                expect(context.player3.credits).toBe(2);
                expect(context.player1.credits).toBe(0);
                expect(context.player4.credits).toBe(0);
            });
        });

        it('an attacking player attaches Death Star Plans to a unit of their own, not to a teammate\'s', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: ['atst', 'pyke-sentinel'], hasInitiative: true },
                player2: { groundArena: [{ card: 'wampa', upgrades: ['death-star-plans'] }] },
                player3: { groundArena: ['battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.atst);
            context.player1.clickCard(context.wampa);
            expect(context.player1).toBeAbleToSelectExactly([context.atst, context.pykeSentinel]);
            context.player1.clickCard(context.pykeSentinel);
            expect(context.pykeSentinel).toHaveExactUpgradeNames(['death-star-plans']);
        });

        it('counts a teammate\'s damaged units among "each damaged unit" (War Juggernaut)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                teams: true,
                player1: { groundArena: [{ card: 'war-juggernaut', damage: 1 }], hasInitiative: true },
                player2: { groundArena: [{ card: 'wampa', damage: 1 }] },
                player3: { groundArena: [{ card: 'battlefield-marine', damage: 1 }, 'pyke-sentinel'] },
            });
            const { context } = contextRef;

            expect(context.warJuggernaut.getPower()).toBe(6);
        });
    });
});
