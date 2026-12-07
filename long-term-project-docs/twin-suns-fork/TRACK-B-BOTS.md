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
