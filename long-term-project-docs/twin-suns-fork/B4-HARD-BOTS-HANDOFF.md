# B4 — Hard bots: handoff

> **Done 2026-12-07**, on branch `claude/twin-suns-fork-handoff-l2z9di` in both repos (built on
> `claude/elegant-hopper-x6do81`). What was built and measured is in `TRACK-B-BOTS.md`, 2026-12-07 "B4: Hard bots";
> what is left (the playtest, free-for-all base weights) in `ROADMAP.md` B4. The rest of this file is kept as written.

Written 2026-12-07, at the end of the session that finished B3.5, for whoever picks up B4 in a new session. It gathers
what that session learned while scoping Hard bots, so it does not have to be found again. The short plan is
`ROADMAP.md`, Track B, B4; this file is the long version.

**To start a new session, paste:**

> Read `long-term-project-docs/twin-suns-fork/B4-HARD-BOTS-HANDOFF.md` on branch `claude/elegant-hopper-x6do81` of
> birish03/forceteki (fetch that branch first: it is not merged into `main`). Base your work in both repos on that
> branch. Then follow the handoff, starting with step 1.

---

## Where things stand

- **Branches.** All the recent work is on `claude/elegant-hopper-x6do81` in both forks, pushed and **not merged into
  `main`**: the user is holding the PRs for now. B4 builds on it, so base the new session's branch on it, in the
  client too (it has the bot deck button):

  ```bash
  git fetch origin claude/elegant-hopper-x6do81
  git checkout -b <the session's branch> FETCH_HEAD
  ```

- **Track B so far** (`TRACK-B-BOTS.md` has the details, newest first):
  - B1: the bot driver, the self-play runner, the crash fuzzer.
  - B2: rules of thumb (`RulesOfThumbStrategy`), shown to players as **Normal**. Random is shown as **Easy**.
  - B3: bots in a lobby (private, best-of-one Twin Suns, server flag `BOTS_ENABLED`), merged into `main` on 2026-12-04.
  - Bots on 2v2 teams (2026-12-06).
  - B3.5 (2026-12-07):
    - bots play the four 2026 Twin Suns precons, or a deck built around their leaders;
    - the host can give a bot a deck by link;
    - bots resource by the user's rundown.
- **Playtests.** The user can't playtest for a while. Judge B4 by self-play and by test positions, not by the group.

## What the user decided

- **Hard** is a new level beside Easy and Normal. Normal stays as it is.
- Up to about **4 seconds** of thinking per action is fine ("most of us take a bit longer anyway").
- B5 (an LLM choosing moves) only if B4 disappoints.
- No PRs unless the user asks. Commit and push on the session's branch.

## Getting started

- Node 26: `export PATH=/root/.local/node-v26.12.1-linux-x64/bin:$PATH`.
  - If it is missing, see the session start checklist in `PROGRESS.md`.
  - In the client, run npm through `env -u PATH PATH=/root/.local/node-v26.12.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin`.
- Card data: `npm install`, then `npm run check-card-data`. If that fails, run `npm run get-cards`, which needs host
  `admin.starwarsunlimited.com`.
- Build: `npm run build` (self-play and the tools run the build, not the source).
  - Don't rebuild while self-play runs: a game that loads half-built files crashes.
- One spec: `npm run test-fast -- build/test/scenarios/Bots/RulesOfThumbStrategy.spec.js`.
- Self-play 2v2, one Normal against Easy, seats rotated:

  ```bash
  node scripts/bot-selfplay.js --teams --games 16 --strategies rules,random,random,random --parallel 4 --game-timeout 180 --decks bot
  ```

  - `--decks bot` deals the precons, as a lobby does.
  - `--json out.json` saves every game.
  - `--replay <seed>` plays one game again exactly.
- The lookahead prototype:

  ```bash
  node long-term-project-docs/twin-suns-fork/tools/bot-lookahead-timing.js [seed] [round]
  ```

  It plays a 2v2 self-play game to bot1's first action in that round. Then it tries each of bot1's actions: plays it
  out, rolls it back, and times both. It is the Hard bot's inner loop in miniature; read it before step 2.

## The bot code today

