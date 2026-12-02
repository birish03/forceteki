# Track B — Bots: progress log

The bots' own log, kept on branch `ts/bots` apart from `PROGRESS.md`, so the two tracks don't conflict when `main` is
merged in. The plan is in `ROADMAP.md`, "Track B — Bots". Newest entry first.

**Working on this branch:** merge `main` in at the start of each session (`git merge origin/main`). Then:

```bash
npm run build
```

```bash
npm run bot-selfplay -- --games 12 --players 4
```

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
