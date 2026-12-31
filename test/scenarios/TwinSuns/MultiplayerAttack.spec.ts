// Attacks with more than two players: a unit may attack any opponent's units or base (CR 11.2.2, 11.4.4).
describe('Twin Suns attacks with more than two players', function () {
    integration(function (contextRef) {
        describe('a four-player game', function () {
            beforeEach(function () {
                return contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        groundArena: ['battlefield-marine'],
                        hasInitiative: true,
                    },
                    player2: {
                        groundArena: ['wampa'],
                    },
                    player3: {
                        groundArena: ['pyke-sentinel'],
                    },
                    player4: {
                        spaceArena: ['alliance-xwing'],
                    },
                });
            });

            it('can attack any opponent\'s ground unit or base, except where that opponent has a Sentinel (CR 11.4.4)', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);

                // player3's Pyke Sentinel protects only player3's base; player2's Wampa and base stay attackable
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.pykeSentinel, context.p2Base, context.p4Base]);

                context.player1.clickCard(context.p4Base);
                expect(context.p4Base.damage).toBe(3);
                expect(context.p2Base.damage).toBe(0);
                expect(context.p3Base.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('can attack a third player\'s unit, which deals combat damage back', function () {
                const { context } = contextRef;

                context.player1.clickCard(context.battlefieldMarine);
                context.player1.clickCard(context.pykeSentinel);

                expect(context.pykeSentinel).toBeInZone('discard', context.player3);
                expect(context.battlefieldMarine.damage).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });
        });

        // Darth Maul, Revenge At Last (rulings R60, R63 and R64): each defender's controller is a defending player
        describe('a unit that attacks units of two different opponents', function () {
            const maulWith = (...upgrades) => ({ card: 'darth-maul#revenge-at-last', upgrades });

            const attackBoth = (context, first, second) => {
                context.player1.clickCard(first);
                context.player1.clickCard(second);
                context.player1.clickDone();
            };

            it('deals the excess Overwhelm damage of each defender to the base of its own controller', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    // 7 power
                    player1: { groundArena: [{ card: 'darth-maul#revenge-at-last', damage: 1, upgrades: ['mark-my-words'] }], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer'] },
                    player3: { groundArena: ['cantina-braggart'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.cantinaBraggart, context.moistureFarmer);

                expect(context.moistureFarmer).toBeInZone('discard', context.player2);
                expect(context.cantinaBraggart).toBeInZone('discard', context.player3);
                expect(context.p2Base.damage).toBe(3);
                expect(context.p3Base.damage).toBe(4);
                expect(context.player2).toBeActivePlayer();
            });

            it('damages the units of both defending players with Fallen Lightsaber, and all of its damage goes to the base of each one whose defender is gone', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    // 10 power
                    player1: { groundArena: [{ card: 'darth-maul#revenge-at-last', damage: 1, upgrades: ['mark-my-words', 'fallen-lightsaber'] }], hasInitiative: true },
                    player2: { groundArena: [{ card: 'moisture-farmer', damage: 3 }, 'wampa'] },
                    player3: { groundArena: [{ card: 'cantina-braggart', damage: 2 }, 'atst'], spaceArena: ['tieln-fighter'] },
                    player4: { groundArena: ['consular-security-force'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.moistureFarmer, context.cantinaBraggart);

                expect(context.wampa.damage).toBe(1);
                expect(context.atst.damage).toBe(1);
                expect(context.tielnFighter.damage).toBe(0);
                expect(context.consularSecurityForce.damage).toBe(0);
                expect(context.p2Base.damage).toBe(10);
                expect(context.p3Base.damage).toBe(10);
                expect(context.p4Base.damage).toBe(0);
                expect(context.player2).toBeActivePlayer();
            });

            it('damages the bases of both defending players with Ruthlessness, for each unit it defeats', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: [maulWith('ruthlessness')], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer'] },
                    player3: { groundArena: ['consular-security-force'] },
                });
                const { context } = contextRef;

                // 7 power defeats both
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.moistureFarmer, context.consularSecurityForce);
                context.player1.clickPrompt('Resolve all (2)');

                expect(context.p2Base.damage).toBe(4);
                expect(context.p3Base.damage).toBe(4);
                expect(context.player2).toBeActivePlayer();
            });

            it('reveals the hands of both defending players with Stolen Starpath Unit', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: [maulWith('stolen-starpath-unit')], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer'], hand: ['wampa', 'atst'] },
                    player3: { groundArena: ['cantina-braggart'], hand: ['wampa', 'pyke-sentinel'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.moistureFarmer, context.cantinaBraggart);
                context.player1.chooseListOption('Wampa');
                expect(context.player1).toHaveExactViewableDisplayPromptCards([...context.player2.hand, ...context.player3.hand]);
                context.player1.clickDone();

                expect(context.player1.findCardsByName('spy').length).toBe(2);
                expect(context.player2).toBeActivePlayer();
            });

            it('lets each defending player disclose with Condemn, in the order the attacking player chooses, for -6/-0 each', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    // 16 power
                    player1: { groundArena: [maulWith('condemn', 'fallen-lightsaber', 'fallen-lightsaber', 'ruthlessness', 'vambrace-grappleshot', 'electrostaff')], hasInitiative: true },
                    player2: { groundArena: ['consular-security-force'], hand: ['superlaser-blast'] },
                    player3: { groundArena: ['krayt-dragon'], hand: ['ravage'] },
                });
                const { context } = contextRef;
                const disclosePrompt = 'Disclose Vigilance, Villainy to give Darth Maul -6/-0 for this attack';
                const power = context.darthMaul.getPower();
                expect(power).toBeGreaterThan(12);

                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.consularSecurityForce, context.kraytDragon);

                expect(context.player1).toHaveExactPromptButtons([
                    'player2 discloses Vigilance, Villainy to give this unit -6/-0 for this attack',
                    'player3 discloses Vigilance, Villainy to give this unit -6/-0 for this attack',
                ]);
                context.player1.clickPrompt('player3 discloses Vigilance, Villainy to give this unit -6/-0 for this attack');

                expect(context.player3).toHavePrompt(disclosePrompt);
                context.player3.clickCard(context.ravage);
                for (const player of [context.player1, context.player2]) {
                    expect(player).toHaveExactViewableDisplayPromptCards([context.ravage]);
                    player.clickDone();
                }
                expect(context.player2).toHavePrompt(disclosePrompt);
                context.player2.clickCard(context.superlaserBlast);
                for (const player of [context.player3, context.player1]) {
                    player.clickDone();
                }

                expect(context.kraytDragon.damage).toBe(power - 12);
                expect(context.player2).toBeActivePlayer();
            });

            it('chooses one of the opponents whose base it damaged for Whistling Birds and Rash Action (ruling R18)', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['rash-action'], groundArena: [{ card: 'darth-maul#revenge-at-last', damage: 1, upgrades: ['mark-my-words', 'whistling-birds'] }], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer', 'wampa'], hand: ['repair'] },
                    player3: { groundArena: ['cantina-braggart', 'atst'], hand: ['confiscate'] },
                    player4: { groundArena: ['consular-security-force'], hand: ['vanquish'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.rashAction);
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.moistureFarmer, context.cantinaBraggart);

                context.player1.clickPrompt('Deal 2 damage to each unit that opponent controls in the ground arena');
                expect(context.player1).toHavePrompt('Choose an opponent for \'Deal 2 damage to each unit that opponent controls in the ground arena\'');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player3');
                expect(context.atst.damage).toBe(2);
                expect(context.wampa.damage).toBe(0);
                expect(context.consularSecurityForce.damage).toBe(0);

                expect(context.player1).toHavePrompt('Choose an opponent for \'Your opponent discards a card\'');
                expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
                context.player1.clickPrompt('player2');
                context.player2.clickCard(context.repair);
                expect(context.repair).toBeInZone('discard', context.player2);
                expect(context.confiscate).toBeInZone('hand', context.player3);
                expect(context.player2).toBeActivePlayer();
            });

            it('counts the units of both defending players for Fearless Attack', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['fearless-attack'], groundArena: ['darth-maul#revenge-at-last'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'coastal-catamarans', upgrades: ['resilient'] }], spaceArena: ['tieln-fighter'] },
                    player3: { groundArena: ['consular-security-force', 'wampa'] },
                    player4: { groundArena: ['atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.fearlessAttack);
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.coastalCatamarans, context.consularSecurityForce);

                expect(context.coastalCatamarans.damage).toBe(9);
                expect(context.player2).toBeActivePlayer();
            });

            it('counts the units of both defending players in its arena for Masterstroke', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { hand: ['masterstroke'], groundArena: ['darth-maul#revenge-at-last'], hasInitiative: true },
                    player2: { groundArena: [{ card: 'coastal-catamarans', upgrades: ['resilient'] }], spaceArena: ['tieln-fighter'] },
                    player3: { groundArena: ['consular-security-force', 'wampa'] },
                    player4: { groundArena: ['atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.masterstroke);
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.coastalCatamarans, context.consularSecurityForce);

                expect(context.coastalCatamarans.damage).toBe(8);
                expect(context.player2).toBeActivePlayer();
            });

            it('is stronger with IG-88 if its player controls more units than either defending player', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'ig88#ruthless-bounty-hunter', groundArena: ['darth-maul#revenge-at-last', 'battlefield-marine'], hasInitiative: true },
                    player2: { groundArena: ['consular-security-force', 'wampa', 'atst'] },
                    player3: { groundArena: ['krayt-dragon'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.ig88);
                context.player1.clickPrompt('Attack with a unit. If you control more units than the defending player, the attacker gets +1/+0 for this attack');
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.consularSecurityForce, context.kraytDragon);

                expect(context.consularSecurityForce.damage).toBe(6);
                expect(context.kraytDragon.damage).toBe(6);
                expect(context.player2).toBeActivePlayer();
            });

            it('heals with Grand Admiral Thrawn if its player controls as many units as either defending player', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'grand-admiral-thrawn#victory-is-mine', base: { card: 'kestro-city', damage: 5 }, groundArena: ['darth-maul#revenge-at-last'], hasInitiative: true },
                    player2: { groundArena: ['consular-security-force', 'wampa', 'atst'] },
                    player3: { groundArena: ['krayt-dragon'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.grandAdmiralThrawn);
                context.player1.clickPrompt('Attack with a unit. It gains Restore 2 for this attack if you control the same number of units as the defending player.');
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.consularSecurityForce, context.kraytDragon);

                expect(context.p1Base.damage).toBe(3);
                expect(context.player2).toBeActivePlayer();
            });

            it('is held to a Sentinel only for the units of the player who controls the Sentinel', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: ['darth-maul#revenge-at-last'], hasInitiative: true },
                    player2: { groundArena: ['pyke-sentinel', 'wampa'] },
                    player3: { groundArena: ['consular-security-force', 'atst'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                expect(context.player1).toBeAbleToSelectExactly([context.pykeSentinel, context.consularSecurityForce, context.atst, context.p3Base]);
                attackBoth(context, context.pykeSentinel, context.atst);

                expect(context.pykeSentinel).toBeInZone('discard', context.player2);
                expect(context.atst.damage).toBe(5);
                expect(context.player2).toBeActivePlayer();
            });

            it('counts the combat damage to one base for Shin Hati: the one it damaged the most', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { leader: 'shin-hati#eager-adversary', groundArena: [{ card: 'darth-maul#revenge-at-last', damage: 1, upgrades: ['mark-my-words'] }], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer', 'atst'] },
                    player3: { groundArena: ['cantina-braggart', 'battlefield-marine', 'wampa'] },
                });
                const { context } = contextRef;

                // 3 damage to player2's base, 4 to player3's
                context.player1.clickCard(context.darthMaul);
                attackBoth(context, context.moistureFarmer, context.cantinaBraggart);
                context.player1.clickPrompt('Trigger');

                expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
                context.player1.clickCard(context.battlefieldMarine);
                expect(context.battlefieldMarine.exhausted).toBeTrue();
                expect(context.player2).toBeActivePlayer();
            });

            it('may take a unit of either player whose base it damaged with the abilities of Maul, Master of the Shadow Collective', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: { groundArena: [maulWith('improvised-identity')], deck: ['maul#master-of-the-shadow-collective', 'repair', 'repair', 'repair'], hasInitiative: true },
                    player2: { groundArena: ['moisture-farmer', 'wampa'] },
                    player3: { groundArena: ['cantina-braggart', 'atst'] },
                    player4: { groundArena: ['battlefield-marine'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.darthMaul);
                context.player1.clickPrompt('Search the top 3 cards of your deck for a ground unit and discard it. Then, you may attack with this unit. For this attack, this unit gains the discarded unit\'s abilities.');
                context.player1.clickCardInDisplayCardPrompt(context.player1.deck[0]);
                attackBoth(context, context.moistureFarmer, context.cantinaBraggart);

                expect(context.p2Base.damage).toBe(1);
                expect(context.p3Base.damage).toBe(2);
                expect(context.player1).toBeAbleToSelectExactly([context.wampa, context.atst]);
                context.player1.clickCard(context.atst);
                expect(context.atst).toBeInZone('groundArena', context.player1);
                expect(context.player2).toBeActivePlayer();
            });

            describe('with the abilities of another unit about the defending player (Improvised Identity)', function () {
                const attackWithAbilitiesOf = async (unit) => {
                    await contextRef.setupTestAsync({
                        phase: 'action',
                        player1: {
                            base: { card: 'kestro-city', damage: 5 },
                            groundArena: [maulWith('improvised-identity'), 'zeb-orrelios#headstrong-warrior'],
                            deck: [unit, 'repair', 'repair', 'repair'],
                            hasInitiative: true
                        },
                        player2: { groundArena: ['consular-security-force'], spaceArena: [{ card: 'alliance-xwing', damage: 1 }], deck: ['confiscate', 'wampa', 'wampa'], resources: 3 },
                        player3: { groundArena: ['nala-se#silent-survivor', { card: 'atst', damage: 1 }], deck: ['vanquish', 'wampa', 'wampa'], resources: { readyCount: 0, exhaustedCount: 3 } },
                        player4: { groundArena: [{ card: 'wampa', damage: 1 }], deck: ['waylay', 'wampa', 'wampa'], resources: 3 },
                    });
                    const { context } = contextRef;

                    context.player1.clickCard(context.darthMaul);
                    context.player1.clickPrompt('Search the top 3 cards of your deck for a ground unit and discard it. Then, you may attack with this unit. For this attack, this unit gains the discarded unit\'s abilities.');
                    context.player1.clickCardInDisplayCardPrompt(context.player1.deck[0]);
                    attackBoth(context, context.consularSecurityForce, context.nalaSe);

                    return context;
                };

                it('damages both bases (Crosshair)', async function () {
                    const context = await attackWithAbilitiesOf('crosshair#filled-with-doubt');
                    context.player1.clickCard(context.zebOrrelios);

                    expect(context.p2Base.damage).toBe(2);
                    expect(context.p3Base.damage).toBe(2);
                    expect(context.p4Base.damage).toBe(0);
                    expect(context.player2).toBeActivePlayer();
                });

                it('counts the damaged units of both (Sith Trooper)', async function () {
                    const context = await attackWithAbilitiesOf('sith-trooper');

                    // 5 power and a damaged unit of each
                    expect(context.consularSecurityForce).toBeInZone('discard');
                    expect(context.nalaSe).toBeInZone('discard');
                    expect(context.player2).toBeActivePlayer();
                });

                it('creates one Battle Droid if either has no ready resources (Rush Clovis)', async function () {
                    const context = await attackWithAbilitiesOf('rush-clovis#banking-clan-scion');

                    expect(context.player1.findCardsByName('battle-droid').length).toBe(1);
                    expect(context.player2).toBeActivePlayer();
                });

                it('discards from both decks (Kanan Jarrus)', async function () {
                    const context = await attackWithAbilitiesOf('kanan-jarrus#revealed-jedi');
                    context.player1.clickPrompt('Trigger');

                    // Zeb is the one SPECTRE unit
                    expect(context.confiscate).toBeInZone('discard', context.player2);
                    expect(context.vanquish).toBeInZone('discard', context.player3);
                    expect(context.waylay).toBeInZone('deck', context.player4);
                    // Vanquish has the only aspect
                    expect(context.p1Base.damage).toBe(4);
                    expect(context.player2).toBeActivePlayer();
                });

                it('discards from both decks, and exhausts a resource of each one that discarded an event (Chopper)', async function () {
                    const context = await attackWithAbilitiesOf('chopper#metal-menace');

                    expect(context.confiscate).toBeInZone('discard', context.player2);
                    expect(context.vanquish).toBeInZone('discard', context.player3);
                    expect(context.waylay).toBeInZone('deck', context.player4);
                    expect(context.player2.readyResourceCount).toBe(2);
                    expect(context.player4.readyResourceCount).toBe(3);
                    expect(context.player2).toBeActivePlayer();
                });

                it('discards from both decks, and either card may have the name (Zuckuss)', async function () {
                    const context = await attackWithAbilitiesOf('zuckuss#the-findsman');
                    context.player1.chooseListOption('Vanquish');

                    expect(context.confiscate).toBeInZone('discard', context.player2);
                    expect(context.vanquish).toBeInZone('discard', context.player3);
                    expect(context.waylay).toBeInZone('deck', context.player4);
                    // 5 + 4 power
                    expect(context.consularSecurityForce).toBeInZone('discard');
                    expect(context.player2).toBeActivePlayer();
                });
            });

            it('lets Grand Admiral Thrawn defeat a unit of a defending player who controls fewer units, and not of one who controls more', async function () {
                await contextRef.setupTestAsync({
                    phase: 'action',
                    player1: {
                        leader: { card: 'grand-admiral-thrawn#victory-is-mine', deployed: true, upgrades: ['improvised-identity'] },
                        groundArena: ['battlefield-marine'],
                        deck: ['darth-maul#revenge-at-last', 'repair', 'repair', 'repair'],
                        hasInitiative: true
                    },
                    player2: { groundArena: ['consular-security-force'] },
                    player3: { groundArena: ['nala-se#silent-survivor', 'wampa', 'atst'] },
                    player4: { spaceArena: ['tieln-fighter'] },
                });
                const { context } = contextRef;

                context.player1.clickCard(context.grandAdmiralThrawn);
                context.player1.clickPrompt('Search the top 3 cards of your deck for a ground unit and discard it. Then, you may attack with this unit. For this attack, this unit gains the discarded unit\'s abilities.');
                context.player1.clickCardInDisplayCardPrompt(context.player1.deck[0]);
                attackBoth(context, context.consularSecurityForce, context.nalaSe);
                context.player1.clickPrompt('Defeat a non-leader unit the defending player controls');

                expect(context.player1).toBeAbleToSelectExactly([context.consularSecurityForce]);
                context.player1.clickCard(context.consularSecurityForce);
                expect(context.consularSecurityForce).toBeInZone('discard', context.player2);
                expect(context.nalaSe.damage).toBe(5);
                expect(context.player2).toBeActivePlayer();
            });
        });
    });
});
