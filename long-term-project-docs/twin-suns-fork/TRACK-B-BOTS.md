# Track B — Bots: progress log

The bots' own log, apart from `PROGRESS.md`. The plan is in `ROADMAP.md`, "Track B — Bots". Newest entry first.

The bots were built on branch `ts/bots` and merged into `main` on 2026-12-04, so they ship with every deploy (still off
unless the server sets `BOTS_ENABLED=true`). Further bot work (B4) branches from `main` like any other work.

**Running self-play:**

```bash
npm run build
```

```bash
npm run bot-selfplay -- --games 12 --players 4
```

---

## 2026-12-15 — The first play test with notes

The user played one game on the play test (their Luke and Leia deck against a Diplomat, Normal and Random; the Diplomat,
whose moves are Hard's, won) and left seven notes: four on what they resourced and why, three on bad bot moves.

**Their resourcing against the bot's** (each hand ranked as Normal ranks it, the most wanted resource first; Hard
resources as its Normal does):

| When | The user resourced | Normal as it is | Reading the profiles | Reading Claude's plan |
|---|---|---|---|---|
| Setup, 2 cards | Phoenix Squadron Fighters, Green Leader | Phoenix Squadron Fighters, Nightfall | the same | the same |
| Round 1 | Alphabet Squadron U-Wing, "to save Home One for later" | Home One | Home One | Nightfall |
| Round 3 | Consular Security Force | Home One | Consular Security Force | Admiral Ackbar (tied with Biggs and the Security Force) |
| Round 4 | Stay on Target ("no Vehicle in play to use it") | Home One | Stay on Target | Biggs (tied with Stay on Target and Chewbacca) |

- **As it is, the bot resources the card furthest out of reach**, Home One at 8, at every chance: the very card the user
  holds for later. Reading the profiles agreed with the user twice in four, the plan never (it keeps Home One, but it
  keeps the U-Wing too, and breaks ties by the order of the hand).
- **Nightfall** (1 damage; with an Endor base, an attack at +2/+0) is the second card every version resources in setup.
  The user kept it and attacked with it on their Endor base. Read alone, without the deck's base, the card looks weak:
  reading the profiles rated it even less worth keeping.
- Four notes are too few to tune by; they say where to look.

