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

        describe('the teammate is included in', function () {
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
    });
});