| File | What it is |
|---|---|
| `server/game/bots/BotPlayer.ts` | One seat: `getChoices()` lists the legal answers to its prompt, `decide()` asks the strategy, `sendCommand()` sends the answer as a client would. |
| `server/game/bots/BotChoices.ts` | `IBotChoice`: `kind` (button, card, …), `label`, `cardUuid`, `command`, `isDone`. |
| `server/game/bots/strategies/IBotStrategy.ts` | `choose(choices, context)`. It is **synchronous**. |
| `server/game/bots/strategies/BotStrategyName.ts`, `BotStrategies.ts` | The enum (`random`, `rules`), `createBotStrategy`, `isBotStrategyName`. Hard is added here. |
| `server/game/bots/strategies/RulesOfThumbStrategy.ts` | Normal. Notes follow the table. |
| `server/game/bots/strategies/BotEvaluation.ts` | Values: `unitValue`, `cardValue`, `judgeAttack`, `baseDamageValue`, `eliminationValue`, `teamBaseDamageWeight`, `resourcePreference`. The board score (step 3) builds on these. |
| `server/game/bots/BotBoardView.ts` | What the bot may see (`visibleCard`: no hidden hands or deck order), costs with the aspect penalty, the team helpers (`isFriendly`, `hasStandingBase`). |
| `server/game/bots/LobbyBots.ts` | `LobbyBotDriver`. Notes follow the table. |
| `server/game/bots/SelfPlay.ts`, `scripts/bot-selfplay.js` | Self-play: no server, no browsers. |
| `server/game/bots/BotDecks.ts`, `TwinSunsPrecons.ts` | The bots' decks. |
| `server/gamenode/Lobby.ts` | `addBot` / `removeBot` / `changeBotDeck`, `botsAllowed`. A private lobby's undo is `UndoMode.Free`. |
| Client `src/app/_constants/constants.ts` | `BotDifficulty` (Easy = `random`, Normal = `rules`). |
| Client `src/app/_components/Lobby/_subcomponents/LobbyBotSeats/LobbyBotSeats.tsx` | `botDifficultyLabels`, `AddBotControl`. Test: `test/lobby/botSeats.test.tsx`. |

**Normal** (`RulesOfThumbStrategy.ts`):
- It scores each action in bands: trade 100, deploy 90, play 50, attack a base 45, ability 25, claim 10.
- It remembers what it set out to do (`intent`) to answer that action's follow-up prompts.
- It skips a card for the rest of the round after it backs out of it, or after 3 picks.

**`LobbyBotDriver`** (`LobbyBots.ts`):
- It moves one bot, one answer at a time, 800 ms after each new state (`MoveDelayMs`).
- `bot.decide()` runs inside that scheduled task, synchronously.
- A bot that answers the same prompt too often concedes (`MaxAnswersToOnePrompt`).

## What was measured

- **Choices.** On mid-game 2v2 boards the bot had 8–11 actions to choose from. Round 5 of seed `la1`: 3 claims and 7
  cards.
- **Time.** Playing one action out took 7–90 ms, and rolling it back 10–50 ms. That is 0.3–0.8 s for all of them, which
  leaves room within 4 s to try the best few targets of each card too.