**Bad bot moves:** the Diplomat (Hard's moves) used Anakin's leader action with no legal target, and then Padmé's to no
effect, rather than pass. Its two offers the user couldn't take up are in `TRACK-L-LLM-BOTS.md`.

- **Why:** both need two friendly units that entered play this phase, and its one had been defeated. The game asks
  whether to use an ability it says will have no effect; Normal backs out, but Hard tries the answers Normal declines
  (`tryDeclinedAnswers`, B6), and "Use it anyway" exhausted the leader to no effect, which scored level with passing.
- **The fix (the user's call):** Hard tries no other answer at that prompt (`asksToConfirmNoEffect`, shared with
  Normal). `HardPositions.spec.ts` has the position, which fails without it.
- **Self-play** (`--decks lists`, two Hards and two Normals, the build before the fix and the build with it on the same
  240 games): Hard won 31.2% of its seats with the fix and 30.6% without, +0.6 ± 3.0 points a seat, game by game, and was
  eliminated in 105 of 480 seats rather than 118. Leader actions used with no legal target: 118 log lines without the fix
  (Saw Gerrera, Anakin, Asajj Ventress, Leia), none by Hard with it. Normal used Vel Sartha's so twice, in both builds:
  that action doesn't ask first.

---

## 2026-12-14 — B6: reading the cards

The user's direction (2026-12-14): a bot that knows what its cards do and plays any decklist decently, ahead of Track L's
voices. Hard valued a unit by its stats alone and a card in hand by how many there were. The plan is in `ROADMAP.md`, B6.

### The card profiles

The model on the user's PC (gemma4:12b, Ollama) read every implemented card once, bases aside, and filled in a profile
(`server/game/bots/cardSense/`):

| Field | Values | What it says |
|---|---|---|
| `threat` | none, minor, moderate, major, severe | What the card's lasting abilities do while it is in play, beyond the stats and keywords Hard counts already (power, HP, Sentinel, Overwhelm, Saboteur, Grit, Raid, Restore). When Played and When Defeated don't count: they happen once. |
| `kill` | avoid, normal, high, urgent | How keen an opponent should be to defeat it: avoid for a unit whose When Defeated hurts its killer (K-2SO, Cassian's Counterpart) |
| `keep` | resource, low, medium, high, key | How much it is worth keeping in hand rather than as a resource |
| `timing` | early, any, on-target, reactive, late | When it is best played |
| `roles` | attacker, defender, engine, removal, … | What it does for its deck |
| `why` | a line | For people to read and correct |

- **The prompt** (`CardProfilePrompt.ts`): the rules of Twin Suns in brief, what each field means, and eight worked examples
  (Rancor Keeper, K-2SO, Patrolling V-Wing, Rukh, Shoot Down, Superlaser Blast, Grand Moff Tarkin, Jedi Lightsaber).
- **What lasts in play:** a unit's text is split before the model reads it: When Played, When Defeated and the like, the
  keywords Hard counts, and reminder text on one side, everything else on the other (`lastingText`). The model is shown
  the lasting part as such, and a unit with none gets threat none whatever the model says. Without it, two pilots rated
  Home One "major" (Sentinel and a When Played heal) and Cad Bane, Hostage Taker "major" (a When Played capture).
- **The data** (`CardProfileData.ts`) is generated by `node scripts/bot-read-cards.js --write` from the answers, one
  line a card. Corrections go in `CardProfileCorrections.ts`, read over it and kept when the cards are read again. The
  first: Galen Erso, Destroying His Creation, threat none and kill avoid (he is made to be given away).
- **The run:** 2,113 cards in 35 minutes (about 1 s a card, the prompt's prefix cached), 0 failures. 2,080 read by the
  model, 8 the worked examples, 24 without text; one unit's threat set to none for having no lasting text.

| | | | | | |
|---|---|---|---|---|---|
| **threat** | none 1,057 | minor 243 | moderate 593 | major 183 | severe 37 |
| **kill** | avoid 83 | normal 1,370 | high 607 | urgent 53 | |
| **keep** | resource 1 | low 117 | medium 1,383 | high 401 | key 211 |

### How Hard reads them

- **`cardThreat`** (board score weight): a unit in play is worth its stats plus its threat in points (`THREAT_POINTS`:
  none 0, minor 1, moderate 2.5, major 4, severe 6; a vanilla 3/3 is worth 9), on whichever side it is.
- **`cardKeep`**: a card in hand is worth `handCard` (2) plus its keep value (`KEEP_POINTS`: resource −1, low −0.5,
  medium 0, high 1, key 2).
- **`cardProfiles`** (Hard's option, passed to its Normal): resources the cards less worth keeping first
  (`RESOURCE_SHIFT` on `resourcePreference`).
- **`profileMulligan`** (the same): in the opening hand, only the cards to play as soon as they can be paid for (timing
  early or any) count as plays for the first turns. Normal keeps a hand with two.
- **`kill`** (with `cardProfiles`): see below.

All are off by default until measured.

### The play test's notes, as test positions

- **The Note box** (`MoveNotes.ts`, the client's `MoveNoteBox`): on a server with `BOT_NOTES_DIR`, a player saves why they
  are about to move (My move: the moves they make next are added), or what a bot should have done (Bad bot move: the bots'
  last six moves, each with the board before it). Each note is a JSON file with the board from the player's seat, their
  choices and the log, listed in `notes.md` by day.
- **`NotePositions.spec.ts`** (runs only with `BOT_NOTES_DIR` set) sets each note's board up with the player to act,
  lets each version of Hard play its whole action there, and writes `agreement.md` beside the notes: at how many notes it
  took the player's action, click for click, and at how many only its first click. A note on another prompt than the
  action (a mulligan, a target) is left out, as a board can't be set up partway through one.

### The user's decks, as positions: Hard never took an action that costs a friendly unit

`PlayerDeckPositions.spec.ts` sets up the plays the user describes for their decks (`PlayerDecks.ts`) and lets Hard take
one action. Deploying Luke at 7 resources and Leia's two attacks it already played. With Krennic and Thrawn, it never
defeated a spent K-2SO, Cassian's Counterpart for a Credit (3 damage to each opponent's base, twice with Thrawn, 6 each),
and claimed Blast instead (1 each), though the Krennic line scored 3 points more.

- **Why:** Hard tries each action with its Normal answering the follow-up prompts. Normal won't pay a cost that defeats a
  friendly unit, so it backed out at Krennic's prompt, and Hard threw the try away: it had no score, and no answers to
  try instead. Every action whose cost is a friendly unit (Krennic, and any card like him) was out of Hard's reach.
- **The fix (`tryDeclinedAnswers`, on by default):** when Normal backs out, Hard queues the answers it declined there, after
  the actions not yet tried. Without look-ahead, Hard then finds the Krennic line.
- **Looking ahead it still claimed Blast:** it played the opponents' replies as Normal, whose Wampa then attacked K-2SO and
  defeated it, giving the bot the same 6 damage for free. No player would: K-2SO is rated kill avoid.
- **`KILL_POINTS`** (read when `cardProfiles` is on): Normal's attack on a unit it defeats gains the unit's kill rating
  besides its value (avoid −12, normal 0, high 3, urgent 6), and Hard's model of the other players is that Normal too.
  Reading the cards, looking ahead, Hard defeats K-2SO with Krennic.
- **Saw Gerrera:** reading the cards, Hard sends a Battlefield Marine through Saw's action when the 2 more damage defeat a
  unit worth it (Rancor Keeper), and otherwise attacks a base. Hard as it was attacked a base in both.
- **Still missing:** Krennic on a spent Battle Droid token, which the user always does. Hard values the 1/1 at 3 points and
  a Credit at 1, so it claims Blast. A higher `creditToken` weight is for self-play to decide, or the user's notes.
- **Krennic's unit side** (the user, 2026-12-15: huge with another high-power unit, as its When Deployed hit deals damage
  without attacking, in either arena): with a spent Devastator and an enemy Home One at 7 resources, Hard deploys him and
  the Devastator's 9 defeats Home One, with or without the cards or look-ahead. But with only a Battlefield Marine to hit
  with, it deploys him all the same, for 3 damage that defeats nothing. He deploys once a game (an Epic Action), and
  three moves ahead Hard can't see a bigger hit to come.

### A plan for any decklist: a trial (step 5)

The model wrote a plan for each of the seven decks of `--decks lists` from the cards' text and profiles: how the deck wins,
how to use each leader and at how many resources to deploy it, the cards to play early, to keep and to resource first,
combos, its own units worth defeating, and what it fears (`llm-bakeoff/b6/deck-plans.js`, gitignored; about 13 s a deck,
8,000 tokens in). The outlines are plausible: the Krennic deck's plan has Thrawn repeating When Defeated abilities and
Krennic's Credits paying for big units, and Luke deploys at 7. The details are often wrong:

- Thrawn "kept on his leader side": his unit side repeats a When Defeated ability once a round too, without exhausting.
- Leia's leader side "doubles the power of Rebel units" (it attacks with two of them).
- Combos in an order the rules don't allow: equip Luke's Jedi Lightsaber (which does give a Luke Sentinel), "then use his
  When Played ability", which happened when he was played.

Hard's search already judges, one action at a time, what such a plan would tell it (deploying a leader, defeating its own
units), and better than these plans. So Hard doesn't read the model's plans. They are drafts for people to correct, and
later the Diplomats' guide to a deck that is not one of the precons.

### The seven decks' plans, written by Claude (`DeckPlanData.ts`)

The user asked (2026-12-14) for Claude to write the plans instead, with more context and judgment than the model on
their PC. One plan for each deck of `--decks lists` (the four precons and the user's three decks), from the cards' text,
the precons' dossiers and the user's notes on their decks, in the model's shape (`DeckPlan.ts`, by internal names): how
the deck wins, each leader's use and when to deploy it, up to 8 cards to play early, to keep and to resource first,
combos, up to 6 of its own units to defeat on purpose, and what it fears. `DeckPlans.spec.ts` checks that each deck has
one and that it names only its deck's cards (and the Battle Droid token).

- **What Hard reads (`deckPlans`, off by default until measured):** its Normal resources the plan's cards to resource
  first before anything (`RESOURCE_SHIFT` as for a card rated resource) and keeps the cards to keep (as key), over the
  profiles; and its mulligan counts as plays for the first turns the plan's early cards, and the cheap cards (3 or less)
  not to resource first. Krennic and Thrawn resource Armor of Fortune (a Plot card) and keep Eye of Sion, where Normal
  resourced Eye of Sion for being out of reach.
- **Not read yet:** when to deploy each leader (Hard deploys when its search finds it pays, and valuing its own leaders
  in reserve made it deploy later and win less), and the units to defeat on purpose (Hard tries those actions itself now).
- **The model's plans against Claude's** (`llm-bakeoff/b6/grade-plans.js`, which also writes each deck's two plans side
  by side): the same style for 2 of 7 decks (the model calls nearly every deck midrange); the same deploy point for 9 of
  14 leaders, within one resource for 11. Of Claude's picks, the model picked 43% of the early cards, 45% of the cards to
  keep, 29% of the cards to resource first and 62% of the units to defeat, with 11 contradictions (a card one keeps and the
  other resources first). The largest disagreement: for Krennic and Thrawn, the model deploys Krennic at 7 and keeps Thrawn
  on his leader side; Claude keeps Krennic's Credit engine on the leader side and deploys Thrawn at 6, whose unit side
  repeats a When Defeated ability once a round as his leader side does. For the user to settle. **Settled (2026-12-15):**
  the user rates Krennic's When Deployed hit highly, so Claude's plan deploys him at 7 or later, once a big unit of his can
  defeat a big enemy unit with it.
- **The model's instructions, a second version** (`deck-plans-v2.js`): that a leader deploys for free and comes back to its
  leader side when defeated, that most leaders deploy as soon as they can, that Plot and Smuggle cards go to the resources
  first, and what each list and style is for. Against Claude's plans: deploy points within one resource 12 of 14 (from
  11), resource-first picks 42% (from 29%), early 46% (43%), keep 48% (45%), contradictions 7 (from 11), units to defeat
  11 of its 28 picks among Claude's 21 (13 of 42). Better, not yet good: it still calls six decks midrange, and more
  tuning against Claude's plans would teach it Claude's taste rather than the game.

### Reading the cards again: Pilots, and "avoid"

Checking the profiles of the seven decks' cards turned up two faults in the reading, both fixed in the prompt and the
cards read again (the model's other answers stand):

- **Pilots were read without their Pilot text** (`pilotText`, a field of its own in the card data): 32 implemented cards,
  read as plain units. The model now gets it ("As a Pilot: ..."), and rates the unit's threat on its own text. Darth
  Vader, Scourge of Squadrons went from keep low ("a plain unit") to high.
- **"Avoid" for nearly any When Defeated:** 74 units, among them Executor (12/12; three TIE Fighters when defeated), Ant
  Droid (a card), and backwards cases: Wartime Profiteer and Emissary's Sheathipede, whose deaths help the players who
  defeat them, and the Bounty units, whose bounty goes to whoever defeats them. At −12 points, avoid kept Normal off
  small units for good. The prompt now keeps avoid for a When Defeated that pays its controller more than the unit is
  worth, or badly hurts its killer, and rates a Bounty high. The 264 cards with When Defeated, Bounty, Plot or Smuggle
  text, or rated avoid, were read again (5 minutes, 0 failures). Avoid went from 83 cards to 29. The model still missed
  the Bounty rule and some small When Defeated abilities: 27 kill ratings were corrected by hand
  (`CardProfileCorrections.ts`), 19 to normal and 8 to high. With the corrections, kill: avoid 9, normal 1,419, high 632,
  urgent 53; keep: resource 1, low 103, medium 1,390, high 409, key 210.
- **Plot and Smuggle cards** can be played from the resources, so Normal reading the profiles resources them first
  unless they are key (`resourceShift`), whatever the model read.

### Move now

The lobby state names the bot thinking about its move (`thinkingBotId`); a player of the game may send `hurryBot`, and the
bot stops at its next slice and plays the best it has found (`IBotThinking.hurried`, which Hard reads). The client shows
"<bot> is thinking… Move now" at the top while one does.

### Results

All in self-play, four bots, `--decks lists` (each game four different decks of the seven), every deal played once in
each seat order; ± is the 95% interval of the paired difference in win share against the baseline on the same deals.

**More tries and the mulligan** (`b6-tries.json`, 480 games, frozen build, 8 games at a time):

| | Won | Eliminated | Won, against Hard as it was |
|---|---|---|---|
| Hard as it was (40 tries) | 25.7% | 34% | |
| 100 tries | 23.9% | 33% | −1.8 ± 5.4 |
| The profiles' mulligan | 24.4% | 32% | −1.3 ± 4.0 |
| Both | 25.9% | 31% | +0.2 ± 5.4 |

Neither measurably helps (main effects: 100 tries −0.2, the mulligan +0.4). The 100 tries are capped by the time Hard
has to try them (3 s a move, 60% of it for tries), on a PC running 24 games at once: an action window took 2.5 s with
100 tries against 2.0 s with 40, nowhere near 2.5 times as long, so the cap stopped them first. A test of more time would
raise `maxThinkMs` with them. Neither becomes a default.

**More thinking time** (`b6-time.json`, 480 games, the second reading of the cards, 8 at a time):

| | Won | Eliminated | Won, against Hard now | Eliminated, against it | An action window |
|---|---|---|---|---|---|
| Hard now (40 tries, 3 s) | 23.1% | 34% | | | 1.8 s |
| 100 tries, 6 s | 26.0% | 31% | +2.8 ± 3.7 | −2.9 ± 4.3 | 2.2 s |
| 200 tries, 10 s | 23.9% | 31% | +0.8 ± 4.3 | −3.3 ± 4.6 | 2.2 s |
| 100 tries, 3 s | 27.0% | 29% | +3.9 ± 3.8 | −4.8 ± 4.3 | 2.2 s |

The three took the same time: neither the time nor the tries stopped them, but running out of actions and answers to try.
So they are one version, measured three times, leaning stronger (+0.8 to +3.9) and eliminated less (−2.9 to −4.8), none
beyond the noise; and 100 tries was −1.8 ± 5.4 in the first run, on a busier PC.

**To settle it** (`b6-confirm.json`, 480 games, the build with the fix below, 12 at a time): two seats of Hard now and two
with 100 tries in every game. Each version's two seats together: 100 tries won −1.6 ± 4.2 points a seat, and was
eliminated −2.8 ± 4.5. The two seats of Hard now, the same bot, differed by +2.7 ± 3.4 from each other: the size of the
noise. Over the three runs, 100 tries won about +0.7 ± 2.5 more, for a quarter more thinking time (1.4 s an action
window against 1.1 s here). It was eliminated a little less in every run (−1.3, −4.8, −2.8), and won no more. **The
default stays at 40 tries.**

**The card weights** (`b6-variants.json`, 960 games, the first reading of the cards, 12 games at a time):

| | Won | Eliminated | Won, against Hard as it was |
|---|---|---|---|
| Hard as it was | 26.4% | 33% | |
| A unit worth its threat (`cardThreat`) | 23.9% | 34% | −2.5 ± 4.2 |
| A card in hand worth its keep value, and resourcing by it (`cardKeep`) | 26.5% | 30% | +0.2 ± 4.0 |
| Both | 23.2% | 33% | −3.1 ± 4.1 |

Valuing units by their threat makes Hard weaker, nearly beyond the noise with both. Not checked, but likely: the threat
points (up to 6, two thirds of a 3/3) outweigh the stats, so it plays to keep and defeat the units the profiles call
dangerous rather than for the board and the bases. Neither weight becomes a default; `cardThreat` would need far smaller points, or
only a severe threat, to be worth trying again.

**The decks' plans, and the cards read again** (`b6-plans.json`, 480 games, 8 at a time; "the profiles" here are
`cardProfiles` alone, the resourcing and the kill ratings, without the weights):

| | Won | Eliminated | Won, against Hard now |
|---|---|---|---|
| Hard now | 25.1% | 33% | |
| Resourcing and the mulligan by the deck's plan | 24.5% | 33% | −0.6 ± 5.7 |
| The profiles, read again with the corrections | 26.6% | 31% | +1.5 ± 6.0 |
| Both | 23.8% | 32% | −1.3 ± 5.6 |

No change beyond the noise, either way. By deck, a deck's own plan moves its win share by −6 to +7 points, on 67
games a cell: noise too. The plans stay off until the user has corrected them; they cost nothing in time.

**Trying the answers Normal declines** (`b6-declined.json`, 480 games, the first reading of the cards, 4 at a time):

| | Won | Eliminated | Won, against Hard as it was |
|---|---|---|---|
| Hard as it was (never tries what Normal declined) | 25.9% | 33% | |
| Trying what Normal declined (`tryDeclinedAnswers`, the new default) | 26.5% | 33% | +0.5 ± 5.8 |
| The profiles (`cardProfiles`: resourcing and the kill ratings) | 21.5% | 35% | −4.4 ± 5.7 |
| The profiles and both weights | 26.1% | 29% | +0.2 ± 6.2 |

The same on decks built around random leaders (`--decks fitted`, 480 games, 456 ended): trying what Normal declined
−0.6 ± 6.2, the profiles −4.5 ± 6.1, the profiles and both weights −1.8 ± 5.8.

Trying the declined answers is no weaker, and it is what lets Hard use Krennic's action and Saw Gerrera's at all: it
stays the default. The profiles alone, with the first reading, were weaker in both runs (−4.4 and −4.5; together about
−4.5 ± 4.2, just beyond the noise), and with the second reading +1.5 ± 6.0 (above). Likely the 83 units rated "avoid"
in the first reading, at −12 points each: Normal, and Hard's picture of the other players, left them alone. The second
reading kept 9. The profiles stay off until they measure stronger.

**The card weights, on decks built around random leaders** (`--decks fitted`, 960 games, 916 ended):

| | Won | Eliminated | Won, against Hard as it was |
|---|---|---|---|
| Hard as it was | 25.4% | 32% | |
| `cardThreat` | 23.5% | 31% | −2.2 ± 4.4 |
| `cardKeep` | 27.7% | 29% | +1.4 ± 4.5 |
| Both | 23.5% | 36% | −2.6 ± 4.3 |

The same as with the seven decks: the threat weight leans weaker (−2.5 and −2.2, −3.1 and −2.6 with both), the keep
weight a little stronger (+0.2 and +1.4), neither beyond the noise. 44 games didn't end (31 stalled at 4,000 answers,
13 stopped after 30 minutes): see below.

### Games that never ended: a bot going round in circles

44 of the 960 games on decks built around random leaders never ended: 31 stopped at 4,000 answers and 13 at the time
limit, the same deals in every seat order, whatever version of Hard. On the seven decks none did. One player gave
thousands of answers in a row and nothing happened: the same few answers, with nothing in the game's log between them.
In a lobby the bot would have conceded after 60 answers to one prompt (`LobbyBotDriver.MaxAnswersToOnePrompt`).

- **The fix (`BotPlayer`, every strategy):** a bot notes the answers it gives where it is (its prompt and its choices)
  since the game's log last grew, and doesn't give one again there. Back where it was with nothing done meanwhile, the
  same answer would only lead round the same circle. If it has given every one, it may give any, and the lobby's
  safety net still concedes.
- **Self-play** keeps a stalled game's last answers (`lastAnswers`) and writes them at the end of its log, which is how
  this was found.

---

## 2026-12-13 — Hard claimed a counter rather than use its leader's action

**What the user saw.** In two games of their play test, IG-88 (a Diplomat, which plays as Hard does) claimed a counter rather than use Count
Dooku's leader action, though it had promised the Battle Droid from it. The promise is Track L's part (`TRACK-L-LLM-BOTS.md`, same
date). This is Hard's.

**How often a leader's action was used**, of the rounds the leader began ready and undeployed, in 125 self-play games:

| | Hard | Normal |
|---|---|---|
| Count Dooku (a Battle Droid each for the bot and another player) | 18% | 98% |
| Rex | 21% | 99% |
| Maul | 43% | 83% |

**Why.** Two things in how Hard weighs an action:
1. **Claiming was weighed against one action.** The Initiative is worth 4 points, more than most leader actions, so Hard claimed and was out of the
   round. But there are three counters, and after one more action the bot can mostly still claim another.
2. **Every rival's units counted the same.** A Battle Droid for the bot and one for the weakest rival came to nothing, though that rival isn't who
   the bot has to beat. Damage to bases has been weighed by that since b11 (`rivalBaseDamage`).

**Two weights came of it** (`BoardScore.ts`):
- `laterClaim`: while there are two counters or more to claim, an action that gains the bot something also gets what the second best of them
  is worth, as someone may take the best first. An action that gains nothing doesn't.
- `rivalUnitFocus`: a rival's units (and leaders yet to deploy) are weighed by how likely that rival is to finish with the most HP, as their base is. The
  average stays 1, so units on the whole are worth what they were.

**Tried first, and rejected:** a flat bonus for staying in the round, with rivals' units counted at less than full. Dooku's action rose to 75%, but the bot took poor
actions to stay in, kept its removal in hand, and was eliminated more often (38% to 27%, +11.7 ± 9.8 points over 134 games).

**The comparison:** four versions of Hard in one game, 960 four-player games with the bots' decks (each deal from all four seats; seed
`claim`, 12 at once, no errors):

