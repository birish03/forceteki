// 2v2 Twin Suns (RULES.md T4, rulings R21, R23 and R46): the teammate's resources and Credit tokens are friendly too. An effect
// on "a friendly resource" or "a friendly Credit token" asks whose, unless there is only one way to do it. player1 and player3
// play player2 and player4.
describe('2v2 Twin Suns: friendly resources and Credit tokens', function () {
    integration(function (contextRef) {
        describe('the player chooses whose resources an effect takes:', function () {
            it('"ready a friendly resource" (Lakeside Shaaks)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['lakeside-shaaks'], resources: 8, hasInitiative: true },
                    player3: { resources: { readyCount: 1, exhaustedCount: 2 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.lakesideShaaks);
                const paid = context.player1.exhaustedResourceCount;

                expect(context.player1).toHavePrompt('Choose whose resources to ready');
                expect(context.player1).toHaveExactPromptButtons(['Ready 1 of your resources', 'Ready 1 of player3\'s resources']);
                context.player1.clickPrompt('Ready 1 of player3\'s resources');

                expect(context.player1.exhaustedResourceCount).toBe(paid);
                expect(context.player3.exhaustedResourceCount).toBe(1);
                expect(context.getChatLogs(1)).toEqual(['player1 uses Lakeside Shaaks to ready 1 of player3\'s resources']);
                expect(context.player2).toBeActivePlayer();
            });

            it('no question when only one of the two has any to ready (Lakeside Shaaks)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['lakeside-shaaks'], resources: 8, hasInitiative: true },
                    player3: { resources: { readyCount: 3, exhaustedCount: 0 } },
                    player4: { resources: { readyCount: 0, exhaustedCount: 3 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.lakesideShaaks);
                expect(context.player1.exhaustedResourceCount).toBeGreaterThan(0);
                expect(context.player3.exhaustedResourceCount).toBe(0);
                expect(context.player4.exhaustedResourceCount).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });

            it('"for each friendly unit that was defeated this phase, ready a friendly resource" (San Hill)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: {
                        groundArena: ['san-hill#chairman-of-the-banking-clan', 'battlefield-marine'],
                        resources: { readyCount: 1, exhaustedCount: 2 },
                        hasInitiative: true
                    },
                    player2: { groundArena: ['consular-security-force'] },
                    player3: { groundArena: ['pyke-sentinel'], resources: { readyCount: 0, exhaustedCount: 2 } },
                });
                const { context } = contextRef;

                // one of each teammate's units is defeated
                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.consularSecurityForce);
                context.player2.clickCard(context.consularSecurityForce);
                context.player2.clickCard(context.pykeSentinel);
                context.player3.claimInitiative();
                context.player4.clickPrompt('Claim Blast');

                context.player1.clickCard(context.sanHill);
                context.player1.clickCard(context.p2Base);
                expect(context.player1).toHaveExactPromptButtons([
                    'Ready 2 of your resources',
                    'Ready 2 of player3\'s resources',
                    'Ready 1 of your and 1 of player3\'s resources',
                ]);
                context.player1.clickPrompt('Ready 1 of your and 1 of player3\'s resources');

                expect(context.player1.exhaustedResourceCount).toBe(1);
                expect(context.player3.exhaustedResourceCount).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });

            it('"for each friendly unit, ready a friendly resource" (Synara San, Harboring a Secret)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['synara-san#harboring-a-secret'], resources: { readyCount: 1, exhaustedCount: 1 }, hasInitiative: true },
                    player3: { groundArena: ['wampa', 'atst'], resources: { readyCount: 0, exhaustedCount: 5 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.synaraSan);
                context.player1.clickCard(context.p2Base);

                // three friendly units, but player1 has a single exhausted resource
                expect(context.player1).toHaveExactPromptButtons([
                    'Ready 3 of player3\'s resources',
                    'Ready 1 of your and 2 of player3\'s resources',
                ]);
                context.player1.clickPrompt('Ready 1 of your and 2 of player3\'s resources');
                expect(context.player1.exhaustedResourceCount).toBe(0);
                expect(context.player3.exhaustedResourceCount).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });

            it('"exhaust a ready friendly resource" (Mandalorian Scout)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['mandalorian-scout'], resources: 2, hasInitiative: true },
                    player2: { groundArena: ['consular-security-force'] },
                    player3: { resources: { readyCount: 1, exhaustedCount: 1 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.mandalorianScout);
                context.player1.clickCard(context.consularSecurityForce);
                expect(context.mandalorianScout).toBeInZone('discard');

                expect(context.player1).toHavePrompt('Choose whose resources to exhaust');
                expect(context.player1).toHaveExactPromptButtons(['Exhaust 1 of your resources', 'Exhaust 1 of player3\'s resources']);
                context.player1.clickPrompt('Exhaust 1 of player3\'s resources');
                expect(context.player1.readyResourceCount).toBe(2);
                expect(context.player3.readyResourceCount).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('"ready 2 friendly resources" for the player who collects the Bounty (Wanted)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['wampa'], resources: { readyCount: 0, exhaustedCount: 2 }, hasInitiative: true },
                    player2: { groundArena: [{ card: 'battlefield-marine', upgrades: ['wanted'] }] },
                    player3: { resources: { readyCount: 0, exhaustedCount: 1 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.wampa);
                context.player1.clickCard(context.battlefieldMarine);
                expect(context.player1).toHaveExactPromptButtons(['Ready 2 of your resources', 'Ready 1 of your and 1 of player3\'s resources']);
                context.player1.clickPrompt('Ready 2 of your resources');
                expect(context.player1.exhaustedResourceCount).toBe(0);
                expect(context.player3.exhaustedResourceCount).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });

            it('"you may ready 2 resources", which may be the teammate\'s (Boba Fett, Compensated If He Dies)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['boba-fett#compensated-if-he-dies'], resources: { readyCount: 0, exhaustedCount: 2 }, hasInitiative: true },
                    player2: { groundArena: ['battlefield-marine'] },
                    player3: { resources: { readyCount: 0, exhaustedCount: 2 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.bobaFett);
                context.player1.clickCard(context.battlefieldMarine);
                expect(context.player1).toHavePassAbilityPrompt('Ready 2 resources');
                context.player1.clickPrompt('Trigger');
                context.player1.clickPrompt('Ready 2 of player3\'s resources');
                expect(context.player1.exhaustedResourceCount).toBe(2);
                expect(context.player3.exhaustedResourceCount).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('"ready a resource or exhaust a unit" (Leia Organa, Defiant Princess)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['leia-organa#defiant-princess'], resources: 6, hasInitiative: true },
                    player3: { resources: { readyCount: 0, exhaustedCount: 2 } },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.leiaOrgana);
                context.player1.clickPrompt('Ready a friendly resource');
                context.player1.clickPrompt('Ready 1 of player3\'s resources');
                expect(context.player3.exhaustedResourceCount).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });
        });

        describe('the teammate\'s Credit tokens are friendly:', function () {
            it('they count for "the number of friendly Credit tokens" (Backed by the Hutts)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hand: ['backed-by-the-hutts'], hasInitiative: true },
                    player2: { groundArena: ['wampa'], credits: 1 },
                    player3: { credits: 2 },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.backedByTheHutts);
                context.player1.clickPrompt('Trigger');
                context.player1.clickCard(context.wampa);

                // the one just created and player3's two
                expect(context.wampa.damage).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });

            it('"any number" of them can be defeated, a number for each of the two players (Cad Bane, Now It\'s My Turn)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['cad-bane#now-its-my-turn'], credits: 2, hasInitiative: true },
                    player2: { credits: 4 },
                    player3: { credits: 3 },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.cadBane);
                context.player1.clickCard(context.p2Base);
                expect(context.player1).toHavePrompt('Defeat any number of your Credit tokens');
                expect(context.player1).toHaveNumericPromptRange(0, 2);
                context.player1.chooseListOption('1');
                expect(context.player1).toHavePrompt('Defeat any number of player3\'s Credit tokens');
                expect(context.player1).toHaveNumericPromptRange(0, 3);
                context.player1.chooseListOption('3');

                expect(context.cadBane).toHaveExactUpgradeNames(['experience', 'experience', 'experience', 'experience']);
                expect(context.player1.credits).toBe(1);
                expect(context.player3.credits).toBe(0);
                expect(context.player2.credits).toBe(4);
                expect(context.player2).toBeActivePlayer();
            });

            it('only the teammate\'s can be defeated when the player has none (Cad Bane, Now It\'s My Turn)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { groundArena: ['cad-bane#now-its-my-turn'], hasInitiative: true },
                    player3: { credits: 1 },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.cadBane);
                context.player1.clickCard(context.p2Base);
                expect(context.player1).toHavePrompt('Defeat any number of player3\'s Credit tokens');
                context.player1.chooseListOption('0');
                expect(context.cadBane.isUpgraded()).toBeFalse();
                expect(context.player3.credits).toBe(1);
                expect(context.player2).toBeActivePlayer();
            });

            it('"you may defeat a friendly Credit token" (Lando Calrissian, Full Sabacc)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { leader: 'lando-calrissian#full-sabacc', credits: 1, hasInitiative: true },
                    player3: { credits: 1 },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.landoCalrissian);
                context.player1.clickPrompt('Deploy Lando Calrissian');
                context.player1.clickPrompt('Trigger');
                expect(context.player1).toHaveExactPromptButtons(['Defeat 1 of your Credit tokens', 'Defeat 1 of player3\'s Credit tokens']);
                context.player1.clickPrompt('Defeat 1 of player3\'s Credit tokens');

                expect(context.player1.credits).toBe(4);
                expect(context.player3.credits).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('one can be the cost of an action, never an enemy\'s (Hunter for Hire)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    teams: true,
                    player1: { hasInitiative: true },
                    player2: { groundArena: ['hunter-for-hire'], credits: 1 },
                    player3: { credits: 1 },
                });
                const { context } = contextRef;
                const teammatesCredit = context.player3.findCardByName('credit');

                context.player1.clickCard(context.hunterForHire);
                expect(context.player1).toBeAbleToSelectExactly([teammatesCredit]);
                context.player1.clickCard(teammatesCredit);

                expect(context.player3.credits).toBe(0);
                expect(context.hunterForHire).toBeInZone('groundArena', context.player1);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
