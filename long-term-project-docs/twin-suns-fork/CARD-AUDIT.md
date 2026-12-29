# Card audit: every card, checked for three and four players

The user's request (2026-12-29): go through every card, note the ones that might be a problem, test how they work, and fix
them. A card is judged by its printed text. The work is on the branch `card-audit`; each fix has a spec, and the git log
says what each commit changed.

## Why another pass
The earlier sweeps followed Karabast's checklist (`../twin-suns/test-research/card-notes.json`). It lists Time of Crisis,
Rhydonium Detonation, Governor's Shuttle and Wrecker as needing no test, and all four were wrong. So this pass started from
the printed text of every card, and the checklist was a second opinion.

## The size
| Group (`tools/card-audit-list.js`) | Cards | How far it was checked |
|---|---|---|
| **A.** Text names other players, bases, decks, hands or a card's controller | 423 | every card's text read beside its code |
| **B.** Text says only "enemy", "friendly" or "you control" | 760 | the same |
| **C.** Neither | 970 | the same |

Every card was also played by the tool below, several times. Reading was finished on 2026-12-29, so only cards that came in
after that day still have to be read.

## How it was done
1. **Read by wording.** `tools/card-audit-list.js` puts the printed text beside the code, for one wording at a time.
   `tools/card-audit-checks.js` lists the cards where the two use different words or numbers.
2. **Play every card.** `tools/play-every-card/run.js` plays each card with random answers in three-player and 2v2 games,
   and lists what stops a game. Its variants set up what random play seldom reaches: Clones, stolen units, a second copy
   of a unique unit, defeats that are replaced, players eliminated in the middle of an ability, a card that left play before
   its own ability resolves, and an attack on two units. It finds crashes, not wrong rules.
3. **Fix by family,** in the engine or a shared helper where cards share a wording.

## What was wrong, by family
- **Who chooses, and among whose cards.** "Each player chooses" asked one opponent; "an opponent chooses a unit they
  control" offered a third player's units; "unless its controller" asked an opponent first.
- **"An opponent" in a condition** looked at one opponent, or at all of them added together. "That opponent" in the same
  ability could be another one.
- **2v2: whose cards.** "Friendly" left out the teammate's resources, Credit tokens and units (also those that pay a cost);
  "you control" took them in; "a player" left the teammate out.
- **An attack on units of two opponents:** many cards used the first defender or the first defending player only.
- **An attack nested in an attack:** the outer attack lost "while attacking" abilities, Raid and "for this attack" effects.
- **A card that left play before its ability resolves:** about 60 cards stopped the game or used the wrong unit.
- **Stolen, copied and replaced:** once-per-round limits after a change of control; Pilots that change sides; a Clone's
  name, cost and traits after it is defeated; a replaced defeat (L3-37, Luke Skywalker as a Pilot) counted as a defeat.
- **"This phase":** the first card you play, what was defeated as a unit or as an upgrade, and players eliminated since.
- **Another player's card that you play** (Obi-Wan Kenobi, Mother Talzin, A Fine Addition): "if you ..." looked at its owner.
- **Group C** had few: its cards say nothing about other players. What was wrong there was a Clone that left out the unit it
  copied, an attack nested in an attack, and one card that acted a moment too early.

Many of these change two-player games as well. The rulings behind them are in `RULES.md`.

## For whoever writes or changes a card
| Instead of | Use | Because |
|---|---|---|
| `context.source` as "this unit" in a triggered ability | `context.thisUnit` | the card may have left play, or be a Clone that reverted |
| `context.source.parentCard` as "attached unit" | `context.source.attachedUnit`, and check that there is one | an upgrade that is no longer attached has no attached unit (official, 2025-09-29) |
| `game.currentAttack` in an On Attack ability | `context.event.attack` | another attack may be nested in this one |
| `isAttacking()` alone for the attack a unit is in | `attackAsAttacker` / `attackAsDefender` | a unit can be in an outer and a nested attack at once |
| `attack.getSingleTarget()`, one defending player | `attack.getAllTargets()`, `attack.getDefendingPlayers()` | one attack can have two defenders, of two opponents |
| `RelativePlayer.Self` in a selector for "you control" | `controller: (context) => context.player` | `Self` means friendly, which takes in the teammate |
| `getArenaUnits()` for "friendly units" | `getFriendlyArenaUnits()` | the first is only the player's own |
| `context.player.opponent` | `chooseOpponent`, or a check of each opponent | there may be three |
| the live card after it was defeated | `cardStates.getLastKnownProperties(card)`, with `usesLkiRegistry` on the class | a defeated Clone is a Clone again |
| the live card in a "this phase" watcher's entry | the traits, aspects and type the entry recorded | the same: the card may have changed or left play |
| `this` for the card itself | `context.source` | in a Clone's copy of the ability, `this` is the card it copied |
| `context.source.controller` in an event | `context.player` | an event stays its owner's while another player plays it |
| `onAttackEnd: () => true` in an ability a unit gains for an attack | compare `event.attack.attacker` | the attack that ended may be a nested one |
| `damage({ amount })` for "a unit deals damage" | also `source: <the unit>` | the unit is responsible for it, not the card with the ability |
| `DamageType.Combat` alone for "deals combat damage" | also `DamageType.Overwhelm`, with `collectiveTrigger` | if the defender is gone, all the damage is Overwhelm damage |

A card's own "costs less if you ..." is judged for the player who pays for it: use `context.player` in its `condition`.

Two options for constant abilities: `conditionReadsStats` when the condition reads power or HP that other abilities change,
and `canBeMetByEachOther` when two abilities could each meet the other's condition (CR 7.3.3.a says they don't).

## Known gaps
- **A Pilot guarding captured cards who becomes an upgrade** should keep guarding them. The client can't show captured
  cards on an upgrade yet, so the specs are disabled (Corvus, L3-37).
- **Evidence of the Crime** can't choose an upgrade on a base (also open at Karabast).
- **"That card's cost"** for a Clone that was played and has already left play (Krayt Dragon, Quinlan Vos, Tactical Droid
  Commander, Tobias Beckett, Grogu (Charming Companion)) is Clone's own cost.
- **Cad Bane (Hostage Taker)** looks at one defending player when a unit attacks units of two opponents.
- **Needless questions:** some cards ask which opponent when the answer changes nothing (Poe Dameron (Quick to Improvise),
  Mon Cal Cruiser, Old Access Codes, It's a Trap, Cham Syndulla, Ima-Gun Di, Surveillance Cruiser, Talzin's Shuttle, Helix
  Starfighter, Elzar Mann, Vanguard Droid Bomber, General Veers, Defiant Scrapper).
- 18 cards of the unreleased set SKY have text but no code yet; Karabast is still adding them.

## After each merge from Karabast
1. `node long-term-project-docs/twin-suns-fork/tools/play-every-card/run.js --all` (about 15 minutes), after a build.
2. `node long-term-project-docs/twin-suns-fork/tools/card-audit-checks.js`, and read the new cards it lists.
3. Read each new card of group A beside its text (`card-audit-list.js --group A --names ...`).