| | Won | Eliminated | Won, against Hard as it was | Eliminated, against Hard as it was | Dooku's action | Maul's |
|---|---|---|---|---|---|---|
| Hard as it was | 24.0% | 33% | | | 16% | 41% |
| `laterClaim` 1 | 22.9% | 31% | −1.1 ± 3.8 | −2.4 ± 4.7 | 20% | 57% |
| `laterClaim` 1, `rivalUnitFocus` 0.5 | 26.8% | 33% | +2.8 ± 4.1 | −0.6 ± 4.6 | 27% | 57% |
| **`laterClaim` 1, `rivalUnitFocus` 1** | 26.3% | 30% | +2.3 ± 4.2 | −3.8 ± 4.0 | **38%** | 59% |

**Both weights are 1 by default now.** That version isn't proven stronger: the gain is within chance (halfway, at 480 games, it looked like +5.8 ± 5.6).
But nothing points to it being weaker, and it does most about what the user saw. `laterClaim` alone gains nothing in wins. Rex's action didn't change (30% to 33%).

**A test position for it:** "uses its leader's action before it claims a counter, while there are enough left to claim" (`HardPositions.spec.ts`).
Two board score specs assumed that all rivals' units count alike, and now give the rivals the same base.

**Still low:** Dooku's action is used in fewer than half of the rounds it could be. Normal uses it nearly always and still loses to Hard, so more isn't better by itself.

---

## 2026-12-09 — b12: the tuned weights, looking ahead

The user ran b12 overnight on their desktop: Hard as it is now (looking 3 ahead), with both tuned weights
(`rivalBaseDamage` 1.5, `readyAttack` 0.75), and with `readyAttack` 0.75 alone, with a Normal; 1,800 four-player games
(450 deals, 75 in each seating order; seed `b12-ffa4`, 16 at once, about 4 hours, every game ended, no errors):

| | Won | Standing | Eliminated | ms an action |
|---|---|---|---|---|
| Hard looking ahead | 25.9% | −5.27 | 29.6% | 1,378 |
| both tuned weights | **31.3%** | **−4.07** | 26.2% | 1,387 |
| `readyAttack` 0.75 alone | 27.0% | −5.25 | 30.3% | 1,378 |
| Normal | 15.8% | −7.36 | 39.8% | |

Deal by deal:

| | Won | Standing |
|---|---|---|
| both tuned weights, against Hard looking ahead | **+5.4 (±3.1)** | **+1.2 (±0.6)** |
| `readyAttack` 0.75 alone, against Hard looking ahead | +1.1 (±3.1) | +0.0 (±0.6) |
| both tuned weights, against `readyAttack` 0.75 alone | +4.3 (±3.3) | +1.2 (±0.6) |

**Both tuned weights are the defaults now** (`DEFAULT_BOARD_SCORE_WEIGHTS`). The gain survives looking ahead, and
is larger than without it (+3.8 in b11), and it comes from `rivalBaseDamage`: `readyAttack` 0.75 alone is
indistinguishable from Hard as it was. The thinking time is the same. With all three Hards looking ahead, the Normal
fell to 15.8% (19.5% in b11).

**The two test positions it failed are two-player now.** In both, Hard had a free trade (a unit that defeats its
defender and survives) or a rival's healthy base to attack, with a third player at the table, and with
`rivalBaseDamage` 1.5 it took the base. In a game of two the trade is still right, and Hard still takes it; with
rivals to bring down, how much a point on a rival's base is worth against a unit is exactly what the weight measures,
and over 1,800 games the version that hits the base more won more. So those two positions now test the trade in a game
of two, and the free-for-all choice is left to self-play. The board score spec checks a rival's base by the weight
rather than by its old value.

---

## 2026-12-09 — The fairly seated benchmark: Hard looks ahead

The user ran b11 overnight on their desktop: Hard as it was, Hard with the tuned weights, and Hard looking 3 ahead, with
a Normal, 1,800 four-player games (450 deals, 75 in each seating order; seed `b11-ffa4`, 16 at once, 3.9 hours, no
errors):

| | Won | Standing | Eliminated | ms an action |
|---|---|---|---|---|
| Hard as it was | 21.9% | −6.02 | 34.4% | 1,031 |
| tuned weights | 25.7% | −5.16 | 29.7% | 1,048 |
| looking 3 ahead | 32.9% | −3.95 | 24.0% | 1,289 |
| Normal | 19.5% | −6.33 | 35.7% | |

Deal by deal, against Hard as it was:

| | Won | Standing |
|---|---|---|
| tuned weights | +3.8 (±3.0) | +0.9 (±0.6) |
| looking 3 ahead | **+10.9 (±3.0)** | **+2.1 (±0.6)** |

With the 192 games played here (seed `b11-cloud`) the same: +3.2 (±2.9) and +10.7 (±2.9).

**Looking ahead is on by default now** (`DEFAULT_HARD_LOOK_AHEAD` 3). It wins 11 points more often, is eliminated in a
quarter of its games rather than a third, and takes a quarter more thinking time (in a lobby the 3-second budget still
caps it). Every bot spec and test position passes with it.

**The tuned weights wait for one more benchmark** (b12, above: they won it, and are the defaults now). They gain a
little (+3.8, ±3.0), but:

- they were measured without looking ahead, and nothing says the gain survives it;
- with `rivalBaseDamage` at 1.5, Hard fails two of the twelve test positions, both the same way: it hits a rival's
  healthy base rather than take a trade that defeats a unit and survives. (`readyAttack` 0.75 alone fails none.)

So b12 plays Hard as it is now (looking ahead), with both tuned weights, and with `readyAttack` 0.75 alone, with a
Normal (`tools/bot-benchmarks/b12-variants.json`):

```bash
node scripts/bot-selfplay.js --players 4 --games 1800 --strategies hardDefault,hardTuned,hardReadyAttack,rules --decks bot --seed b12-ffa4 --parallel 16 --variants long-term-project-docs/twin-suns-fork/tools/bot-benchmarks/b12-variants.json --json b12.json
```

If a version wins clearly and passes the test positions, its weights become the defaults. If only the version that
fails them wins, the positions get a second look: a trade over a healthy base is a judgment call in free for all.

