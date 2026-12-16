/* eslint-disable forceteki/no-raw-token-text -- prose for people to read, never ability text the client renders */
import type { IDeckPlan } from './DeckPlan';
import { DeckStyle } from './DeckPlan';

// Track B, B6: the plans of the seven decks the bots play (the Twin Suns precons in TwinSunsPrecons.ts and the group's own
// decks in PlayerDecks.ts), written by Claude from the cards' text (2026-12-14), a draft for the group to correct. The
// group's own decks follow their players' notes; the precons follow their dossiers (llm/Dossiers.ts).

export const DECK_PLANS: readonly IDeckPlan[] = [
    {
        deckName: 'Krennic and Thrawn, Defeat It All',
        leaders: [
            {
                leader: 'director-krennic#amidst-my-achievement',
                use: 'Each round, defeat a friendly unit for a Credit token: a unit that has attacked already, whose When Defeated ability pays (Thrawn repeats it). Always a Battle Droid another player gave you.',
                deploy: 'Deploy him for his When Deployed hit: another friendly unit deals damage equal to its power to an enemy unit, in either arena and without attacking, so a big unit of yours defeats a big enemy unit, a capital ship most of all. He deploys once a game, so wait for a hitter that defeats something worth it (Devastator, Persecutor, Lawbringer), not a 3-power hit; until then his leader side makes Credits. (The user, 2026-12-15: the flip is huge.)',
                deployAt: 7,
            },
            {
                leader: 'grand-admiral-thrawn#how-unfortunate',
                use: 'Exhaust him to use a When Defeated ability again: on Arihnda Pryce, Droid Missile Platform or a draw.',
                deploy: 'Deploy at 6: his unit side repeats a When Defeated ability once a round without exhausting, and adds a 4/7.',
                deployAt: 6,
            },
        ],
        style: DeckStyle.Ramp,
        plan: 'Play cheap units with When Defeated abilities, attack with them, then defeat them with Krennic\'s leader action for Credits; Thrawn repeats each When Defeated once a round. Spend the Credits to land big units early (Eye of Sion, Devastator, Persecutor, Lawbringer) and sweep the board (Single Reactor Ignition, Pre Vizsla), while your units\' When Defeated abilities pay you back.',
        early: [
            'director-krennic#on-the-verge-of-greatness', 'ant-droid', 'wartime-trade-official', 'imperial-occupier', 'oomseries-officer',
            'cavern-angels-xwing', 'rancor-keeper', 'droid-missile-platform',
        ],
        keep: [
            'arihnda-pryce#on-the-road-to-power', 'chimaera#reinforcing-the-center', 'eye-of-sion#delivered-from-exile', 'devastator#hunting-the-rebellion',
            'persecutor#fire-over-scarif', 'lawbringer#shadow-over-lothal', 'single-reactor-ignition', 'pre-vizsla#strongwilled-ruler',
        ],
        resourceFirst: [
            'armor-of-fortune', 'sudden-ferocity', 'senators-aide', 'common-cause', 'power-from-pain', 'syndicate-security', 'shadow-cloaking', 'follow-me',
        ],
        combos: [
            { cards: ['director-krennic#amidst-my-achievement', 'grand-admiral-thrawn#how-unfortunate'], how: 'Defeat a unit with a When Defeated ability for a Credit, and Thrawn uses that ability again.' },
            { cards: ['arihnda-pryce#on-the-road-to-power', 'grand-admiral-thrawn#how-unfortunate'], how: 'When Pryce is defeated she defeats another friendly unit for 4 damage to each enemy base; Thrawn repeats it: 8 to each enemy base, and two more When Defeated abilities.' },
            { cards: ['chimaera#reinforcing-the-center', 'droid-missile-platform'], how: 'Chimaera\'s When Played uses another unit\'s When Defeated ability (3 indirect damage) without losing the unit.' },
            { cards: ['director-krennic#on-the-verge-of-greatness', 'wartime-trade-official'], how: 'The first unit each round with a When Defeated ability costs 1 less: play one every round.' },
            { cards: ['single-reactor-ignition', 'imperial-occupier', 'wartime-trade-official'], how: 'Defeat all units: your units\' When Defeated abilities leave you tokens and cards on an empty board.' },
        ],
        sacrifice: [
            'battle-droid', 'wartime-trade-official', 'imperial-occupier', 'ant-droid', 'droid-missile-platform', 'arihnda-pryce#on-the-road-to-power',
        ],
        dangers: 'Captures (Cad Bane, Encircle, Take Captive) and bounce take units without their When Defeated, and ability loss (Galen Erso, The Tree Remembers) blanks them. Keep Credits for big swings, and Sentinels (Moff Gideon) to protect the base early.',
    },
    {
        deckName: 'Luke and Leia, Battle of Endor',
        leaders: [
            {
                leader: 'leia-organa#alliance-general',
                use: 'Each round, attack with two Rebel units in one action: the On Attack ones first (Red Squadron Y-Wing, Han Solo).',
                deploy: 'Luke deploys first. Deploy her after him, around 8 resources, when her 3/6 body and Raid add more than the action does: deployed, she attacks and then lets another Rebel attack.',
                deployAt: 8,
            },
            {
                leader: 'luke-skywalker#i-can-save-him',
                use: 'Exhaust him after a friendly attack to heal 1 from that unit.',
                deploy: 'Deploy at 7, first thing: his unit side heals 2 from the attacker or your base after every friendly attack.',
                deployAt: 7,
            },
        ],
        style: DeckStyle.Midrange,
        plan: 'Go wide with cheap Rebels and Ewoks and attack every round, healing as you go: Restore units, and Luke deployed at 7 heals 2 after every friendly attack. Leia\'s leader side makes two Rebel attacks one action; on the Endor base, Ewoks gain Hidden and Saboteur. Luke Skywalker (Answering the Call) clears small enemy units once you have 4 units.',
        early: [
            'leia-organa#these-are-my-friends', 'village-troublemaker', 'han-solo#hibernation-sick', 'pathfinder-sergeant', 'rebel-pathfinder',
            'r2d2#part-of-the-plan', 'red-squadron-ywing', 'adamant-ewoks',
        ],
        keep: [
            'luke-skywalker#answering-the-call', 'home-one#heart-of-the-fleet', 'han-solo#my-teams-ready', 'general-draven#doing-what-must-be-done',
            'rebel-infiltrators', 'alphabet-squadron-uwing#quiet-devotion', 'tantive-iv#carrying-hope', 'grassroots-resistance',
        ],
        resourceFirst: [
            'death-star-plans', 'trench-run', 'willrow-hood#on-the-run', 'diplomatic-immunity', 'mastery', 'astromech-pilot', 'commence-the-festivities', 'tauntaun',
        ],
        combos: [
            { cards: ['luke-skywalker#i-can-save-him', 'leia-organa#alliance-general'], how: 'Every attack heals 2 once Luke is deployed, and Leia makes two attacks in one action.' },
            { cards: ['leia-organa#alliance-general', 'red-squadron-ywing'], how: 'An attack with the Y-Wing deals 3 indirect damage; Leia adds a second Rebel attack in the same action.' },
            { cards: ['luke-skywalker#answering-the-call'], how: 'With 4 units in play, 3 damage to each enemy unit: play him onto a wide board.' },
            { cards: ['han-solo#my-teams-ready'], how: 'Ready another unit so it attacks twice: a deployed Luke, or the Y-Wing.' },
            { cards: ['admiral-ackbar#assume-attack-coordinates', 'tantive-iv#carrying-hope'], how: 'Ackbar defeats himself for free space units; Tantive IV that phase heals 4 from your base.' },
        ],
        sacrifice: [
            'valiant-commando', 'admiral-ackbar#assume-attack-coordinates', 'defiant-hammerhead', 'green-leader#crynyds-sacrifice', 'cr90-relief-runner',
        ],
        dangers: 'Sweepers (Bombing Run, Blood Sport, Vanquish the Legion) wreck its small units, and healing locks (Confederate Tri-Fighter, Wolffe, General Grievous) switch off Restore and Luke. Kill the healing locks first.',
    },
    {
        deckName: 'Andor and Rogue One',
        leaders: [
            {
                leader: 'vel-sartha#aldhani-insurgent',
                use: 'Each round, an Experience token on your best attacker; the Credit goes to the opponent furthest behind or one you have a deal with.',
                deploy: 'Deploy at 6: on attack she still gives Experience, and she adds a 4/7.',
                deployAt: 6,
            },
            {
                leader: 'saw-gerrera#bring-down-the-empire',
                use: 'Send a unit with +2 and Overwhelm into a big enemy unit or a base, then it is defeated: a unit whose When Defeated pays (K-2SO, Maarva Andor), or one about to die anyway. Worth it when the 2 extra damage defeats a big unit or pushes a base down.',
                deploy: 'Deploy after Vel: deployed, he attacks first and then rams another unit.',
                deployAt: 7,
            },
        ],
        style: DeckStyle.Midrange,
        plan: 'Grow Rebels with Experience (Vel Sartha every round, Bail Organa, Wing Leader, Combat Exercise, Maarva Andor) and attack with them; General Dodonna makes every Rebel bigger. Saw Gerrera rams a unit with +2 and Overwhelm into a big unit or a base and defeats it: best with When Defeated units (K-2SO, Maarva, Karis Nemik). Hand out Vel\'s Credits to make friends.',
        early: [
            'bail-organa#rebel-councilor', 'mon-mothma#voice-of-the-rebellion', 'jyn-erso#take-the-next-chance', 'bodhi-rook#creating-a-diversion',
            'karis-nemik#freedom-is-a-pure-idea', 'scarif-lieutenant', 'benthic-two-tubes#the-war-has-just-begun', 'wing-leader',
        ],
        keep: [
            'general-dodonna#massassi-group-commander', 'k2so#cassians-counterpart', 'maarva-andor#weve-been-sleeping', 'mon-mothma#clinging-to-hope',
            'cassian-andor#everything-for-the-rebellion', 'chirrut-imwe#i-dont-need-luck', 'baze-malbus#good-luck', 'lets-call-it-war',
        ],
        resourceFirst: [
            'cassian-andor#rebellions-are-built-on-hope', 'strike-force-xwing', 'cinta-kaz#the-struggle-comes-first', 'galen-erso#youll-never-win',
            'every-day-more-lies', 'stolen-starpath-unit', 'the-eye-of-aldhani', 'close-the-shield-gate',
        ],
        combos: [
            { cards: ['saw-gerrera#bring-down-the-empire', 'k2so#cassians-counterpart'], how: 'Ram K-2SO with +2 and Overwhelm; when he is defeated, each opponent takes 3 damage to their base or discards a card.' },
            { cards: ['saw-gerrera#bring-down-the-empire', 'maarva-andor#weve-been-sleeping'], how: 'Ram Maarva; when she is defeated, every friendly Rebel gets an Experience token.' },
            { cards: ['vel-sartha#aldhani-insurgent', 'general-dodonna#massassi-group-commander'], how: 'Experience every round, and +1/+1 to every other Rebel.' },
            { cards: ['mon-mothma#clinging-to-hope'], how: 'Attack with every other unit again, even exhausted (not bases): clears a board.' },
            { cards: ['cassian-andor#everything-for-the-rebellion', 'saw-gerrera#bring-down-the-empire'], how: 'Each attack that defeats its defender also deals 2 to a base, and Saw\'s +2 makes the kills.' },
        ],
        sacrifice: [
            'k2so#cassians-counterpart', 'maarva-andor#weve-been-sleeping', 'karis-nemik#freedom-is-a-pure-idea', 'scarif-lieutenant',
            'benthic-two-tubes#the-war-has-just-begun', 'valiant-commando',
        ],
        dangers: 'Ability loss and captures blank its When Defeated units. Vel\'s Credits feed opponents: give them where they hurt you least. Don\'t ram units the board needs, and keep a Sentinel (Cinta Kaz, Baze Malbus) up.',
    },
    {
        deckName: 'Aggressive Negotiations',
        leaders: [
            {
                leader: 'anakin-skywalker#protect-her-at-all-costs',
                use: 'Once two friendly units have entered play this phase, Shield one of them; then Padmé attacks with it.',
                deploy: 'Deploy with Padmé in the same phase, at 6: he comes in ready, a Sentinel that Shields a unit on each attack.',
                deployAt: 6,
            },
            {
                leader: 'padme-amidala#follow-my-lead',
                use: 'Once two friendly units have entered play this phase, attack with one of them, even exhausted (not bases): the one Anakin Shielded.',
                deploy: 'Deploy at 6, with Anakin: when her attack ends, another unit that entered play this phase attacks.',
                deployAt: 6,
            },
        ],
        style: DeckStyle.Aggro,
        plan: 'Go wide with Republic clones and tokens: play two units a phase (or one that makes tokens) to turn on both leaders, who Shield a new unit and attack with it. Coordinate units grow at 3 units; Clone Commander Cody gives everything +1/+1 and Overwhelm. Heal other players\' bases to make allies.',
        early: [
            '332nd-stalwart', 'echo#valiant-arc-trooper', 'coruscant-guard', 'soldier-of-the-501st', 'outspoken-representative', 'batch-brothers',
            'republic-tactical-officer', 'rush-clovis#trapped-by-authority',
        ],
        keep: [
            'clone-commander-cody#commanding-the-212th', 'assault-lander-laat', 'drop-in', 'captain-rex#lead-by-example', 'uwing-reinforcement',
            'mace-windu#party-crasher', 'take-action', 'low-altitude-gunship',
        ],
        resourceFirst: [
            'sudden-ferocity', 'jar-jar-binks#mesa-propose', 'galactic-escalation', 'perilous-position', 'spark-of-hope', 'wartime-refugee', 'mechanize',
        ],
        combos: [
            { cards: ['anakin-skywalker#protect-her-at-all-costs', 'padme-amidala#follow-my-lead'], how: 'Anakin Shields a unit that entered play, Padmé attacks with it: the Shield stops the damage back.' },
            { cards: ['batch-brothers', 'drop-in', 'assault-lander-laat', 'captain-rex#lead-by-example'], how: 'Token makers: one card makes two units enter play, which turns on both leaders.' },
            { cards: ['clone-commander-cody#commanding-the-212th'], how: 'With 3 units, every other unit +1/+1 and Overwhelm.' },
            { cards: ['uwing-reinforcement'], how: 'Three units free from the top 10: two leaders\' worth of units entering at once.' },
        ],
        sacrifice: [],
        dangers: 'Sweepers (Blood Sport, Bombing Run, Vanquish the Legion, Luke Skywalker) kill its tokens before Cody lands. Spread plays so one sweep does not take everything.',
    },
    {
        deckName: 'Master and Apprentice',
        leaders: [
            {
                leader: 'asajj-ventress#ambitious-apprentice',
                use: 'Each round, attack with a token unit (a Battle Droid) with +1.',
                deploy: 'Deploy at 5: Hidden the phase she comes in, and +2 once a token has attacked.',
                deployAt: 5,
            },
            {
                leader: 'count-dooku#offering-aid',
                use: 'Each round, you and another player each heal 1 and get a Battle Droid: give the other one to a player you want on your side.',
                deploy: 'Deploy at 7: Restore 2 and two Battle Droids on every attack.',
                deployAt: 7,
            },
        ],
        style: DeckStyle.Control,
        plan: 'A Separatist Battle Droid swarm with heavy control. Make droids every round (Count Dooku, Poggle, Kraken, On the Doorstep, Separatist Council) and attack with them through Ventress; remove threats with captures and kills (Cad Bane, Count Dooku Darth Tyranus, Traitorous, Merciless Contest). Heal bases to grow Experience; land General Grievous and Kalani late.',
        early: [
            'poggle-the-lesser#archduke-of-the-stalgasin-hive', 'confederate-courier', 'separatist-commando', 'b1-security-team', 'cartel-spacer',
            'battle-droid-escort', 'droid-commando', 'dookus-solar-sailer#beautiful-and-expensive',
        ],
        keep: [
            'cad-bane#hostage-taker', 'count-dooku#darth-tyranus', 'kraken#confederate-tactician', 'on-the-doorstep', 'general-grievous#crush-them',
            'darth-sidious#under-a-cloak-of-darkness', 'traitorous', 'merciless-contest',
        ],
        resourceFirst: [
            'unveiled-might', 'sly-moore#witness-to-power', 'galactic-escalation', 'aggrieved-parliamentarian', 'wartime-refugee', 'emissarys-sheathipede',
            'wartime-profiteer', 'underestimated',
        ],
        combos: [
            { cards: ['asajj-ventress#ambitious-apprentice', 'kraken#confederate-tactician'], how: 'Attack with Battle Droids: Ventress gives one +1, Kraken gives each token +1/+1.' },
            { cards: ['darth-sidious#under-a-cloak-of-darkness'], how: 'A Battle Droid whenever a non-token unit is defeated, and every other Separatist +1/+0.' },
            { cards: ['merciless-contest'], how: 'Each player defeats one of their own units: you defeat a Battle Droid, they lose a real unit.' },
            { cards: ['count-dooku#offering-aid', 'dookus-solar-sailer#beautiful-and-expensive'], how: 'Heal a base, then the Solar Sailer gives Experience to a Separatist.' },
        ],
        sacrifice: ['battle-droid', 'superlaser-technician', 'confederate-courier', 'battle-droid-escort'],
        dangers: 'Sweepers (Blood Sport, Bombing Run, Luke Skywalker) kill the droids, and base-healing locks (Wolffe, Confederate Tri-Fighter) stop its Experience. Count Dooku\'s gift helps the player who gets it: give it where it hurts you least.',
    },
    {
        deckName: 'Blood Brothers',
        leaders: [
            {
                leader: 'maul#collective-ambition',
                use: 'Each round, an Experience token on a keyword unit (Gar Saxon has four keywords), or 1 damage to finish an enemy unit with 1 HP.',
                deploy: 'Deploy at 7: he does it when deployed and on every attack.',
                deployAt: 7,
            },
            {
                leader: 'savage-opress#you-must-have-your-revenge',
                use: 'Your most powerful unit has Overwhelm: attack units with it.',
                deploy: 'Deploy at 6: Raid 3, and every friendly unit gains Overwhelm.',
                deployAt: 6,
            },
        ],
        style: DeckStyle.Aggro,
        plan: 'Keyword-heavy Underworld and Mandalorian attackers (Hidden, Saboteur, Raid) that grow with Maul\'s Experience. Once Savage Opress deploys at 6, every friendly unit has Overwhelm, so attacks on units spill onto bases. Remove blockers with captures and damage events; finish with Krayt Dragon, Maul (Shadow Collective Visionary) and Savage Opress (Monster).',
        early: [
            'devaronian-doorbuster', 'aurra-sing#patient-and-deadly', 'sith-legionnaire', 'strikeship', 'gar-saxon#sundari-pillager', 'pre-vizsla#for-mandalore',
            'shin-hati#overeager-apprentice', 'death-watch-loyalist',
        ],
        keep: [
            'krayt-dragon', 'maul#shadow-collective-visionary', 'savage-opress#monster', 'ziton-moj#sowing-chaos', 'seventh-sister#implacable-inquisitor',
            'ruthless-raider', 'brothers', 'backed-by-the-pykes',
        ],
        resourceFirst: [
            'sneaking-suspicion', 'doctor-evazan#wanted-on-twelve-systems', 'galactic-escalation', 'reveal-intentions', 'in-debt-to-crimson-dawn',
            'wartime-profiteer', 'corrupt-politician', 'village-tender',
        ],
        combos: [
            { cards: ['savage-opress#you-must-have-your-revenge'], how: 'Deployed, every friendly unit has Overwhelm: big attackers into small units spill onto bases.' },
            { cards: ['maul#collective-ambition', 'gar-saxon#sundari-pillager'], how: 'Gar Saxon has four keywords, so Maul can give him Experience four times.' },
            { cards: ['brothers'], how: 'Two unique units attack and take no combat damage.' },
            { cards: ['hondo-ohnaka#you-better-hurry', 'savage-opress#you-must-have-your-revenge'], how: 'Every other unit Raid 1, on top of Overwhelm.' },
        ],
        sacrifice: [],
        dangers: 'Sentinels and exhaust effects slow it, and sweepers punish its small attackers. Doctor Evazan\'s Bounty readies 12 resources for whoever collects it: don\'t play him into a board that can defeat him.',
    },
    {
        deckName: 'Against the Odds',
        leaders: [
            {
                leader: 'ahsoka-tano#i-have-an-idea',
                use: 'When you play an event, exhaust her to look at the top card: play it, discard it or leave it.',
                deploy: 'Deploy at 5: Raid 1, and after each attack she looks at the top card and may play it 1 cheaper.',
                deployAt: 5,
            },
            {
                leader: 'rex#no-other-option',
                use: 'Ready an exhausted enemy unit (one that can\'t reach you, or will attack a rival) for 1 off your next event.',
                deploy: 'Deploy at 6: on attack, ready an enemy unit for 2 off your next event.',
                deployAt: 6,
            },
        ],
        style: DeckStyle.Control,
        plan: 'Event-heavy tempo: cheap removal and tricks (Open Fire, Takedown, Grenade Strike, Outmaneuver, Bombing Run) with Grit units that hit harder when damaged. Ahsoka turns each event into a look at the top card; Rex makes events cheaper and readies enemy units to attack someone else. Draw well (Kreia\'s Whispers, Mission Briefing) and finish with Tribunal and the big Jedi.',
        early: [
            'leia-organa#defiant-princess', '501st-veteran', 'heroic-renegade', 'chandrilan-sponsor', 'green-squadron-awing', 'lothcat', 'red-squadron-xwing',
            'red-five#running-the-trench',
        ],
        keep: [
            'open-fire', 'takedown', 'bombing-run', 'tribunal#grave-of-the-332nd', 'kreias-whispers', 'outmaneuver', 'anakin-skywalker#maverick-mentor',
            'fives#i-have-proof',
        ],
        resourceFirst: [
            'armor-of-fortune', 'reveal-intentions', 'wartime-refugee', 'underestimated', 'lothwolf', 'tip-the-scale', 'junior-senator', 'abandoned-the-order',
        ],
        combos: [
            { cards: ['ahsoka-tano#i-have-an-idea'], how: 'Each event lets her look at the top card and play it: chain cheap events.' },
            { cards: ['rex#no-other-option', 'chaotic-diversion'], how: 'Ready an enemy unit so it attacks a rival, not you.' },
            { cards: ['tribunal#grave-of-the-332nd'], how: '2 cheaper for each other card played this phase: play cheap events first, then every other unit gets -2/-2.' },
            { cards: ['fives#i-have-proof', 'zeb-orrelios#spectre-four'], how: 'Fives enters with another unit\'s When Played: Zeb\'s 3 damage, or Wrecker\'s 5.' },
        ],
        sacrifice: [],
        dangers: 'Light on big units, so wide boards and early pressure outlast its one-for-one removal. A unit Rex readies may attack you: ready units that can\'t reach you.',
    },
];