- **The board comes back exactly.** After a rollback only three things differ:
  - one more chat line (the undo's own message);
  - the message count;
  - the prompt flag `playerIsNewlyActive`.

  This is why the script prints `identical=false`.
- **The game state is small.** It is about 4 KB serialized (`v8.serialize(game.state)`).

## Engine facts the sandbox must deal with

These came up while scoping, and each needs an answer in step 2.

1. **How to roll back.** `game.rollbackToSnapshot(playerId, { type: SnapshotType.Action, playerId, actionOffset: 0 })`
   returns to the start of the player's current action. It restarts the pipeline at the action window, with a **new
   prompt uuid**. To try every choice, re-find each one after each rollback by `kind|label|cardUuid`, as the script does.
2. **Rollback needs undo turned on.** With `UndoMode.Disabled` the engine takes no snapshots at all (`SnapshotManager`:
   `moveToNextTimepoint`, `takeSnapshot`), and `rollbackToSnapshot` returns false. Bot lobbies are private, so they use
   `UndoMode.Free` today, but Hard must not depend on the lobby's setting.
3. **A rollback is visible.** It:
   - adds the alert "{0} has rolled back to their previous action" to the chat;
   - counts against the player's free undos (`freeUndoLimit.incrementUses`);
   - logs "Rollback operation completed". Its state capture fails in a 4-player game ("invalid number of players: 4"),
     which needs fixing.
4. **Chat alerts push states to the players.** `GameChat.addAlert` calls `pushUpdate`, which in a lobby sends every
   player a state. Any alert during a simulation would send the players a state from a future that never happens.
   **Mute it while simulating.**
5. **Randomness.** A snapshot keeps the random generator's state (`SnapshotFactory`: `rngState`), and a rollback
   restores it. So a simulated shuffle or random effect turns out exactly as the real one will: the bot could foresee
   it. Give each simulation its own seed. The rollback puts the real state back anyway.
6. **Hidden information.** A simulation runs on the real deck and hands, so a simulated draw shows the real next card.
   This needs a design choice in step 2 or 4:
   - The board score must use hand sizes only.
   - Shuffle the deck inside the simulation with the simulation's own seed, so a draw shows nothing real.
   - Don't let Normal's follow-up answers depend on a card the bot couldn't know.
7. **One server for every lobby.** The driver calls `decide()` synchronously. Thinking for 4 s that way would freeze
   every lobby on the server. Hard must think in slices:
   - Each try (play out, score, roll back) runs within one tick, about 20–150 ms.
   - It yields between tries (`setImmediate`, or the server's scheduler).
   - The live game is restored before each yield, so a player's message never lands on a simulated board.
   - After each yield it checks the game hasn't moved on (the prompt uuid, the action number) before trying more or
     answering. Someone may have conceded, left, or chatted.
8. **Errors.** If a simulation throws: roll back, mark that action as bad, and go on. If the rollback itself fails,
   stop thinking and answer as Normal would. The game must never be left in the middle of a simulation.
9. **Timers.** Bot lobbies are private, and private lobbies have no action timers. Thinking time costs nobody's clock
   yet, but the 4 s cap still matters to the players waiting.

## The plan

About 5–8 sessions. The order matters: measure, then make simulation safe, then score, then the bot.

### Step 1. Measure first (½–1 session)

- **Test positions.** A board in the `setupTestAsync` schema with a known right answer that Normal gets wrong, in a new
  spec, e.g. `test/scenarios/Bots/HardPositions.spec.ts`. Examples:
  - an attack that defeats a unit is worth more than base damage on this board;
  - play the unit before the upgrade that needs it;
  - use the removal event on the biggest threat, not the first one;
  - deploy the leader now rather than later.

  Ask the user whether the group remembers any situations of their own. Mark the ones Normal fails `xit` with a reason,
  and turn them on in step 4.
- **Benchmark.**
  - Self-play with Hard against Normal: 2v2 (`--teams --strategies hard,rules,hard,rules`), 3 players and 4 players,
    seats rotated (the runner does that).
  - Add the time per decision (mean and slowest) to the runner's summary and its `--json`.
- **Seat 1.** In B2, with four Normal bots, seat 1 won 14.5 of 40 games and seats 3 and 4 about 7 each
  (`TRACK-B-BOTS.md`, B2 results). Find out whether that is the initiative, the order of play or chance before judging
  Hard by win rates.

### Step 2. A sandbox in the engine (1–2 sessions)

A quiet "try this, then put it back" for bots, apart from undo. Build it from the snapshot machinery in
`server/game/core/snapshot/` (`SnapshotFactory`, `SnapshotContainerBase`) rather than a copy of it (CLAUDE.md: don't
duplicate logic). Something like `game.simulate(run)`, or a `BotSandbox` beside the bots.

The sandbox:
- takes its own snapshot, whatever the lobby's undo setting;
- mutes `pushUpdate`, chat and alerts, and the undo log;
- gives the simulation its own random seed, and settles how hidden cards are handled (facts 5 and 6);
- runs the simulation, then restores the board, the random generator, the chat and the undo history exactly;
- never counts as anyone's undo;
- restores everything even when the simulation throws.

Also fix the 4-player rollback log capture (fact 3).

Specs:
- after a simulation, every player's `getState` is exactly what it was, chat included;
- no state is pushed during a simulation;
- it works with `UndoMode.Disabled`;
- the free-undo count and the undo history are unchanged;
- a simulation that throws still restores the board;
- a simulated random effect doesn't foresee the real one;
- 2-, 3- and 4-player games all work.

Run `npm run test-undo` / `jasmine-undo-parallel`: the undo suite covers the machinery this touches.

### Step 3. The board score (1–2 sessions)

How good a board is for the bot's team, in the points `BotEvaluation` already uses (about one point per point of base
damage). It counts:
- the base race: in 2v2 the weakest standing base of each team (`teamBaseDamageWeight`, `eliminationValue`); free for
  all, by the Twin Suns end of game;
- units in play (`unitValue`) and upgrades;
- ready resources and the initiative;
- hand size, counted only;
- threats: enemy ready power that can reach the bot's team's bases next.

Tune the weights by self-play. Specs: obvious orderings (a unit defeated, a base damaged, a unit lost) score the right
way round.

### Step 4. The Hard bot (1–2 sessions)

`HardStrategy`, `BotStrategyName.Hard = 'hard'`.

**In its action window:**
1. List the actions: cards, abilities, attacks, claims, pass.
2. Order them by Normal's score, so the best are tried first.
3. Play each out in the sandbox, with Normal answering the follow-up prompts, until the action is over: the active
   player changes, or the bot is back at its action window.
4. Score the board, and roll back.
5. For attacks, try each target. For a card with targets, try the best few that Normal would pick.
6. Pick the best score within about 3 s. The user allows up to 4 s, so keep a margin.

**Everywhere else**, Hard answers as Normal does: follow-up prompts, resourcing, mulligan, setup.

**Async.** `IBotStrategy.choose` is synchronous, so add an async path for Hard: `decideAsync`, the driver awaiting it,
and `SelfPlay` too. Easy and Normal can stay synchronous. Fact 7 says how to think in slices.

**It must not cheat:** no peeking at hands or deck order. Its score uses only what `BotBoardView` shows.

Specs:
- the step 1 positions now pass;
- the board is unchanged after thinking;
- no state is pushed while it thinks;
- it answers within the cap, on the harness's virtual clock in a lobby spec;
- in a lobby, a player's message while it thinks is handled correctly.

### Step 5. Tune and ship (1 session)

- Self-play until Hard clearly beats Normal. Agree the bar with the user, e.g. Hard and Normal beating two Normals
  well above 50% in 2v2, over at least 100 games.
- Client:
  - `BotDifficulty.Hard = 'hard'` and its label in `botDifficultyLabels`, so `AddBotControl` offers it;
  - update `test/lobby/botSeats.test.tsx`.

  The server accepts it as soon as `isBotStrategyName` knows it. Add a Hard row to the lobby `Bots.spec.ts`.
- Docs:
  - a `TRACK-B-BOTS.md` entry (newest first);
  - the status in `ROADMAP.md` B4;
  - a dated entry in `PROGRESS.md`.
- Ask the user before opening PRs.

### Not in B4

- Looking several turns ahead: with four players each further reply multiplies the cost by ten or more.
- Coordinating with a human teammate beyond counting their cards as its own side.
- Reading card text to judge cards (the rundown's "it depends on the text").

## Other open items (not B4)

- **B3.5 playtest.** The group with bots on the precons and a bot given a deck by link, whenever they can play.
- **PRs.** The B3.5 work on `claude/elegant-hopper-x6do81` (both repos) is waiting for the user's go-ahead.
- **T8.** Bounty in 2v2 is still todo (`RULES.md`).
- **Vuutun Palaa.** It lets the teammate's Droids be exhausted as if they were resources. That needs a ruling or a
  group decision.

## Conventions to keep

- Follow each repo's `CLAUDE.md`. In particular:
  - every engine change needs specs;
  - server specs use the `serverIntegration()` harness, with no `as any`;
  - prefer enums;
  - regenerate captures only with `npm run capture-states -- --update`;
  - don't duplicate logic.
- **Checks before pushing.**
  - Engine:
    - `npx eslint --quiet`, `npm run validate-cards`, `npm run validate-specs`;
    - `npm run test-parallel`, `npm run jasmine-undo-parallel`, `npm run test-nongame`;
    - `npm run capture-states -- --check`;
    - a self-play run.
  - Client: `npm run lint`, `npm run build` (after `rm -rf .next`), `npm run test:run`.
- Docs are written plainly, newest entry first, with the measured numbers and the commands to reproduce them.