Hard as it was beat the Normal at these tables by only 2.5 (±2.7): three Hards at one table wear each other down. Against
three Normals Hard wins 38.6% (the standing score's runs), and now looks ahead as well.

---

## 2026-12-08 — The overnight tuning, and who sits after whom

The user ran `bot-tune` overnight on their desktop (12 cores, `--deals 50 --margin 0.06 --parallel 16`, Hard at the
tuner's 15 tries): 38 rounds, 7,600 games, 8.3 hours. It changed two weights, `rivalBaseDamage` 1 → 1.5 (round 10) and
`readyAttack` 0.5 → 0.75 (round 15), and kept the rest.

### Who sits after whom

The weights as they were won 27 of the 38 rounds: 29.0% of their games on average, against 25.9% for the weight raised
and 23.4% for it lowered. And a weight lowered by a fifth (rounds 27–38) did exactly as badly as one lowered by a third
(23.3% both), which isn't how weights near their best behave: a small change should cost much less than a big one.

The gap came from where they sat. Self-play rotated a lineup through the seats, so each version played every seat with
the same decks, but the order round the table never changed: the current weights always sat right after the Normal,
the raised version after them, and the lowered version after that. And sitting right after a Hard bot costs a player
wins. In the 800 games of the standing-score runs (one Hard and three Normals), the Normal right after Hard won 18.9%,
the other two 23.3% and 23.0%.

To measure it, three identical Hard bots (A, B and C, then a Normal: the tuner's order, at its 15 tries) played 200
games (seed `null1-ffa4`). A, right after the Normal, won 34.0%; B 22.5%; C 20.9%; the Normal 22.6%. Deal by deal, A
won 11.5 points more than B (±8.9) and 13.1 more than C (±9.8): the same bot wins 11 to 13 points more from the seat
after the Normal, give or take 9.

So every self-play comparison of Hard against Hard was tilted towards the version sitting after the Normal: the tuner's,
and the look-ahead benchmarks below, where plain Hard always sat there. Self-play now seats each deal in another order
round the table, going through every order in turn (`bot-selfplay.js`; 6 orders for four different strategies, 3 for
`a,b,rules,rules`), so a run whose deals are a multiple of that count gives every version every neighbour equally.
`--fixed-order` replays an older run as it was. A Hard against Normals only (B4's and the standing score's runs) was
never tilted: its neighbours were alike.

Why the seat after Hard is a poor one isn't known yet. Nothing in Hard's score depends on the turn order; it may be
that Hard's actions leave the player next to act the worst board to act on.

### What the run found, seats evened out

In this run the seats and the weights can't be told apart. Taken as all seat, the run's own gaps (3.0 points for a
weight raised, 5.6 lowered, over 7,600 games) are at the low end of what the identical bots showed; taking the
identical bots' 11 to 13 points instead, nearly every change won its round (32 of 38), which isn't believable either.
Either way the rounds spread, round to round, as much as chance alone spreads 200 games (a standard deviation of 4.3
to 5.1 points, against 5.2 for chance): no weight raised or lowered by a fifth to a half made a difference these
rounds can see.

The two changes kept are the likeliest gains, having won from the worse seats: `rivalBaseDamage` 1.5 won round 10 by
9.3 points and `readyAttack` 0.75 round 15 by 8.2. But the old values, tried again later from the worst seat (rounds
22, 27 and 34), did at least as well as the new ones once the seat is allowed for. So `DEFAULT_BOARD_SCORE_WEIGHTS`
stays as it is until a fairly seated benchmark (below) says otherwise. The plateau is the finding: within a half of
their values the weights matter little, so tuning them isn't where Hard's strength is. What the score counts matters
more than how much it counts it, above all units valued by their stats alone, never by what their text does.

### The tuner now

- It seats each deal in another order (above), and its default is 12 deals a round (a multiple of 6).
- A version replaces the current weights only if it beats them by `--margin` and by at least twice the gain's standard
  error, taken deal by deal. With the seats evened out, 200 games a round, a 6-point margin alone would let chance
  change a weight about one round in five.
- Self-play run on its own now gives a game with a Hard bot 30 minutes before taking it for stuck, not 2 (the tuner
  always allowed 15): a game of three Hards with others running at once could pass 2 minutes and drop out of the
  results.

### The look-ahead benchmarks, seats again

All three look-ahead benchmarks (2026-12-07, below) sat plain Hard right after a Normal and the version looking ahead
after a Hard, the same tilt. Allowing for it as measured here (roughly: those games had Hard at 40 tries, not 15), b8's
look-ahead (`hardRL3`, third seat) goes from +5.9 to about +11 to +19; b10's `hardL3` (second seat) from −6.8 to about
−4 to +5, and `hardOL3` (third seat) from −4.3 to about +1 to +9. b7 had two Normals, so these numbers don't carry over,
but it was tilted the same way, and looking ahead won it by 7.5 regardless. So looking ahead may well help after all,
and counting the bot's own leader in reserve (`hardR`, second seat in b8, −6.7) may not have hurt. Look-ahead stays off
until a fair benchmark says otherwise.

### Next: a fairly seated benchmark (b11)

Hard as it is, Hard with the tuned weights and Hard looking 3 ahead, with a Normal, in every seating order in turn
(`tools/bot-benchmarks/b11-variants.json`): 192 games here (seed `b11-cloud`), and 1,800 on the user's desktop
overnight (seed `b11-ffa4`, about 5 to 6 hours with 16 at once):

```bash
node scripts/bot-selfplay.js --players 4 --games 1800 --strategies hardDefault,hardTuned,hardLookAhead,rules --decks bot --seed b11-ffa4 --parallel 16 --variants long-term-project-docs/twin-suns-fork/tools/bot-benchmarks/b11-variants.json --json b11.json
```

The 192 games here (48 deals, 8 in each seating order; 72 minutes on four cores):

| | Won | Standing | Eliminated | ms an action |
|---|---|---|---|---|
| Hard as it is | 23.3% | −5.36 | 66 of 192 | 744 |
| tuned weights | 21.1% | −5.03 | 59 | 761 |
| looking 3 ahead | 31.4% | −4.03 | 47 | 927 |
| Normal | 24.2% | −5.68 | 68 | |

Deal by deal, against Hard as it is: the tuned weights −2.2 (±9.3) won, +0.3 (±1.7) standing; looking ahead +8.2
(±8.6) won, +1.3 (±1.5) standing, and eliminated in a quarter of its games rather than a third. So the tuned weights
gain nothing here, as the plateau suggests, and looking ahead looks like a real gain for a quarter more thinking time,
just short of certain. The 1,800 games decide.

At a table of three Hards, Hard as it is did no better than the Normal (−1.0, ±9.5): with one Hard and three Normals it
wins 38.6% (the standing score's runs). Three Hards seem to wear each other down, which suits the Normal.

---

## 2026-12-07 — B4 continued: watching bots, and four ways to make Hard stronger

After B4 the user asked how free-for-all wins are counted (correctly: `Game.endTwinSunsGame` follows 12.7.1, checked on
40 games), asked for a way to watch games of bots, and chose four improvements to Hard that need no LLM: a free-for-all
standing score, tuning the weights by self-play, looking further ahead, and learning what units are worth.

### Watching a game of bots (development only)

A dev user (signed in as Order66 or ThisIsTheWay, with `ENVIRONMENT=development`) starts one from the client's Test tab,
**Watch Bots**: three or four seats, Easy, Normal or Hard each, 2v2 with four. `POST /api/start-bot-game` makes a
private Twin Suns lobby of bots only, with the dev user as its one watcher, a spectator (`BotWatch.ts`,
`Lobby.startBotGameAsync`):

- The watcher sees every hand and resource (`game.getState(id, true)`); any other spectator sees what a spectator
  always does. The game log names the seats `Player 1` to `Player 4`, as for every spectator.
- A panel on the board (`BotWatchPanel`): **Pause** holds the next move (a bot already thinking finishes); **Step**,
  while paused, has the next bot make its move at once; sliders for the wait before each move (0–5 s; the lobby's own
  is 0.8 s), Hard's thinking time (up to 30 s), Hard's most tries (up to 400) and Hard's look-ahead (0–5, below),
  which apply from the next move. It shows which bot is thinking, and each seat's hand and resources.
- The bots wait for the watcher to arrive before their first move, and the lobby goes when the watcher leaves, or 20 s
  after they lose their connection.
- Lobby commands `setBotWatch` (`{ paused?, moveDelayMs?, maxThinkMs?, maxTries?, lookAhead? }`, each checked against
  `BotWatchLimits`) and `stepBots`, from the watcher only; anyone else is refused `NotAllowed`.

The spectator's game log used to name only two seats (`Player 1`, `Player 2`) and every other `Unknown Player`; it now
names every seat as the server does.

#### Specs

- `BotWatch.spec.ts` (server, 11): seats and defaults; 2v2; the watcher sees hands and resources and another spectator
  doesn't; waiting for the watcher; pause, step and resume; the move delay and Hard's budget; the thinking seat;
  refused settings and steps; a non-watcher refused; a bad request and an anonymous caller refused; the lobby goes with
  its watcher. The route is in `RouteAuthManifest.ts` (signed in, development only).
- Client: `watchBots.test.tsx` (the request, starting and opening the board, the panel's messages and status) and
  `SpectatorChat.test.tsx` (every seat named in a four-player log).

### The free-for-all standing score

The game ends after the first elimination and the most base HP wins (12.7.1), so only Hard's standing against its best
rival decides it. The board score used to count a point of damage to any opponent's base as a point. It now weighs
each rival's base by how they stand (`rivalBaseDamage`, `rivalFocus` in `BoardScore.ts`): a softmax over the rivals'
base HP, so the leader's base counts most and one far behind little (6 HP behind is about a third of the leader's
share; near the end, 2 HP). In all it is worth a point a rival, as before, only aimed at the leaders. 2v2 and games of
two are scored as before.

200 four-player games each, Hard against three Normals, the same 50 deals (seed `b6-ffa4`, `--decks bot`), each deal
with Hard in every seat. "Standing" is Hard's base HP at the end less the most any other player has left; the
differences are paired by deal, with 95% margins:

| Hard | Won | Standing | Eliminated | Against before, won | Standing |
|---|---|---|---|---|---|
| before: a point a point | 33.6% | −4.38 | 22.5% | | |
| ⅓ a rival in all | 30.2% | −5.88 | 31.0% | −3.4 (±8.6) | −1.5 (±1.5) |
| **1 a rival (now)** | **38.6%** | −3.20 | 26.0% | +5.0 (±7.4) | +1.2 (±1.2) |
| 4/3 a rival | 37.0% | −2.84 | 22.5% | +3.4 (±8.8) | +1.5 (±1.7) |

So aiming at the leaders helps, and less damage in all hurts. Normal won 20–23% of its seats in the same games; a fair
share is 25%. No difference is certain on its own at this size, but the two settings at or above a point a rival both
beat the old score on every count, so the default is 1. A test position whose two rivals' bases differed by 5 HP now
has them level: with one ahead, Hard brings that one down with its big unit rather than trade (which is fair play in
free for all).

The first run (`b6-ffa4`, the old score) also shows the earlier "no clear gain in free for all" (40 games) was noise:
over 200 games Hard won 33.6% against a fair 25%, and was eliminated less often than Normal (22.5% against 30.5%).

Self-play's summary now gives each strategy's mean standing at the end, and `--variants` runs strategies with settings
of their own (`{ "hardS3": { "strategy": "hard", "weights": { "rivalBaseDamage": 1 } } }`), `--logs` each game's log.

### Looking further ahead: no clear gain, off by default

(2026-12-09: every benchmark in this section sat plain Hard in the better seat, so they understated looking ahead (see
"Who sits after whom" above). Seated fairly, it won 10.9 points more over 1,800 games, and it is on by default now.)

Hard scores each action at its end, before anyone answers it. With `lookAhead` (`HardStrategy`, off by default; a
`--variants` setting, and a slider when watching), once it has tried its actions it plays its best few on through
every other player's next action, each answered by Normal, and takes the best of those instead. The look-ahead's
tries come out of the same budget: with 40 tries and a look-ahead of 3, 37 tries for the actions, then 3 played on;
in a lobby, 60% of the time for the first and the rest for the second.

A simulation now deals the other players' hands again from what the bot can't see (`game.simulate`'s `seenBy`):
their hand cards go to the bottom of their decks, every deck is shuffled, and they draw as many again. So Hard can't
see a card in an opponent's hand, and plays their replies against what they might hold.

The first benchmark: 200 four-player games, Hard against Hard with a look-ahead of 3 at the same table, with two
Normals (seed `b7-ffa4`, every deal from every seat; self-play thinks by tries, so it doesn't depend on the machine):

| Hard | Won | Standing | Eliminated |
|---|---|---|---|
| without look-ahead | 27.5% | −4.95 | 28.5% |
| look-ahead 3 | 35.0% | −3.28 | 20.0% |
| difference, paired by deal | +7.5 (±10.0) | +1.67 (±1.86) | |

It takes 1.15 s per action rather than 0.94 s (on a loaded machine).

Looking ahead also showed two blind spots, each of which the test positions caught with a look-ahead of 3 (Hard got 4
of the 11 wrong):

- **Lines played to different lengths.** A pass for the phase was played on to the phase's end, since the bot's next
  action never came, while any other action stopped after one reply each. Seeing further made passing look better
  whenever rivals had units to trade with each other. Every line now stops once everyone else has had an action.
- **A leader yet to deploy was worth nothing.** So an opponent who deployed theirs in reply seemed to gain a whole
  unit from nothing, and whatever made them deploy (clearing their board, say) looked bad, though their leader would
  deploy soon anyway. An opponent's leader that can still deploy, and that they can afford, now counts half its value
  as a unit (`leaderInReserve`), so deploying gains them the other half. At first every leader counted so, the bot's
  own too; Hard then put off deploying its own leader and won less (below), so only opponents' count.

With both fixed, one position still went the other way with a look-ahead: Hard defeated a Battlefield Marine with
Vanquish rather than the AT-ST beside it, because then the AT-ST's owner attacked the third player rather than deploy
their leader. That's a fair reading of free for all one action ahead, so the position is now two-player, where the
AT-ST can only threaten the bot (Hard and Normal both defeat it).

The second benchmark, with both fixes: Hard as before, Hard with every leader in reserve counted (`hardR`), and that
with a look-ahead of 3 (`hardRL3`), at one table with a Normal; 320 four-player games, 80 deals (seeds `b8-ffa4`,
`b8b-ffa4`). Paired by deal, win share:

| | Won | Against Hard as before | Against `hardR` |
|---|---|---|---|
| Hard as before | 27.2% | | |
| `hardR` | 20.5% | −6.7 (±6.5) | |
| `hardRL3` | 33.1% | +5.9 (±7.6) | **+12.7 (±7.5)** |
| Normal | 19.2% | −8.0 (±6.8) | |

Counting the bot's own leader in reserve held Hard back (−6.7), which is why only opponents' count now. Looking ahead
beat Hard held back the same way by 12.7, and I first read that as a clear gain and made it the default; but against
plain Hard it was +5.9 (±7.6), not certain.

The third benchmark decided it: Hard as before (no leaders in reserve, no look-ahead), Hard looking 3 ahead
(`hardL3`), and that with opponents' leaders in reserve (`hardOL3`), at one table with a Normal; 200 four-player
games, 50 deals (seed `b10-ffa4`):

| | Won | Won, against Hard as before | Standing | Standing, against Hard as before | Eliminated | ms an action |
|---|---|---|---|---|---|---|
| Hard as before | 31.2% | | −5.55 | | 33.0% | 750 |
| `hardL3` | 24.3% | −6.8 (±8.1) | −5.53 | +0.02 (±1.64) | 30.0% | 886 |
| `hardOL3` | 26.8% | −4.3 (±7.8) | −4.61 | +0.94 (±1.78) | 25.5% | 884 |
| Normal | 17.7% | | −6.81 | | 35.5% | |

(`hardOL3` against `hardL3`: +2.5 (±6.7) won, so counting opponents' leaders in reserve doesn't hurt.)

Over the three benchmarks, looking ahead wins about as often as not (+7.5, +5.9, −6.8), is eliminated a little less,
and thinks about a fifth longer. So it is off by default, and stays an option to try (the watching panel's slider is
the quickest way to see what it does). Why it gains so little is an open question: one reply each may be too short a
horizon to judge by, the replies are Normal's (a person or Hard answers differently), and its extra tries come out of
the same budget. A look-ahead that pays would likely need the board score to see further on its own (what an
exhausted unit will do next round, what a hand of cards is likely to hold) rather than more play-outs.

Hard by default is now Hard as before with opponents' leaders in reserve counted. Without a look-ahead that almost
never changes a choice: the reserve is the same after every action the bot can take, unless the action changes an
opponent's resources or whether their leader can still deploy.

### Tuning the weights by self-play

(2026-12-08: the first night's run and what it found are in "The overnight tuning" above; the tuner now seats each
deal in another order and needs a gain to beat chance.)

`npm run bot-tune` (`scripts/bot-tune.js`) tunes the board score's weights one at a time: Hard as it is, Hard with
the weight raised and Hard with it lowered (by `--step`, 1.5 to start) play at the same four-player table, with a
Normal in the fourth seat, every deal once from each seat. The version that wins most replaces the current weights if
it beats them by `--margin` (4 points of win share); after a pass over every weight with no change, the step shrinks to
its square root. `--out` keeps the weights reached and every round's result, so a run stopped part way goes on from
there; each round's games are in `<out>-rounds/`.

```bash
npm run build
```

```bash
npm run bot-tune -- --out tune.json --deals 50 --parallel 4 --weights handCard,readyAttack,threat,initiative
```

It needs a lot of games. A round of 50 deals is 200 games; with Hard at 15 tries an action (`--hard`, smaller than a
lobby's 40 so a round doesn't take all day) that is roughly 30–45 minutes on four free cores, and a pass over every
weight most of a night. Below about 200 games a round, a 4-point margin is within the noise: the demo run here
(10 deals, 40 games) kept `handCard` at 2 (38% of the wins, against 22% at 3 and 29% at 1.33), which shows the tool
working, not that 2 is right. The first proper run is one for a machine left running overnight; the weights it finds
go into `DEFAULT_BOARD_SCORE_WEIGHTS` by hand, after a benchmark against the old ones (as below).

### Learned unit values: tried, not reliable enough to use

The board score values a unit in play by its power, HP and a few keywords, never by what its text does. To learn what
each unit is worth beyond that, `scripts/bot-learn-unit-values.js` fits a ridge regression to self-play recorded with
`--round-ends` (self-play now records every player's board at the end of every round: base HP, hand, resources and
units). Each player at each round's end is a sample; it predicts how the player's game ended (their final base HP less
the others' mean) from their base HP, their units' stats value, hand and resources (each against the others' mean),
their deck, and a count for each unit. A unit's learned value is its own term over the stats' term, in the board
score's points; the board score adds it to the unit's value, times the weight `learnedUnitValue`.

From 1,500 four-player games of Normal (`--decks bot`, seed `units1`; 46,656 samples, 190 units seen 40 times or more):

- The outcome is mostly base HP: its term is 0.81 a point; a card in hand is worth 0.22, a resource 0.14, and a point of
  stats value only 0.03 (a unit of stats value 6 is about 0.2 HP at the end).
- The units' own terms add almost nothing on games kept out of the fit: 22.9% of the outcome explained without them,
  23.2% at best (pulled hardest towards 0).
- Fitted on the odd games and on the even games apart, the two halves agree on the units' values by a correlation of
  only 0.27 to 0.31, however hard they are pulled towards 0. Mostly noise, then: and since a point of stats is worth so
  little, dividing by it blows the noise up to values such as +31.7 for Lom Pyke and −17 for Anakin Skywalker.

So `learnedUnitValue` stays 0 and `LearnedUnitValues.ts` empty. The script now reports the halves' agreement and writes
the values only when it is at least 0.6 (`--force` overrides). By the usual estimate (Spearman–Brown) that takes about
four times the games, some 6,000, which is a few hours of Normal self-play on a free machine:

```bash
node scripts/bot-selfplay.js --players 4 --games 6000 --strategies rules --decks bot --round-ends --json units.json
```

```bash
node scripts/bot-learn-unit-values.js --from units.json --write
```

Even then, values learned from Normal's games say what a unit was worth to Normal, and a linear model can't see that a
unit is worth more next to another or late in the game. That, and that the user's own point stands (hundreds of cards,
all contextual), is why this is the least promising of the four.

### A crash self-play found

Fortune and Glory's bounty ("a friendly unit captures a non-leader unit"), collected by a player with no unit, checked
the capture with no captor and threw (game `b6-ffa4-18`). A capture without a captor now captures nothing
(`CaptureSystem`), with a Fortune and Glory spec.

---

## 2026-12-07 — B4: Hard bots

A third level beside Easy and Normal (`BotStrategyName.Hard = 'hard'`, `HardStrategy.ts`). At the start of each of its
actions Hard plays its actions out in a simulation of the game, scores the board each one leads to, and takes the best.
Everywhere else (follow-up prompts, resourcing, mulligan, setup) it answers as Normal does. The handoff was
`B4-HARD-BOTS-HANDOFF.md`; all five of its steps are done.

### How Hard chooses (step 4)

1. It lists its actions (cards, abilities, attacks, claims) and orders them as Normal ranks them (`rankActions`).
2. It plays each out with `Game.simulate`: Normal answers everything that follows, its own follow-up prompts and the
   other players', until the next action window opens or the phase ends. Then it scores the board (`BoardScorer`), and
   the simulation puts the game back.
3. Once every action has had a try, it tries other answers to the first follow-up prompts of the best actions so far
   (which unit to attack, which arena, which target): up to 6 other answers at a prompt, 3 answers deep.
4. It stops after 40 tries or 3 s of thinking, whichever comes first, and takes the best score. A tie goes to Normal's
   order.

It sees no more than a player. A simulation reseeds the game's randomness and shuffles every deck, so it can't foresee a
draw or a random effect, and the board score counts the cards in a hand, not what they are. Every try of one decision
gets the same seed, so luck doesn't decide between them.

In a lobby it thinks in slices, one try per task of the lobby's scheduler (`LobbyBotDriver`), so the server gets on with
other lobbies and other players' messages in between. A new state sent meanwhile waits until the bot is done. If the
game moves on while it thinks (a concession, an undo, someone leaving), it drops what it found and looks again. When
the lobby goes or the server shuts down, it stops: its next slice is cancelled, and the move with it, rather than hold
either up. A game with action timers can't be simulated, so there Hard plays as
Normal (bots only sit in private lobbies, which have no timers).

### Step 1: measuring

- **Test positions** (`HardPositions.spec.ts`): 11 boards with a known right answer for the bot's next action. Normal
  gets 7 right. It deploys its leader instead of claiming Blast to defeat both enemy bases and win; plays Superlaser
  Blast though it costs it four units for one; aims Bombing Run at the first arena offered, whoever's units are there;
  and plays Repair with nothing to repair. Hard gets all 11 right.
- **Time per decision**: the self-play summary gives each strategy's mean time to decide, the mean over its action
  windows, and the slowest answer.
- **The seat-1 advantage** seen in B2 doesn't show with the bots' decks and the fixed Normal. All four seats Normal,
  `--decks bot`:
  - 4 players, free for all, 200 games (seed `b4-seat-4p`): wins by seat 48.5, 48.5, 58.0 and 43.0 of 198; by place
    in the first round's turn order 46.0, 50.7, 39.5 and 61.8. Neither is far from even (p ≈ 0.5 by seat, ≈ 0.15 by
    place).
  - 2v2, 120 games (seed `b4-seat-2v2`): the team of seats 1 and 3 won 58, the other 62; the team with the initiative in
    the first round won 65 of 120.
  - The 4-player run found a crash (seeds `b4-seat-4p-26` and `-52`): Normal took the attack-target prompt for the unit
    it had chosen to attack with after that unit had left play (Obi-Wan defeated, then Depa Billaba's Ambush). Fixed. A
    bot that throws now ends its self-play game as crashed, with the error, rather than killing the run.

### Step 2: the sandbox

`game.simulate(run, { seed })` plays a "what if" on the live game and puts it back. It takes a snapshot of its own
whatever the lobby's undo mode, runs `run`, rolls the game back and reopens the active player's action window, as after
an undo. While it runs, no chat line or alert pushes a state, no animation is recorded, an error the game reports is
kept for the result rather than sent on, and a game that ends hasn't ended (play stops there, as at a game's end). No
snapshot is taken or rolled back to, so the undo history and everyone's undo stay as they were. Afterwards the random
generator, the chat, the last played card, the client's UI properties and who has been prompted are as they were. It
only starts at the start of an action, in its action window, never inside another simulation.

Bug reports from a game of three or four players now carry the board: capturing it refused any game without exactly two
players (the "invalid number of players: 4" in the rollback log).

### Step 3: the board score

`BoardScorer` scores a board for the bot's side, in Normal's points (about one point per point of base damage), against
the board it is choosing on. Its parts:

| Part | Counts | Weight |
|---|---|---|
| outcome | the game won or lost (a shared win half) | 100 |
| bases | damage dealt to opponents' bases; damage taken by the bot's side's | 1 a point early on; once the end is near, Normal's weights (who is ahead, whose base is lowest). Own side ×1.5 on the lower base in 2v2 near the end |
| | a base defeated | an opponent's as Normal values it; the bot's side's −30 |
| units | each unit in play by Normal's `unitValue`, the bot's side's for it, opponents' against | 1 |
| | a non-token upgrade | 1 |
| potential | a ready unit's power, the bot's side, while its player can still act this phase | 0.5 |
| | a ready resource of the bot's, while it can still act | 0.3 |
| | a card in the bot's hand / a teammate's / an opponent's (against) | 2 / 1 / 1 |
| counters | the initiative | 4 |
| threats | an opponent's ready power that can still reach the bot's side this phase (free for all, the bot's share) | −1 |

Early on a point of base damage is a point: Normal's weights would rate base damage above trading units, which matters
more then. An action that ends the action phase is scored as the phase ends, before the regroup phase draws and readies.

### Step 5: results

Self-play with the bots' decks (`--decks bot`: the four Twin Suns precons, one per seat), each deal played once with
Hard in every seat. In self-play Hard's budget is its 40 tries only (its clock stands still), so a game replays exactly.

**2v2, Hard and Normal against two Normals** (a fair share is 50%):

| Run (seed `b5-base`, the same 30 deals each) | Games | Hard's team won |
|---|---|---|
| the weights above, before the phase-end fix | 120 | **96 = 80.0%** (±7.2) |
| with the phase-end fix (committed) | 120 | 95 = 79.2% (±7.3) |
| a card in hand worth 1 point rather than 2, with the fix | 120 | 95 = 79.2% (±7.3) |

The phase-end fix changed the outcome of one deal in 120: an action that ends the phase is rarely Hard's best. Hard's
team won 23 to 25 of 30 from each seat, and with each precon: 30 of 30 with Master and Apprentice, 27 with Aggressive
Negotiations, 20 with Against the Odds and 19 with Blood Brothers.

Valuing a card in hand at 1 point rather than 2, to make Hard readier to play cards, changed the outcome of 10 deals,
5 each way: no difference these runs can see, so the weights stay as they are. Telling apart variants a few points
apart would take several hundred games each.

**Claims and cards played** (the B3.5 playtest's complaint about Normal), counted by a scratch script over the first 8
of these games: Hard claimed a counter with a playable card in hand in 1.5% of its action windows (Normal 0.5%), and
never at its first action of the game (0 of 8; Normal 0 of 24). It plays 1.25 cards from hand a round, Normal 1.41.

**Free for all, Hard against Normals** (with the fix), too few games to tell:

| Run | Games | Hard won | Fair share |
|---|---|---|---|
| 4 players (seed `b5-ffa4`) | 40 | 8 = 20.0% (±12.4) | 25% |
| 3 players (seed `b5-ffa3`) | 30 | 13 = 43.3% (±17.7) | 33.3% |

So Hard is no clear gain in free for all yet, probably because of how the score weighs bases there. The game ends after
the first elimination and most base HP wins (12.7.1), so only the bot's standing against its best rival counts, and
damage to one opponent helps the others as much. Early on the score counts every point of damage to any opponent as a
point, the same as a point of its own base. Weighing an opponent's base by how they stand (as Normal does near the end)
is the next thing to try, with runs of a few hundred games.

**Time to decide** (2v2 baseline): Hard 0.79 s per action on average (4,309 actions), 0.31 s per answer over all its
answers, slowest 4.4 s with four games at once on four cores. In a lobby the 3 s budget caps it. Normal: 0.37 ms per
action.

**A crash it found:** in game `b5-base-11` Fives, I Have Proof was rescued when its captor was defeated, and its
pre-enter-play ability threw (no player: a rescue by the rules runs in the game's own context). It now resolves for the
unit's owner (`PutIntoPlaySystem`, with a Fives spec).

### Running the benchmark

```bash
npm run build
npm run bot-selfplay -- --teams --games 120 --strategies hard,rules,rules,rules --decks bot --seed b5-base --parallel 4 --game-timeout 900 --json hard.json
npm run bot-selfplay -- --players 4 --games 40 --strategies hard,rules,rules,rules --decks bot --seed b5-ffa4 --parallel 4 --game-timeout 900
```

About 18 minutes for the 120 games on four cores. `--replay b5-base-11 --strategies hard,rules,rules,rules --teams
--decks bot` replays one game.

### Specs

- `HardPositions.spec.ts`: the 11 positions (Hard).
- `GameSimulation.spec.ts`: the board, the chat and every player's state come back exactly (2 players, free for all,
  2v2); nothing is sent while it runs; an error is kept; a throw is put back; a game that ends in it hasn't ended, and
  play stops there; it can't foresee a shuffle; it only starts in an action window, never nested; undo history and undo
  by request are untouched.
- `BoardScore.spec.ts`: obvious changes score the right way round (a unit defeated, lost, damaged; base damage early and
  near the end; 2v2 bases and the win; hand sizes; ready units only while they can still act, and not once the phase is
  over; threats; the initiative).
- `HardStrategy.spec.ts`: the board is unchanged after thinking and its answer can be sent; nothing is pushed while it
  thinks; it thinks in slices with the board as it was at each; it gives up when the game moves on; it stops at its time
  and at its most tries; outside its action window it answers as Normal.
- `LobbyBotDriver.spec.ts` and `Bots.spec.ts` (server), on the virtual clock: two Hard bots answer within their time; a
  person's message gets in while one thinks; a concession while it thinks, and the game ends with the phase; the last
  person leaving meanwhile; the server shutting down meanwhile.
- `BugReportSerialization.spec.ts`: games of three and four players, and 2v2.
- Client: `botSeats.test.tsx` offers Hard and shows a Hard bot's seat.

---

## 2026-12-07 — B3.5: decks that fit, a deck for a bot, and resourcing like a player

The fixes for what the 2v2 playtest showed (`ROADMAP.md` B3.5).

- **Decks that fit.** `buildTestDecklist` takes `fitToLeaders`: deck cards only from what the leaders and base cover (no
  aspect penalty) and whose abilities are implemented, about 65% units, 20% events and 15% upgrades, spread over a
  cost curve of mostly 2 to 4 (`fittedCostCurve`). Over 20 Twin Suns decks no card carries a penalty, and 56% cost 3 or
  less, against 30% with random picks. `chooseBotDecklist` (`game/bots/BotDecks.ts`) gives a lobby bot a ready-made
  deck when one is legal in the lobby, a different one from the other bots while there is one, and otherwise a deck
  built this way. The ready-made decks, `readyMadeBotDecks`, are the four 2026 Twin Suns precons (Aggressive
  Negotiations, Master and Apprentice, Blood Brothers, Against the Odds), copied from the swudb.com lists the user sent
  (`TwinSunsPrecons.ts`, which links them). Each is legal in Twin Suns and Faux Suns in every card pool, and every card
  in them is implemented. swudb writes some set codes with two digits (`TS26_02`); they are stored padded (`TS26_002`),
  as the validator would make them.
- **A deck for a bot.** `POST /api/lobby/:lobbyId/change-bot-deck` (`Lobby.changeBotDeck`): the lobby's owner gives a bot
  a decklist or a deck link, between games. Only a deck legal as it stands is taken, since a bot can't fix one. In the
  client a bot's seat has a Deck button for the owner, which takes a link from any site the deck import takes, or JSON.
- **Resourcing** (`resourcePreference`), by the user's rundown below.
- **Self-play** `--decks bot` deals the decks a bot gets in a lobby. The default, `random`, still deals random decks:
  they bring more different cards into play, which is what a crash hunt wants.

### How a player resources

The user's rundown (2026-12-07), which the bot now follows (`GameStage`: early is up to 3 resources, mid 4 to 6, late 7
or more):

1. **Early:** resource the big cards you can't play for several turns (cost 6 or more). If everything is low (4 or
   less), resource events or upgrades. Units are the main priority.
2. **Mid game:** with a lot of units on the board, keep more events and upgrades; with very few or none, prioritise
   units. It depends a lot on the cards' text (the bot doesn't read that yet).
3. **Late:** keep the bigger units and resource the little ones. But with no units on the board, keep a card you can
   play this turn rather than one too big to play, so you have something to do.

### Results

16 self-play 2v2 games each, all four seats Normal, measured by a scratch script on the bot's choices:

| | before (old code, random decks) | after (bot decks, new resourcing) |
|---|---|---|
| cards played from hand per bot per round | 1.18 | 1.33 |
| rounds in which the bot played a card | 90% | 92% |
| first rounds in which it played a card | 78% | 86% |
| claimed a counter with a playable card in hand | 2% of action windows | 2% |

With the precons (added after the user sent them; 16 more games, the four precons dealt in each): 1.45 cards a
round, a card in 92% of rounds and 89% of first rounds, a claim with a playable card in 1% of windows.

On the same hands, the old rule and the new one compared: early on, the new one resources a unit it could play next
round 3% of the time, the old one 7%. Mid and late game it resources more playable units than the old rule did (62% of
mid-game picks, 97% late), which is the rundown: spare units when the board has many, and the little units late.

A 16-game crash check with `--decks bot` (Normal against Easy, rotated): all ended, no errors, Normal's team won all 16.

### Specs

- `BotDecks.spec.ts`: the precons are legal, 80 cards each and fully implemented, and four bots get four different
  ones; decks built for a bot are legal, cost no aspect penalty, use only implemented cards, and have the mix;
  ready-made decks are used when legal, passed over when not, and shared only when there are too few.
- `TestDecklistBuilder.spec.ts`: a deck built around its leaders is legal in every format and card pool the client
  offers.
- `RulesOfThumbStrategy.spec.ts`: one spec per stage of the rundown.
- `Bots.spec.ts` (server): the owner gives a bot a deck, which everyone sees and the bot plays next game; an illegal
  deck is refused and the bot keeps its own; only the owner, a player in the lobby, for a bot, between games.
- `SelfPlay.spec.ts`: a game with the bots' decks. Client: `botSeats.test.tsx`.

---

## 2026-12-07 — The 2v2 playtest, and scoping Hard bots

The group played a few 2v2 games, three people and one Normal bot, and long combos resolved without a problem. Their
verdict on the bot: it attacks decently, but hardly ever plays a card. On turn one it claimed a counter with a card in
hand. It also resources units it could have played. They are happy for a bot to think up to about 4 seconds, and want
Hard as a new level beside Easy and Normal. The plan is in `ROADMAP.md`, B3.5 and B4. These measurements are from
scratch scripts, not committed:

- **The bots' decks.** A bot in a lobby gets `buildTestDecklist` with random picks: random leaders, base and cards, with
  no regard to aspects. Over 40 such Twin Suns decks, 58% of the cards carry an aspect penalty, +1.4 cost on average,
  and only 32% cost 3 or less after it. A teammate sees the bot's hand at its printed costs, but the bot pays the
  penalty, so on turn one it often has nothing it can afford.
- **Normal plays what it can afford.** In 8 self-play 2v2 games (1,251 action windows), a bot claimed a counter with an
  affordable card in hand 12 times in 680 turns. Each time it had picked the card, found no target worth it (Shoot Down,
  Follow Me, Unleash Rage) and backed out, after which it skips the card for the round, or the card was an upgrade with
  no unit to go on.
- **Random answers are rare.** Over 16 self-play 2v2 games (6,083 decisions), Normal fell back to a random answer 18
  times (0.3%), on a few deck-search prompts (`perCardButton`) and "Choose an option from the list". Its weak play is
  judgement, not prompts it can't read.
- **Lookahead is affordable.** Mid-game 2v2 boards at round 5 (three games): the bot had 8–11 actions to choose from.
  Playing one out took 7–90 ms and rolling it back with the undo machinery 15–50 ms, so 0.3–0.8 s for all of them.
  After a rollback the board is exactly as before. The differences are one extra chat line, the undo's own message,
  and a prompt flag. Rollback restarts the pipeline at the start of an action and rebuilds the action window with a
  new prompt id, so a choice is found again by its card or button after each one. The rollback log entry can't capture a
  4-player game's state ("invalid number of players: 4").

---

## 2026-12-06 — Bots on 2v2 teams

The group is three, so a 2v2 game needs one bot (ROADMAP 8a). A lobby could already seat bots on teams (step 5), but a
bot judged the table as in free-for-all Twin Suns: its teammate was one more opponent, and the end of the game was a
race for base HP. Now (with the defeated-base rule of RULES.md T9 and T10):

- **Its side.** The teammate's cards in play are friendly (`BotBoardView.isFriendly`): a harmful effect, a damage split or
  an attack never picks them, and a helpful one may. The bot still attacks, plays and pays only with its own cards (T5).
- **Which base.** No race for base HP: a team is out when both its bases fall. The bot goes after the enemy base closest
  to falling (`teamBaseDamageWeight`), and defeating the last one standing wins the game (`eliminationValue`). The
  first is worth less, plus the 5 HP it heals. A defeated base is never a target and counts as 0 HP. Blast counts only
  the bases still standing, and Restore is worthless once the bot's own base is defeated.
- **Self-play in 2v2.** `--teams` (4 players): bot1 and bot3 play bot2 and bot4.

```bash
npm run bot-selfplay -- --teams --games 24 --strategies rules --parallel 4
```

### Results
| Run | Games | Ended | Errors | Rounds (average) |
|---|---|---|---|---|
| `--strategies rules` | 24 | 24 | 0 | 8.9 |
| `--strategies random` | 40 | 40 | 2 games, 1 cause | 14.4 |
| `--strategies random`, after the fix | 60 | 60 | 0 | 14.9 |
| `--strategies rules,random,random,random` | 48 | 48 | 0 | 7.4 |

- Every game ended with one team out: no stuck, stalled or hung game. (One game of the second random run failed to load
  because `build/` was being rebuilt at the time; replayed from its seed, it ended normally.)
- **The error** (two random games): Greater Sarlacc offered the teammate's ready resources to defeat for its cost, and
  the engine failed an assertion when one was chosen. Its text says "resources you control", and a teammate's
  resources are never spent (upstream ruling R46). `DefeatResourcesCostAdjuster` now offers only the player's own,
  with a test in `FriendlyCards.spec`. The Marauder's "friendly units" cost still takes the teammate's units (R24).
- **Does the rules bot help its team?** A rules bot with a random teammate, against two random bots, won all 48 games,
  in every seat (each deal played four times, rotating the lineup one seat each time). How it does with people the
  group will judge: with three of them, the bot partners one person against the other two.

### Specs
- `test/scenarios/Bots/TeamBots.spec` (3): the bot goes after the enemy base closest to falling; defeats the last enemy
  base standing to win, past a defeated base; uses Vanquish on an enemy unit, never on its teammate's stronger AT-ST.
- `SelfPlay.spec`: a 2v2 game with rules bots plays into the action phase.

---

## 2026-12-04 — Merged into `main`

The group played a few games with one or two bots each on the droplet (deployed from `ts/bots`) and found them good to
play against. Since that was the roadmap's condition, `ts/bots` was merged into `main` in both repos (details and checks
in `PROGRESS.md`). `ts/bots` is no longer needed; the droplet deploys `main` again.

**Next:** B4 (lookahead) is optional now and waits until the group asks for stronger bots.

---

## 2026-12-03 — B3: bots in the lobby

**Turning it on.** Off unless the server has `BOTS_ENABLED=true` (`GameNodeConfig.botsEnabled`). On the droplet: `BOTS_ENABLED=true` in `selfhost/.env`, then `./deploy.sh` (the compose file passes it to the engine, `false` by default).

**Where bots may sit.** Only in a **private, best-of-one Twin Suns** lobby (`Lobby.botsAllowed`, sent to the client in the lobby state). The lobby's owner seats them before a game starts:
- `addBot <strategy>` seats a bot in the next empty seat. Strategies are `rules` (shown as **Normal**) and `random` (**Easy**).
- `removeBot <id>` takes one out again.
- Anything else is refused (`commandRejected`): a bot from anyone but the owner, in another format or a public lobby, during a game, an unknown strategy, a full lobby, or `removeBot` for a person.

**A bot's seat.** A lobby user with no socket (`LobbyUserWrapper.bot`), always ready. Each gets:
- a droid's name, the first free of IG-88, 4-LOM, R5-D4, BT-1, K-2SO, AP-5, L3-37 and C1-10P, with "(bot)" after it. A bot joining or leaving says so in the lobby chat.
- a legal Twin Suns deck from `TestDecklistBuilder`, random for each bot.

The lobby state marks it `isBot: true` with its `botStrategy`.

**How bots play: `LobbyBotDriver` (`server/game/bots/LobbyBots.ts`).**
- After every game state the lobby sends, the driver schedules one move 800 ms later, on the server's scheduler. The first bot (in seat order) with something to answer makes one move, and the lobby sends everyone the new state, which schedules the next move.
- So bots move one at a time, a moment apart, as if someone were clicking. Nothing runs while only people have prompts.
- A bot that answers the same prompt 60 times without getting anywhere concedes, so a stuck bot can't hang a table. Self-play has never hit this; it is a safety net.
- An error in a bot's move is logged and recorded like any game error; the driver stops for that move.

**Lobby rules with bots.**
- **Stats:** a game with a bot is never sent to the stats sites (and Twin Suns games aren't anyway).
- **Leaving:** bots don't keep a lobby alive. When the last person leaves, the lobby, its game and its bots go.
- **Owner:** if the owner leaves, the lobby passes to a person, never a bot.
- **Rematch:** when the person asking is the only one at the table, the rematch starts at once.
- **Settings:** the client no longer locks the lobby's settings because a bot is ready, only when another person is.
- **Undo:** asking an opponent to approve an undo is a two-player feature, so it doesn't arise.

**The client** (`forceteki-client`, branch `ts/bots`):
- Every empty seat shows the owner an **Add bot** button with an **Easy / Normal** choice.
- A bot's seat shows "Bot · Normal" (or Easy) under its name, and the owner gets a **Remove** button.
- The "opponent found" sound plays only when a person joins.

**One bot or several?** The group asked whether limiting a game to one bot would mean less work, fewer errors and less load. It wouldn't help much, so there is no limit:
- Twin Suns needs at least 3 players, so one bot at most would rule out practising alone (one person and two or three bots).
- A rules-of-thumb move takes milliseconds, and bots move one at a time, so three bots cost the server about what one does.
- Several bots run the same code as one, and that code is what self-play tests in thousands of 4-bot games.

B4's lookahead (1–2 s per decision on the droplet) is when a limit might be worth having; it would be one line in `Lobby.addBot`.

**Rules-of-thumb bot: the house-rule counters.** It now values them too (`counterValue`):
- **Credit:** like Plan (1.5).
- **Restore:** nothing while its base is undamaged; 1, rising to 2 near the end, or 3.5 when its base is the lowest.

**Findings fixed** (each with a 3-player spec):
- **IG-11 (I Cannot Be Captured):** when captured, its damage hit only one opponent's ground units; it now hits every opponent of its controller's (`IG-11ICannotBeCaptured.spec.ts`).
- **Scanning Officer:** with several opponents its "then" step crashed: it didn't know which opponent's Smuggle resources it was replacing. Found by self-play (seed `today-mirror-1`).
  - Cause: a "then" or "if you do" step lost the opponent its ability had chosen.
  - Fix: `CardAbilityStep.getSubAbilityStepContext` now passes it on whenever the same player resolves the step.
- **Tear This Ship Apart:** the same fix keeps it from asking for an opponent a second time in its "if you do" step.

These two (IG-11 and the chosen-opponent fix) are real game fixes, not bot code, and could go to `main` ahead of the bots.

### Specs
- `test/server/gamenode/lobby/Bots.spec.ts`, 13 cases, through the real server and socket on the virtual clock:
  - seating bots (names, strategies, ready, decks, chat);
  - taking one out, and its name being reused;
  - a game: the 800 ms pacing to the millisecond, the bots' mulligans, resources and actions up to the person's turn;
  - a rematch accepted at once;
  - the lobby let go when the last person leaves;
  - and 8 refusals.
- `test/scenarios/Bots/LobbyBotDriver.spec.ts`, 3 cases: one move per scheduled task, no move while only a person has a prompt; disposing cancels the next move; a stuck bot concedes.
- `RulesOfThumbStrategy.spec.ts`, 2 more cases: claims Restore when its base is the lowest near the end; leaves it while its base is undamaged.
- `MultiplayerBotFindings.spec.ts`: Scanning Officer and Tear This Ship Apart with several opponents.
- Protocol specs: `addBot` and `removeBot` in the command list and the rejection table; `SelfHostedConfig.spec.ts` checks `BOTS_ENABLED`.
- Client: `test/lobby/botSeats.test.tsx`, 5 cases.

**Next: B4.** Lookahead, or a live game with the group first, to hear how the bots feel to play against.

---

## 2026-12-03 — B2: rules of thumb, measured

**The strategy:** `server/game/bots/strategies/RulesOfThumbStrategy.ts`, with its weights in `BotEvaluation.ts`. `RandomStrategy` stays as the baseline.

Strategies are chosen by name (`BotStrategyName`: `random`, `rules`) through `createBotStrategy`.

**What it may see.** `BotBoardView.ts` holds everything the strategy is allowed to look at:
- what is public: every board, base, discard pile and counter;
- its own hand and resources;
- cards a prompt shows it.

It never sees an opponent's hand or the order of any deck; a spec checks this. It only ever picks one of the legal answers `BotChoices` lists. A damage or heal split it plans goes through `plannedDistributionChoice`, which checks that the split is legal and otherwise falls back to the random legal split.

**Action window.** Each legal action is scored, in bands from best to worst:
1. a trade: attacking a unit it defeats and survives;
2. deploying the leader;
3. playing the dearest card it can afford;
4. attacking a base;
5. other abilities;
6. claiming a counter;
7. passing.

It never uses an ability that damages its own base (Satine Kryze's leader side).

**Counters:**
- Blast is worth more near the end, and a lot when it would finish a player on 1 HP.
- Initiative: 2.5, or 1.5 if it already holds it.
- Plan: 1.5.
- Initiative and Plan are worth nothing once the game ends this phase.

**Targets.** It reads the prompt text (`readEffect`) to tell whether the effect harms or helps. Harm goes on the enemy card that threatens most; help goes on its own best card. Players are chosen the same way, from buttons such as "You", "bot2" or "Opponent: bot3".

**Twin Suns judgement** (`baseDamageWeight`, `eliminationValue`):
- **Eliminating someone.** It is worth a lot when the 5 HP heal leaves the bot on top, or when the game is ending anyway. The bot avoids it when it would hand the win to someone well ahead.
- **Behind:** base damage goes to the leader and to anyone at or above the bot's HP. A low player is left alone.
- **Ahead:** it presses the lowest player, to bring the end closer while it is on top.
- **Near the end with the lowest base:** enemy units that can attack count for more.

**Resources.** It keeps cards it can play soon and resources the ones furthest out of reach.

### Running a matchup

```bash
npm run bot-selfplay -- --games 200 --players 4 --seed b2-4p --strategies rules,random,random,random --parallel 4 --json out.json
```

- `--strategies` gives one strategy per seat, or a single name for every seat.
- With a mixed lineup, each deal is played once per seat, with the lineup moved one seat each time. Every strategy plays every seat with the same decks.
- `--no-rotate` turns that off.
- The summary gives each strategy's win rate. A shared win counts as a share. The interval is a 95% normal approximation.
- `--replay <seed> --strategies <lineup>` replays one game.

### Results

All runs below are on the committed code (`ts/bots` after the Rio Durant fix was merged in). Seats are rotated. 400 games, all ended, with no errors.

| Lineup | Games | Rules bot wins a seat | Random bot wins a seat | Fair share | Avg rounds |
|---|---|---|---|---|---|
| 4 players: rules + 3 random (seed `b2-4p`) | 200 | **98.5%** (±1.7) | 0.5% (±0.6) | 25% | 6.7 |
| 3 players: rules + 2 random (seed `b2-3p`) | 120 | **98.3%** (±2.3) | 0.8% (±1.2) | 33.3% | 6.2 |
| 4 players: 2 rules + 2 random (seed `b2-half`) | 40 | 47.5% (±10.9) | 2.5% (±3.4) | 25% | 8.1 |
| 4 players: 4 rules (seed `b2-mirror`) | 40 | seat 1 won 14.5, seat 2 won 11, seat 3 won 7, seat 4 won 7.5 | — | 10 each | 9.3 |

**Reading these numbers:**
- Against random bots, the rules bot wins nearly every game. Random is a weak baseline, so this shows mostly that the strategy is coherent: it presses bases, finishes a low player when that leaves it on top, and doesn't throw games.
- The all-rules games are the better test bench from here.
- In those games the first seat wins most often. This may be the initiative or the order of play; it is worth a look before B4 measures anything finer.

**Tuning progression.** Each row is the rules bot's win rate in a 4-player game against 3 random bots, on the tuning seeds `tune1` and `tune2`:

| Step | Win rate |
|---|---|
| First version (8 games) | 25% |
| Stopped using Satine Kryze's self-damaging leader ability, and stopped toggling a search's display card forever | 51% |
| Base damage aimed by the Twin Suns endgame: the leader, not the low player when behind | 59% and 62.5% |
| Effect text read better: Weakness tokens, "in play", draw, "give Sentinel", "a friendly unit deals …", player buttons such as "You" or "Opponent: bot2" | 57.5% and 71% |
| Attack targets judged by the attack logic | 100% and 96% |

The engine never tells a player which unit is attacking while it chooses the target: `CardTargetResolver` drops `attackTargetingHighlightAttacker`. So until the last row, every attack target was picked by the generic card picker. The bot now uses the unit it chose itself.

This is not a crash, so it is not fixed on this track. It also means the client's `isAttacker` highlight is missing during targeting. It is worth a main-track fix.

### Findings

These are fixed on `ts/bot-findings`, which is merged in here (https://github.com/birish03/forceteki/pull/2). Each has a 3–4 player spec in `MultiplayerBotFindings.spec.ts`.
- **Vanguard Ace** and **Display Piece:** the two errors left open from B1 round 7.
- **Rio Durant (Beckett's Right Hands):** passing its When Played crashed a game with several opponents.
  - Cause: `CardAbilityStep` worked out who may trigger a "then" or "if you do" step before checking whether the step happens. It named "the opponent" for a returned unit that didn't exist.
  - Fixed in the engine. It came up three times in the measurement runs.

One bug was in the bot itself and is fixed here: it judged an attack for a unit still in hand (seed `b2-4p-30`).

### Specs
- `test/scenarios/Bots/RulesOfThumbStrategy.spec.ts`, 8 cases:
  - plays the dearest card it can afford;
  - takes a winning trade over a base attack;
  - finishes a low player when the heal leaves it on top;
  - leaves a low player alone when finishing them would hand someone else the win;
  - uses a harmful event on the biggest enemy threat;
  - splits divided damage to defeat what it can;
  - won't use Satine Kryze's leader ability;
  - sees no hidden cards.
- `SelfPlay.spec.ts`: a new case checks that a mixed lineup gives each seat its strategy.

**Next: B3.** Lobby integration: an "Add bot" button behind `BOTS_ENABLED`, playing the rules strategy. (Done; see above.)

---

## 2026-12-02 — B1 continued: crash rounds until the games run clean

The runner now plays each game in its own process with a time limit (`--game-timeout`, default 120 s). A game caught in an endless loop is reported as `hung` with its seed, rather than stalling the whole run.

Rounds of random games. Every fix went to the main track (`claude/jolly-edison-2jsz8g`, PR #1; see `PROGRESS.md`) and was merged in here:

| Round | Games | Ended normally | Notes |
|---|---|---|---|
| 1 | 48 | 28 | first run; 15 games hit a bot bug (distribution Done) |
| 2 | 48 | 41 | bot fixed; multiplayer single-opponent reads everywhere |
| 3 | 30 | 30 | after the first batch of engine and card fixes |
| 4 | 30 | 30 | 5 rarer errors left |
| 5 | 60 | 57 | 2 frozen games (an eliminated player asked to discard), 1 crash |
| 6 | 80 | 79 + 1 hung | the hang was a regression from round 5's fix (the regroup resource prompt); fixed |
| 7 | 80 | **80** | 2 errors left, neither stops the game |

**Still open** (each logged an error but the game went on):
- Vanguard Ace reads `inPlayId` after leaving play (same fix as Lothal Insurgent);
- one more card resources "the opponent" through `ResourceCardSystem` with several opponents. Replay seeds g4p*/g3p* from round 7 to find it.

**Next (B2, rules of thumb):** a strategy that plays the best card it can afford, attacks when the trade is good, claims counters sensibly and targets by value, plus the Twin Suns judgement in `ROADMAP.md`. Measure it against `RandomStrategy` in self-play: win rate over 100 seeded games.

---

## 2026-12-02 — B1: bot driver, self-play runner, crash fuzzer

The main-track work is in pull requests against the forks' `main` (nothing merged yet):
- https://github.com/birish03/forceteki/pull/1
- https://github.com/birish03/forceteki-client/pull/1

The deploy default is now `BRANCH=main`.

**B1, on branch `ts/bots`** (started from the PR head, so it is what `main` will be):
- `server/game/bots/`:
  - `BotChoices.ts` lists every legal answer to a player's prompt, read from the prompt state a browser gets. Each answer is the exact message the browser would send (`[command, ...args]`): buttons, board cards, display cards, per-card buttons, dropdowns, numbers, and a random legal damage or heal split. Indirect damage never goes over a unit's HP.
  - `BotPlayer.ts` decides and sends through the game methods the Lobby calls, then `continue()`.
  - `strategies/RandomStrategy.ts`: uniform over the legal answers. It never cancels unless stuck, and finishes a prompt after a few answers.
  - `SelfPlay.ts` plays a whole seeded game without a server: random legal decks from `buildTestDecklist` (new `randomness` option), 3 or 4 bots, and every player's game state built after each answer. Errors are collected, not thrown.
- `npm run bot-selfplay -- --games N --players 3|4 --seed S [--replay seed] [--json out]`. A seed replays the same game exactly. Each game takes about 5–11 s on this machine; run several in parallel.
- `NoopScheduler` moved to `server/utils/` (the test helper re-exports it).
- Specs:
  - `test/scenarios/Bots/BotChoices.spec.ts` (integration harness, 3);
  - `SelfPlay.spec.ts` (3, exempted in `validateSpecs.ts`: it builds its own Game).
- Bot mistakes fixed along the way:
  - a distribution's Done button is sent with the split, as the client does;
  - "Cancel only" counts as waiting, so a bot never takes back confirmed resources while the others choose;
  - indirect damage is capped at a unit's HP.

**What the fuzzer found.** 96 random games (48 with the fixed bot): 41 of 48 ended normally and 7 crashed. Nearly every error is a multiplayer `getSingleOpponent` read the crash sweep missed. By where it happens:
- **Engine-wide:**
  - `RevealSystem` (the reveal message names "the opponent"; any search-and-reveal);
  - `PlayerTargetSystem` default target;
  - `DistributeAmongTargetsSystem` (indirect damage: Torpedo Barrage, Planetary Bombardment);
  - `ResourceCardSystem` (Galactic Escalation);
  - `TargetResolver.getChoosingPlayer` with `choosingPlayer` relative to the player (Look the Other Way, Stolen Eta Shuttle, Sabine Wren, …);
  - `CardAbilityStep` sub-step player;
  - `DelayedEffectSystem` with 3 targets (Rey / The Eye of Aldhani).
- **Cards:** Grand Admiral Thrawn (Victory Is Mine), Brutal Traditions, Knobby White Ice Spider, Equalize, Commence the Festivities, Lawbringer, Backed by Black Sun, and Take Cover (reading `card` of undefined).

These are fixed on the main track (see the next entry), not on `ts/bots`.
