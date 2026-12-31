import { TextHelper as TextHelperForSpecs } from '../../../server/game/core/utils/TextHelper';

// Crashes found by bots playing random 3-4 player games (roadmap Track B, npm run bot-selfplay on ts/bots): engine code
// and cards that still read a single opponent. Each case is the situation a bot game reached, set up directly.
describe('Twin Suns: what the bots found', function () {
    integration(function (contextRef) {
        it('a card revealed to the opponent is shown to every opponent in turn', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['this-is-the-way'],
                    deck: ['sabine-wren#explosives-artist', 'battlefield-marine', 'supercommando-squad', 'protector', 'inferno-four#unforgetting', 'devotion', 'consular-security-force', 'echo-base-defender', 'swoop-racer'],
                    hasInitiative: true,
                },
                player2: {},
                player3: {},
                player4: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.thisIsTheWay);
            context.player1.clickCardInDisplayCardPrompt(context.devotion);
            context.player1.clickDone();

            for (const opponent of [context.player2, context.player3, context.player4]) {
                expect(opponent).toHaveExactViewableDisplayPromptCards([context.devotion]);
                opponent.clickDone();
            }

            expect(context.devotion).toBeInZone('hand', context.player1);
            expect(context.player2).toBeActivePlayer();
        });

        it('indirect damage to an opponent goes only on that opponent\'s cards, and they distribute it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['torpedo-barrage'], hasInitiative: true },
                player2: { spaceArena: ['lurking-tie-phantom'] },
                player3: { groundArena: ['wampa'] },
                player4: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.torpedoBarrage);
            context.player1.clickPrompt('Deal indirect damage to opponent: player3');

            expect(context.player3).toHavePrompt('Distribute 5 indirect damage among targets');
            expect(context.player3).toBeAbleToSelectExactly([context.wampa, context.p3Base]);
            context.player3.setDistributeIndirectDamagePromptState(new Map([
                [context.p3Base, 3],
                [context.wampa, 2],
            ]));

            expect(context.p3Base.damage).toBe(3);
            expect(context.wampa.damage).toBe(2);
            expect(context.lurkingTiePhantom.damage).toBe(0);
            expect(context.atst.damage).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('Galactic Escalation has every player resource the top card of their own deck', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['galactic-escalation'], deck: ['wampa'], resources: 6, hasInitiative: true },
                player2: { deck: ['atst'] },
                player3: { deck: ['battlefield-marine'] },
                player4: { deck: ['pyke-sentinel'] },
            });
            const { context } = contextRef;

            const resourceCounts = context.allPlayers.map((player) => player.resources.length);
            context.player1.clickCard(context.galacticEscalation);

            expect(context.wampa).toBeInZone('resource', context.player1);
            expect(context.atst).toBeInZone('resource', context.player2);
            expect(context.battlefieldMarine).toBeInZone('resource', context.player3);
            expect(context.pykeSentinel).toBeInZone('resource', context.player4);
            expect(context.allPlayers.map((player) => player.resources.length)).toEqual(resourceCounts.map((count) => count + 1));
        });

        it('A New Adventure lets the returned unit\'s controller play it, whichever opponent that is', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['a-new-adventure'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.aNewAdventure);
            context.player1.clickCard(context.atst);

            expect(context.player3).toHavePassAbilityPrompt('Play AT-ST for free');
            context.player3.clickPrompt('Trigger');
            expect(context.atst).toBeInZone('groundArena', context.player3);
        });

        it('Look the Other Way asks the controller of the chosen unit to pay or exhaust it', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['look-the-other-way'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst'], resources: 4 },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.lookTheOtherWay);
            context.player1.clickCard(context.atst);

            expect(context.player3).toHaveExactPromptButtons(['Exhaust', 'Pay']);
            context.player3.clickPrompt('Exhaust');
            expect(context.atst.exhausted).toBeTrue();
        });

        it('Knobby White Ice Spider counts every opponent\'s units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['knobby-white-ice-spider'], resources: 10, hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst', 'pyke-sentinel'] },
                player4: { spaceArena: ['tieln-fighter'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.knobbyWhiteIceSpider);
            expect(context.knobbyWhiteIceSpider).toHaveExactUpgradeNames(['advantage', 'advantage', 'advantage', 'advantage']);
        });

        it('Equalize compares the player\'s units with the chosen unit\'s controller', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['equalize'], groundArena: ['pyke-sentinel'], hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst', 'battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.equalize);
            context.player1.clickCard(context.atst);

            // player1 has 1 unit and player3 has 2, so another unit gets -2/-2
            expect(context.player1).toBeAbleToSelectExactly([context.pykeSentinel, context.wampa, context.battlefieldMarine]);
            context.player1.clickCard(context.battlefieldMarine);
            expect(context.battlefieldMarine.getPower()).toBe(1);
            expect(context.battlefieldMarine.getHp()).toBe(1);
        });

        it('Lawbringer gives -2/-2 to the units of every opponent with the chosen aspect', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['lawbringer#shadow-over-lothal'], resources: 10, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { spaceArena: ['frontline-shuttle'] },
                player4: { groundArena: ['atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.lawbringer);
            context.player1.clickPrompt(TextHelperForSpecs.Command);

            // Command units of player2 and player3 get -2/-2; player4's Villainy AT-ST doesn't
            expect(context.battlefieldMarine.getPower()).toBe(1);
            expect(context.frontlineShuttle.getHp()).toBe(context.frontlineShuttle.getPrintedHp() - 2);
            expect(context.atst.getPower()).toBe(context.atst.getPrintedPower());
        });

        it('Cal Kestis\'s action: the player chooses an opponent, who chooses one of their own ready units to exhaust', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { leader: 'cal-kestis#i-cant-keep-hiding', hasForceToken: true, hasInitiative: true },
                player2: { groundArena: ['wampa'] },
                player3: { groundArena: ['atst', 'pyke-sentinel'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.calKestis);
            context.player1.clickPrompt('An opponent chooses a ready unit they control. Exhaust that unit');
            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
            context.player1.clickPrompt('player3');

            expect(context.player3).toBeAbleToSelectExactly([context.atst, context.pykeSentinel]);
            context.player3.clickCard(context.pykeSentinel);
            expect(context.pykeSentinel.exhausted).toBeTrue();
            expect(context.wampa.exhausted).toBeFalse();
        });

        it('Take Cover gives no Shield when no damage was healed', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['take-cover'], groundArena: ['wampa'], hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.takeCover);
            context.player1.setDistributeHealingPromptState(new Map());
            expect(context.wampa).toHaveExactUpgradeNames([]);
            expect(context.player2).toBeActivePlayer();
        });

        it('Admiral Trench: the player chooses the opponent who picks 2 of the revealed cards to discard', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    leader: 'admiral-trench#chkchkchkchk',
                    deck: ['wampa', 'atst', 'battlefield-marine', 'pyke-sentinel', 'frontline-shuttle'],
                    resources: 10,
                    hasInitiative: true,
                },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.admiralTrench);
            context.player1.clickPrompt('Deploy Admiral Trench');

            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
            context.player1.clickPrompt('player3');
            context.player1.clickDone();

            expect(context.player3).toHavePrompt('Choose 2 cards from opponent\'s deck to discard for Trench ability');
            context.player3.clickCardInDisplayCardPrompt(context.wampa);
            context.player3.clickCardInDisplayCardPrompt(context.atst);
            context.player3.clickDone();

            expect(context.wampa).toBeInZone('discard', context.player1);
            expect(context.atst).toBeInZone('discard', context.player1);

            context.player1.clickCardInDisplayCardPrompt(context.battlefieldMarine);
            expect(context.battlefieldMarine).toBeInZone('hand', context.player1);
            expect(context.pykeSentinel).toBeInZone('discard', context.player1);
        });

        it('You\'re All Clear, Kid gives Experience when any opponent controls no space units', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['youre-all-clear-kid'], groundArena: ['battlefield-marine'], hasInitiative: true },
                player2: { spaceArena: ['tieln-fighter'] },
                player3: { spaceArena: ['alliance-xwing'] },
            });
            const { context } = contextRef;

            // after the TIE fighter is defeated player2 has no space units, though player3 still has one
            context.player1.clickCard(context.youreAllClearKid);
            context.player1.clickCard(context.tielnFighter);
            context.player1.clickCard(context.battlefieldMarine);

            expect(context.tielnFighter).toBeInZone('discard', context.player2);
            expect(context.battlefieldMarine).toHaveExactUpgradeNames(['experience']);
        });

        it('Let the Wookiee Win: the player chooses which opponent picks the effect', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['let-the-wookiee-win'], resources: 8, hasInitiative: true },
                player2: {},
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.letTheWookieeWin);
            expect(context.player1).toHaveExactPromptButtons(['player2', 'player3']);
            context.player1.clickPrompt('player3');

            expect(context.player3).toHavePrompt('Choose an effect for Let the Wookiee Win');
            expect(context.player2).not.toHavePrompt('Choose an effect for Let the Wookiee Win');
            context.player3.clickPrompt('Your opponent readies up to 6 resources');
            expect(context.player2).toBeActivePlayer();
        });

        it('Admiral Ozzel lets each opponent in turn ready a unit', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { groundArena: ['admiral-ozzel#overconfident'], hand: ['atst'], resources: 6, hasInitiative: true },
                player2: { groundArena: [{ card: 'wampa', exhausted: true }] },
                player3: { groundArena: [{ card: 'battlefield-marine', exhausted: true }] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.admiralOzzel);
            context.player1.clickPrompt('Play an Imperial unit from your hand. It enters play ready');
            context.player1.clickCard(context.atst);

            expect(context.player2).toHavePrompt('Ready a unit');
            context.player2.clickCard(context.wampa);
            expect(context.player3).toHavePrompt('Ready a unit');
            context.player3.clickCard(context.battlefieldMarine);

            expect(context.wampa.exhausted).toBeFalse();
            expect(context.battlefieldMarine.exhausted).toBeFalse();
            expect(context.player2).toBeActivePlayer();
        });

        it('an eliminated player isn\'t asked to discard, so the game doesn\'t wait on them', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    groundArena: ['battlefield-marine'],
                    hand: ['guerilla-insurgency', 'wampa', 'atst'],
                    resources: 10,
                    hasInitiative: true,
                },
                player2: {
                    hand: ['pyke-sentinel', 'alliance-xwing', 'frontline-shuttle'],
                    base: { card: 'administrators-tower', damage: 27 },
                },
                player3: { hand: ['vanquish', 'resupply', 'tieln-fighter'], resources: 2 },
            });
            const { context } = contextRef;

            // player2's base is destroyed and they are eliminated
            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickCard(context.p2Base);
            expect(context.player2Object.isEliminated).toBeTrue();

            context.player3.clickPrompt('Claim Initiative');

            // each remaining player defeats a resource and discards 2 cards; player2 is skipped
            context.player1.clickCard(context.guerillaInsurgency);
            for (const player of [context.player1, context.player3]) {
                if (player.player.promptState.selectableCards.some((card) => card.zoneName === 'resource')) {
                    player.clickCard(player.player.promptState.selectableCards[0]);
                }
            }

            expect(context.player1).toHavePrompt('Choose 2 cards to discard for Guerilla Insurgency\'s effect');
            context.player1.clickCard(context.wampa);
            context.player1.clickCard(context.atst);
            context.player1.clickDone();

            expect(context.player3).toHavePrompt('Choose 2 cards to discard for Guerilla Insurgency\'s effect');
            context.player3.clickCard(context.vanquish);
            context.player3.clickCard(context.resupply);
            context.player3.clickDone();

            expect(context.pykeSentinel).toBeInZone('hand', context.player2);
            // player3 took a counter, so has passed for the round: it is player1's action again
            expect(context.player1).toBeActivePlayer();
        });

        it('Vanguard Ace defeated before its When Played resolves gives no Experience and doesn\'t crash', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: {
                    hand: ['vanguard-ace', 'battlefield-marine'],
                    spaceArena: ['ravager#final-imperial-command'],
                    resources: 20,
                    hasInitiative: true,
                },
                player2: { spaceArena: ['tieln-fighter'] },
                player3: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.battlefieldMarine);
            context.player1.clickPrompt('Pass');
            context.player2.clickPrompt('Claim Initiative');
            context.player3.clickPrompt('Claim Blast');

            // Ravager's trigger resolves first and has Vanguard Ace deal its 1 damage to itself
            context.player1.clickCard(context.vanguardAce);
            context.player1.clickPrompt('Deal 1 damage to a unit in the space arena');
            context.player1.clickCard(context.vanguardAce);

            expect(context.vanguardAce).toBeInZone('discard', context.player1);
            expect(context.tielnFighter.damage).toBe(0);
            // the others took counters, so have passed for the round
            expect(context.player1).toBeActivePlayer();
        });

        it('Display Piece: the defeated unit\'s controller resources it, whichever opponent that is', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['display-piece'], resources: 20, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['wampa'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.displayPiece);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.wampa]);
            context.player1.clickCard(context.wampa);

            expect(context.wampa).toBeInZone('resource', context.player3);
            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player2);
            expect(context.player2).toBeActivePlayer();
        });

        it('Rio Durant: passing the When Played ability doesn\'t crash the game', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['rio-durant#becketts-right-hands'], resources: 20, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { groundArena: ['wampa'] },
                player4: {},
            });
            const { context } = contextRef;

            context.player1.clickCard(context.rioDurant);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine]);
            context.player1.clickPrompt('Pass');

            expect(context.rioDurant).toBeInZone('groundArena', context.player1);
            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player2);
            expect(context.player2).toBeActivePlayer();
        });

        it('Rio Durant: the owner of the returned unit, whichever opponent that is, may play it for free', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['rio-durant#becketts-right-hands'], resources: 20, hasInitiative: true },
                player2: { groundArena: ['battlefield-marine'] },
                player3: { spaceArena: ['alliance-xwing'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.rioDurant);
            expect(context.player1).toBeAbleToSelectExactly([context.battlefieldMarine, context.allianceXwing]);
            context.player1.clickCard(context.allianceXwing);

            expect(context.allianceXwing).toBeInZone('hand', context.player3);
            expect(context.player3).toHavePassAbilityPrompt('Play Alliance X-Wing for free. It gains Shielded for this phase');
            context.player3.clickPrompt('Trigger');

            expect(context.allianceXwing).toBeInZone('spaceArena', context.player3);
            expect(context.allianceXwing).toHaveExactUpgradeNames(['shield']);
            expect(context.player3.exhaustedResourceCount).toBe(0);
            expect(context.player2).toBeActivePlayer();
        });

        it('Scanning Officer: Smuggle resources of the opponent whose resources are revealed are replaced from that opponent\'s deck', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['scanning-officer'], hasInitiative: true },
                player2: { resources: ['pyke-sentinel', 'collections-starhopper', 'reckless-gunslinger'], deck: ['wampa', 'atst'] },
                player3: { resources: ['cartel-spacer', 'alliance-xwing', 'battlefield-marine'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.scanningOfficer);
            context.player1.clickPrompt('Reveal 3 of player2\'s resources');
            context.player1.clickDone();

            expect(context.collectionsStarhopper).toBeInZone('discard', context.player2);
            expect(context.recklessGunslinger).toBeInZone('discard', context.player2);
            expect(context.wampa).toBeInZone('resource', context.player2);
            expect(context.atst).toBeInZone('resource', context.player2);
            expect(context.player2.resources.length).toBe(3);
            expect(context.player3.resources.length).toBe(3);
            expect(context.player2).toBeActivePlayer();
        });

        it('Tear This Ship Apart: the chosen opponent resources the top card of their own deck, without being chosen again', async function () {
            await contextRef.setupTestAsync({
                phase: 'action',
                player1: { hand: ['tear-this-ship-apart'], leader: 'jabba-the-hutt#crime-boss', base: 'echo-base', hasInitiative: true },
                player2: { deck: ['awing'], resources: ['wampa'] },
                player3: { deck: ['yoda#old-master'], resources: ['battlefield-marine', 'atst'] },
            });
            const { context } = contextRef;

            context.player1.clickCard(context.tearThisShipApart);
            context.player1.clickPrompt('player3');
            context.player1.clickCardInDisplayCardPrompt(context.battlefieldMarine);

            expect(context.battlefieldMarine).toBeInZone('groundArena', context.player1);
            expect(context.yoda).toBeInZone('resource', context.player3);
            expect(context.player3.resources.length).toBe(2);
            expect(context.player2.resources.length).toBe(1);
            expect(context.player2).toBeActivePlayer();
        });
    });
});
