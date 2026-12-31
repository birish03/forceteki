// Constant abilities and trigger conditions that compare with "an opponent", and "each opponent" effects, in
// three-player games. Before the sweep each of these read a single opponent and stopped the game.
describe('Twin Suns card sweep: conditions and each opponent', function () {
    integration(function (contextRef) {
        it('Corrupt Politician has Sentinel while its controller has more units than any one opponent', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['corrupt-politician', 'battlefield-marine'], hasInitiative: true },
                player2: { groundArena: ['wampa', 'atst', 'pyke-sentinel'] },
                player3: { groundArena: ['consular-security-force'] },
            });
            const { context } = contextRef;

            expect(context.corruptPolitician.hasSentinel()).toBeTrue();
        });

        it('Duchess\'s Champion needs one opponent with 3 or more units, not 3 across opponents', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['duchesss-champion'], hasInitiative: true },
                player2: { groundArena: ['wampa', 'atst'] },
                player3: { groundArena: ['consular-security-force'] },
            });
            const { context } = contextRef;

            expect(context.duchesssChampion.hasSentinel()).toBeFalse();
        });

        it('Kazuda Xiono gets +2/+0 while one opponent has more resources', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['kazuda-xiono#im-not-a-spy'], resources: 3, hasInitiative: true },
                player2: { resources: 2 },
                player3: { resources: 5 },
            });
            const { context } = contextRef;

            expect(context.kazudaXiono.getPower()).toBe(4);
        });

        it('Krayt Dragon deals damage to the opponent who played the card, choosing among their base and ground units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['krayt-dragon'] },
                player2: { groundArena: ['wampa'], hasInitiative: true },
                player3: { hand: ['battlefield-marine'], groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player2.claimInitiative();
            context.player3.clickCard(context.battlefieldMarine);

            expect(context.player1).toBeAbleToSelectExactly([context.p3Base, context.atst, context.battlefieldMarine]);
            context.player1.clickCard(context.p3Base);
            expect(context.p3Base.damage).toBe(2);
        });

        it('Hunting Assassin Droid gains Raid 2 while any opponent has a damaged unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['hunting-assassin-droid'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: [{ card: 'atst', damage: 1 }] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.huntingAssassinDroid);
            context.player1.clickCard(context.p2Base);
            expect(context.p2Base.damage).toBe(5);
        });

        it('The Chaos of War damages every player\'s base by their own hand size', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['the-chaos-of-war', 'wampa'], hasInitiative: true },
                player2: { hand: ['atst', 'wampa', 'pyke-sentinel'] },
                player3: { hand: ['battlefield-marine', 'consular-security-force'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.theChaosOfWar);

            expect(context.p1Base.damage).toBe(1);
            expect(context.p2Base.damage).toBe(3);
            expect(context.p3Base.damage).toBe(2);
        });

        it('Cripple Authority makes only opponents with more resources discard', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['cripple-authority'], resources: 6, hasInitiative: true },
                player2: { hand: ['wampa'], resources: 2 },
                player3: { hand: ['atst'], resources: 9 },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.crippleAuthority);
            context.player3.clickCard(context.atst);

            expect(context.atst).toBeInZone('discard');
            expect(context.wampa).toBeInZone('hand');
        });

        it('Regional Governor stops every opponent from playing the named card', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['regional-governor'], hasInitiative: true },
                player2: { hand: ['wampa'] },
                player3: { hand: ['wampa'] },
            });
            const { context } = contextRef;
            const [p2Wampa] = context.player2.findCardsByName('wampa');
            const [p3Wampa] = context.player3.findCardsByName('wampa');

            context.player1.clickCard(context.regionalGovernor);
            context.player1.chooseListOption('Wampa');

            expect(context.player2).toBeActivePlayer();
            expect(context.player2).not.toBeAbleToSelect(p2Wampa);
            context.player2.claimInitiative();
            expect(context.player3).not.toBeAbleToSelect(p3Wampa);
        });

        it('Guerilla Insurgency: every player defeats one of their own resources', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['guerilla-insurgency'], resources: 10, hasInitiative: true },
                player2: { resources: 3 },
                player3: { resources: 4 },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.guerillaInsurgency);
            context.player1.clickCard(context.player1.resources[0]);
            context.player2.clickCard(context.player2.resources[0]);
            context.player3.clickCard(context.player3.resources[0]);

            expect(context.player1.resources.length).toBe(9);
            expect(context.player2.resources.length).toBe(2);
            expect(context.player3.resources.length).toBe(3);
        });

        it('Home One costs 3 less only when one opponent has 3 or more space units (2 and 2 does not count)', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['home-one#on-my-mark'], resources: 20, hasInitiative: true },
                player2: { spaceArena: ['alliance-xwing', 'cartel-spacer'] },
                player3: { spaceArena: ['tieln-fighter', 'imperial-interceptor'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.homeOne);
            // printed cost 9 plus 4 for the aspect penalty, with no reduction
            expect(context.player1.exhaustedResourceCount).toBe(13);
            context.player1.clickPrompt('Pass');
        });

        it('Special Forces TIE Fighter readies when any one opponent has more space units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['special-forces-tie-fighter'], resources: 10, hasInitiative: true },
                player2: {},
                // more space units than player1 has once the TIE is in play
                player3: { spaceArena: ['alliance-xwing', 'cartel-spacer'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.specialForcesTieFighter);
            expect(context.specialForcesTieFighter.exhausted).toBeFalse();
        });

        it('Ki-Adi-Mundi triggers on each opponent\'s second card each phase, not only the first opponent\'s', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['kiadimundi#composed-and-confident', 'wampa', 'atst'], hasInitiative: true },
                player2: { hand: ['battlefield-marine', 'pyke-sentinel', 'frontier-atrt'], resources: 30 },
                player3: { hand: ['cartel-spacer', 'alliance-xwing'], resources: 30 },
            });
            const { context } = contextRef;

            context.player1.claimInitiative();
            context.player2.clickCard(context.battlefieldMarine);
            context.player3.clickCard(context.cartelSpacer);

            context.player2.clickCard(context.pykeSentinel);
            expect(context.player1).toHavePassAbilityPrompt('Draw 2 cards');
            context.player1.clickPrompt('Trigger');
            expect(context.player1.handSize).toBe(2);

            context.player3.clickCard(context.allianceXwing);
            expect(context.player1).toHavePassAbilityPrompt('Draw 2 cards');
            context.player1.clickPrompt('Trigger');
            expect(context.player1.handSize).toBe(4);

            // player2's third card
            context.player2.clickCard(context.frontierAtrt);
            expect(context.player1.handSize).toBe(4);
            expect(context.player3).toBeActivePlayer();
        });

        it('Bo-Katan Kryze (Fighting for Mandalore) doesn\'t count the base of an eliminated player', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['bokatan-kryze#fighting-for-mandalore', 'wampa'], hasInitiative: true },
                player2: { base: { card: 'echo-base', damage: 27 } },
                player3: { hand: ['vanquish'], base: { card: 'jabbas-palace', damage: 15 } },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.p2Base);
            expect(context.getChatLogs(5).join('\n')).toContain('player2 has been eliminated');

            context.player3.clickCard(context.vanquish);
            context.player3.clickCard(context.bokatanKryze);

            // only player3's base has 15 or more damage now
            expect(context.player1.handSize).toBe(1);
        });

        it('Cassian Andor (Dedicated to the Rebellion) needs 3 damage to one enemy base, not 3 across enemy bases', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'cassian-andor#dedicated-to-the-rebellion', hand: ['daring-raid', 'daring-raid', 'daring-raid'], hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;
            const [firstRaid, secondRaid, thirdRaid] = context.player1.findCardsByName('daring-raid');

            context.player1.clickCard(firstRaid);
            context.player1.clickCard(context.p2Base);
            context.player2.claimInitiative();
            context.player3.clickPrompt('Claim Blast');
            context.player1.clickCard(secondRaid);
            context.player1.clickCard(context.p3Base);

            // 2 damage to each of two enemy bases
            context.player1.clickCard(context.cassianAndor);
            context.player1.clickPrompt('(No effect) If you\'ve dealt 3 or more damage to an enemy base this phase, draw a card.');
            context.player1.clickPrompt('Use it anyway');
            expect(context.player1.handSize).toBe(1);

            // 4 damage to player2's base
            context.readyCard(context.cassianAndor);
            context.player1.clickCard(thirdRaid);
            context.player1.clickCard(context.p2Base);
            expect(context.player1.handSize).toBe(0);
            context.player1.clickCard(context.cassianAndor);
            context.player1.clickPrompt('If you\'ve dealt 3 or more damage to an enemy base this phase, draw a card.');
            expect(context.player1.handSize).toBe(1);
        });

        it('Elzar Mann shows the event an opponent found to everyone else', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['elzar-mann#haunted-by-a-vision'], groundArena: ['wampa'], hasInitiative: true },
                player2: { deck: ['takedown', 'atst'] },
                player3: { deck: ['vanquish', 'pyke-sentinel'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.elzarMann);
            context.player1.clickPrompt('player3');
            context.player1.setDistributeTokenUpgradePromptState(new Map([[context.wampa, 1]]));

            context.player3.clickCardInDisplayCardPrompt(context.vanquish);
            expect(context.player1).toHaveExactViewableDisplayPromptCards([context.vanquish]);
            context.player1.clickDone();
            expect(context.player2).toHaveExactViewableDisplayPromptCards([context.vanquish]);
            context.player2.clickDone();

            expect(context.vanquish).toBeInZone('hand', context.player3);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
