# Card audit: every card, checked for three and four players

The user's request (2026-12-29): go through every card, note the ones that might be a problem, test how they work, and fix
them. A card is judged by its printed text.

## Why another pass
The earlier sweeps followed Karabast's checklist (`../twin-suns/test-research/card-notes.json`). It lists Time of Crisis,
Rhydonium Detonation, Governor's Shuttle and Wrecker as needing no test, and all four were wrong. So this pass starts from
the printed text of every card; the checklist is a second opinion.

## The size (2,153 cards with code, counted by a rough text match)
| Group | Cards | Named in a 3–4 player or 2v2 spec |
|---|---|---|
| **A.** Text names other players, bases, decks, hands or a card's controller | 411 (63 without checklist notes) | 95 |
| **B.** Text says only "enemy", "friendly" or "you control" | 762 | 70 |
| **C.** Neither | 980 | not counted |

## How
1. **List.** A script sorts every card by the wording of its text ("each player", "an opponent chooses", "its controller",
   "each enemy unit", "defending player", ...) and flags code that doesn't fit the wording.
2. **Play.** A script plays each flagged card in a 3-player game and in 2v2, and records who is asked, whose cards they are
   offered, and what changed. A first try on about twenty cards found the "they control" bug below.
3. **Read.** The record is compared with the printed text, and with the rules where the text isn't enough. Each card gets
   a verdict: right, wrong, or unsure. The unsure ones go to the user.
4. **Fix by family.** One fix in the engine or a shared helper where cards share a wording, and a spec for each fix.
5. **Keep the list.** A file with each card's verdict, so nothing is checked twice and a new set only adds its own cards.

Group A first, by wording; then B, where a script can check most cards; then a sample of C.

## Fixed so far (branch `card-audit`)
- **"Each player chooses a unit"** (`eachPlayerSelectsAUnit`): Time of Crisis, Rhydonium Detonation, Governor's Shuttle,
  Wrecker, and Merciless Contest before them. Each asked for one opponent.
- **"An opponent chooses a unit they control"** (`CardTargetResolver`): the chosen opponent could choose a third player's
  unit. Every card that uses the wording's usual form, such as Power of the Dark Side, Avenger, Grand Admiral Thrawn,
  Jabba's Rancor and Separatist Harbinger.
- **"Unless its controller ..."**: I Am Your Father, A Precarious Predicament and Dedra Meero asked for an opponent first,
  who then answered for a unit that could be someone else's.

## Known, still to do
- Each opponent makes their own choice, but one is asked: K-2SO (Cassian's Counterpart), Giant Gorax, Emissary's
  Sheathipede, Wartime Profiteer, Lom Pyke, Wartime Refugee, Ziton Moj, Mother Talzin (noted on 2026-12-03; recheck).
- The TSTODOs in `PROGRESS.md`: The Wrong Ride, Scanning Officer, Breach, Impropriety Among Thieves, Vermillion.
