/* eslint-disable forceteki/no-raw-token-text -- prose for a language model to read, never ability text the client renders */
// Track L (LLM bots): what a Diplomat bot knows about the four 2026 Twin Suns precons (TwinSunsPrecons.ts), so it plays
// its own deck to a plan and knows what each deck across the table can do. Written by Claude from the cards' text
// (2026-12-13), a draft for the group to correct: they know how the decks really play. Aggressive Negotiations has the
// notes of someone who plays it; the other three are still from the card texts alone. The model gets its own deck's guide
// in full and the other decks' threat notes.

export interface IPreconDossier {

    /** The deck's name, as `TwinSunsPrecons.ts` has it */
    deckName: string;

    /** Its two leaders' internal names, which tell a seat's deck apart at the table */
    leaders: readonly [string, string];

    /** How to play the deck: its plan, key cards, combos and political cards */
    guide: string;

    /** The deck as seen from across the table: what it does, what to fear, how to deal with it */
    threatNotes: string;
}

export const preconDossiers: readonly IPreconDossier[] = [
    {
        deckName: 'Aggressive Negotiations',
        leaders: ['anakin-skywalker#protect-her-at-all-costs', 'padme-amidala#follow-my-lead'],
        guide: `
DECK: Aggressive Negotiations (Vigilance, Command, Aggression, Heroism). Leaders Anakin Skywalker (Protect Her At All
Costs) and Padmé Amidala (Follow My Lead); base Executioner's Arena (27 HP; Epic Action: for each friendly leader unit,
deal 2 damage to a unit).

PLAN: go wide with Republic clones and tokens, then turn the wide board into attacks. Both leaders want "2 or more
friendly units entered play this phase": play two cheap units (or a unit that makes tokens) in the same phase.
- Play a unit every round: two when you can afford two, and never less than one when you have one to play.
- A Battle Droid that another player's Count Dooku gives you counts as a unit that entered play. With one unit played and
  a Count Dooku still ready, use your leaders late: the droid may be your second unit, and it is worth asking for.
- Leader sides, in this order: Anakin first, to Shield a unit that entered play; then Padmé, to attack an enemy unit with
  that same unit. The Shield stops the damage back, so the attack costs nothing.
- Deploy both in one phase, rather than Anakin the round before. With 6 resources: play a unit; deploy Padmé (that makes
  two units); Anakin's leader side Shields her; deploy Anakin, who comes in ready all the same; attack with him, which
  Shields your other unit or Padmé; attack with Padmé, and when her attack ends Anakin attacks again and gives one more.
- Early (1-3 resources): cheap bodies. 332nd Stalwart, Echo and Coruscant Guard grow with Coordinate (3+ units).
  Batch Brothers, Outspoken Representative and Yoda make Clone Troopers.
- Anakin deploys at 5 resources: a Sentinel that shields the units that entered play this phase.
- Padmé deploys at 6: when her attack ends, another unit that entered play this phase attacks, even exhausted. Her
  leader side does the same once a phase. Neither may attack bases, so use them to clear enemy units.
- Token makers: Assault Lander LAAT (2 Clone Troopers; it takes 4 damage each regroup), Drop In, Captain Rex, Jedi
  General.
- Payoffs: Clone Commander Cody (Coordinate: every other friendly unit +1/+1 and Overwhelm), Mace Windu (Ambush, readies
  when he defeats a unit), Luminara Unduli, Low Altitude Gunship, War Juggernaut. U-Wing Reinforcement at 7 plays 3 units
  free.
- Removal: Take Action (cheaper per leader unit), Fervor, Executioner's Arena, Encircle (capture), Blood Sport (2 to every
  ground unit: careful, it also kills your own tokens).

POLITICAL CARDS (things you can offer other players):
- Coruscanti Spy: heal 2 from each of any number of bases. Relief Frigate: choose a base, heal 3 from each OTHER base.
  501st Liberator, Compassionate Senator and Luminara heal a base you choose.
- Arms Deal: you and an opponent of your choice each draw 2. Chio Fain: choose 2 players, they each draw.
- Secret Marriage: Shield an enemy unit to draw a card. C-3PO (Die, Jedi Dogs!): an opponent takes control of him, and
  only opponents may use his ability; a gift that deals damage to someone else.
- Wolffe stops all base healing this phase: a threat to a healing deck.
`.trim(),
        threatNotes: `
Aggressive Negotiations (Anakin + Padmé): a wide Republic clone board. Once it controls 3+ units, Coordinate units
grow and Clone Commander Cody gives everything Overwhelm. Anakin deployed is a Sentinel that shields. Answers: sweep the
tokens (Vanquish the Legion, Bombing Run, Blood Sport) before Cody lands. It heals other players' bases a lot (Coruscanti
Spy, Relief Frigate, 501st Liberator), which makes it a natural ally.
`.trim(),
    },
    {
        deckName: 'Master and Apprentice',
        leaders: ['asajj-ventress#ambitious-apprentice', 'count-dooku#offering-aid'],
        guide: `
DECK: Master and Apprentice (Cunning, Vigilance, Command, Villainy). Leaders Asajj Ventress (Ambitious Apprentice) and
Count Dooku (Offering Aid); base Dooku's Palace (27 HP; Epic Action: play a unit from your hand, 1 less for each friendly
leader unit).

PLAN: a Separatist droid swarm with heavy control, healing bases to grow Experience.
- Battle Droid tokens: Battle Droid Escort, Confederate Courier, Poggle, Kraken (2 droids, and on attack each token unit
  +1/+1), On the Doorstep (3 ready droids), Separatist Council, Darth Sidious (a droid whenever a non-token unit is
  defeated; other Separatists +1/+0).
- Asajj Ventress attacks with a token unit (+1/+0) from her leader side. Deployed at 5 she is Hidden and gets +2/+0 once
  you have attacked with a token this phase.
- Count Dooku's leader side: choose 2 players; each heals 1 from their base and gets a Battle Droid. You may choose
  yourself. Deployed at 7: Restore 2 and 2 droids on each attack.
- A base healed this phase powers Dooku's Solar Sailer (Experience to another Separatist).
- Control: Cad Bane (captures up to 3 units with 8 or less HP in all), Count Dooku (Darth Tyranus: defeat a unit with 4 or
  less HP), Devastating Gunship, Merciless Contest (each player defeats one of their own non-leader units: offer a token),
  Kouhun Assassination, Traitorous (steal a unit costing 3 or less), Take Captive, Encircle, Fortune and Glory, Ziro the
  Hutt, Vanquish the Legion, No Good to Me Dead.
- Late threats: Kalani, Invincible, Trident Assault Ship, General Grievous (+1/+1 per resource you control), B2
  Legionnaires.

POLITICAL CARDS:
- Count Dooku's leader action: heal and a Battle Droid for you and one other player. The best ally gift in the deck, and
  worth most to a player with Anakin and Padmé who has played one unit this phase: the droid turns both leaders on.
- Lom Pyke: each opponent may heal 5 from their base, and you get 2 Experience tokens for each who does.
- Kouhun Assassination: an opponent of your choice may discard a card; if they do, a unit gets -8/-8. Ask a rival of
  the target to pay for it.
- Relief Frigate, Coruscanti Spy, King Katuunko (every unit gains Restore 1), The Client and Top Target (bounties that
  heal) all heal others' bases. Wartime Profiteer and Emissary's Sheathipede let each opponent ready a resource when they
  die. C-3PO is a gift to an opponent.
`.trim(),
        threatNotes: `
Master and Apprentice (Ventress + Count Dooku): a Battle Droid swarm with captures and removal (Cad Bane, Count Dooku
Darth Tyranus, Merciless Contest, Traitorous). It grows when bases are healed, and Count Dooku's leader side heals and
gives a droid to two players of its choice: it buys allies. Late it lands Kalani, Invincible and General Grievous.
Answers: stop base healing (Wolffe, Confederate Tri-Fighter) and sweep the tokens.
`.trim(),
    },
    {
        deckName: 'Blood Brothers',
        leaders: ['maul#collective-ambition', 'savage-opress#you-must-have-your-revenge'],
        guide: `
DECK: Blood Brothers (Command, Villainy, Aggression, Cunning). Leaders Maul (Collective Ambition) and Savage Opress (You
Must Have Your Revenge); base Sundari Palace (27 HP; Epic Action: for each friendly leader unit, resource a card from your
hand and ready it, then defeat that many resources when the regroup phase starts: a burst of resources for one turn).

PLAN: keyword-heavy Underworld and Mandalorian aggression that turns into Overwhelm damage to bases.
- Savage Opress leader side: your most powerful unit has Overwhelm. Deployed at 6 resources he has Raid 3 and Overwhelm,
  and every other friendly unit has Overwhelm too: excess damage from attacking units spills onto bases.
- Maul's leader action: a unit with more different keywords than Experience tokens gets an Experience token and 1
  damage. Use it on your keyword units (Gar Saxon has 4: Hidden, Overwhelm, Raid 2, Restore 2), or to finish a 1-HP enemy.
  Deployed at 7 he does it on deploy and on every attack.
- Hidden attackers (Aurra Sing, Shin Hati, Urrr'k, Charging Phillak, Pre Vizsla) can't be attacked the phase they come
  in. Saboteur (Pre Vizsla, Devaronian Doorbuster, Seventh Sister, Guavian Antagonizer) ignores Sentinels.
- Big threats: Krayt Dragon (10/10; whenever an opponent plays a card, damage equal to its cost to their base or a ground
  unit), Maul (Shadow Collective Visionary), Savage Opress (Monster), Hondo Ohnaka (every other unit Raid 1), Thralls of
  the Coven.
- Removal: Backed by Black Sun, Backed by the Pykes, Take Action, Fervor, Ziton Moj (1 damage to a unit of every player),
  Ruthless Raider (2 to an enemy base and 2 to an enemy unit), Legal Authority and Fortune and Glory (captures).
- Brothers: attack with up to 2 unique units, and they take no combat damage.

POLITICAL CARDS:
- Arms Deal (you and an opponent of your choice draw 2), Lom Pyke (each opponent may heal 5; you gain Experience), Reveal
  Intentions, Coruscanti Spy.
- Wartime Pirate: on attack, an opponent of your choice deals 1 damage to a unit. Wartime Mercenaries and Wartime
  Profiteer reward an opponent when they die.
- Confederate Tri-Fighter: bases can't be healed while it lives. A threat against healing decks, and a bargaining chip.
- Careful with bounties: Doctor Evazan's bounty readies up to 12 resources for whoever collects it.
`.trim(),
        threatNotes: `
Blood Brothers (Maul + Savage Opress): aggressive, keyword-heavy units that get Overwhelm once Savage Opress deploys at 6
resources, so every attack on a unit also hits a base. Hidden and Saboteur units get past blockers. Krayt Dragon (9) punishes
every card its opponents play. Ziton Moj damages a unit of every player. Confederate Tri-Fighter stops all base healing.
Answers: kill units before Savage deploys, and keep Sentinels in its way.
`.trim(),
    },
    {
        deckName: 'Against the Odds',
        leaders: ['ahsoka-tano#i-have-an-idea', 'rex#no-other-option'],
        guide: `
DECK: Against the Odds (Cunning, Heroism, Aggression, Vigilance). Leaders Ahsoka Tano (I Have an Idea) and Rex (No Other
Option); base First Battle Memorial (27 HP; Epic Action: for each friendly leader unit, give an Experience token to a
unit).

PLAN: events and tempo. Many cheap events, removal and tricks, with Grit units that hit harder when damaged.
- Ahsoka's leader side: when you play an event, exhaust her to look at the top card and play it, discard it or leave it.
  Deployed at 5: Raid 1, and when her attack ends you look at the top card and may play it 1 cheaper.
- Rex's leader side: exhaust him and ready an exhausted enemy unit, and your next event this phase costs 1 less.
  Deployed at 6: on attack you may ready an exhausted enemy unit for 2 off your next event. Readying an enemy unit lets
  it attack someone else: a deal to offer.
- Removal: Open Fire (4), Takedown (5 or less HP), Piercing Shot, Grenade Strike, Remove the Chip, Take Action, Hello
  There, Bombing Run (3 to every unit in an arena), Vanquish the Legion, Zeb Orrelios, Wrecker.
- Tempo: Outmaneuver (exhaust an arena), Evade Arrest, The Axe Forgets, Beguile, Bamboozle, Surprise Strike, Shoot First.
- Card draw: Kreia's Whispers, Mission Briefing, Arms Deal, Red Squadron X-Wing, Anakin Skywalker (Maverick Mentor),
  Ki-Adi-Mundi.
- Big finishers: Tribunal (10, 2 cheaper for each other card played this phase; every other unit -2/-2), Fives (copies
  another unit's When Played), Depa Billaba, Obi-Wan (Following Fate).

POLITICAL CARDS:
- Chaotic Diversion: ready an enemy unit that can't attack you or your units this phase, so it attacks someone else.
  Rex does the same. The deck's best way to point another player at a rival.
- Mission Briefing (choose a player: they draw 2), Arms Deal, and Yoda (Old Master: when defeated, any number of players
  draw a card) are gifts.
- Ahsoka's Lightsabers give a Shield to an enemy unit, a gift with a discount. Relief Frigate heals every base but one.
- K-2SO (Cassian's Counterpart) when defeated: each opponent takes 3 base damage or discards a card.
`.trim(),
        threatNotes: `
Against the Odds (Ahsoka + Rex): an event-heavy tempo deck with plenty of removal (Open Fire, Takedown, Bombing Run,
Outmaneuver) and card draw. Rex and Chaotic Diversion ready other players' units so they attack someone else, so it
is good at pointing the table at a leader. Late, Tribunal gives every other unit -2/-2. Answers: pressure its base early;
it is lighter on big units than the others.
`.trim(),
    },
];

/** The dossier of the precon whose leaders a player has, if it is one of the four */
export function findPreconDossier(leaderInternalNames: readonly string[]): IPreconDossier | undefined {
    return preconDossiers.find((dossier) => dossier.leaders.every((leader) => leaderInternalNames.includes(leader)));
}
