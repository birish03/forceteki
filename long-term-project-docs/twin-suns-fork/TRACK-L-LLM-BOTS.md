# Track L — LLM bots ("Diplomats"): plan and progress log

A fourth bot level after Easy, Normal and Hard. It plays the table as well as the cards:
- it talks in the game chat;
- it makes deals ("I'll give you this credit if you don't kill my guy. Deal?") and keeps them, or not, as its persona allows;
- it notices when a player breaks a deal with it;
- it reads the card text and knows the four 2026 precons.

The model runs on the user's own PC (an RTX 4070), at no cost per game. This file holds the plan and the log; the
ROADMAP's Track L points here. Newest log entry first, at the end.

**Running the bake-off** (L2, on the desktop): see "L2: the model bake-off" below.

---

## Decisions (the user, 2026-12-13)

- **Personas, picked like a difficulty.** "Add bot" offers Easy, Normal and Hard, then the three Diplomats, each with its
  own name, voice and honesty:

  | Persona | Honesty | Style |
  |---|---|---|
  | **K-2SO** | Keeps every deal until it runs out; anyone who breaks one with it becomes its first target | Blunt, dry, quotes odds |
  | **IG-88** | A mercenary: breaks a deal when breaking it wins the game or gains a lot (by Hard's board score) | Cold, transactional |
  | **L3-37** | A rebel: keeps deals with players who are behind, and drops a deal with whoever leads the moment they lead | Fiery; proposes alliances herself |

  The names and voices (`server/game/bots/llm/Personas.ts`) are a first draft for the user to change.
- **Table chat only** at first. Private whispers can come later, on the 2v2 team-chat pattern.
- **Bots negotiate with people only.** A Diplomat ignores other bots' chat.
- **Where:** L1 in a cloud session (done); L2 onward in a Claude Code session on the user's desktop, where the GPU is.

## The design: the LLM advises, Hard moves

A local model takes seconds an answer, so it is **never on a move's critical path**. Waiting a minute for a bot's move is
what the user asked to avoid.

```
 table chat ───┐                           ┌─> chat lines (rate-limited, filtered)
 game events ──┼─> Diplomat (one per seat) ┤
 state changes ┘   background, async       └─> Stance + DealLedger
                        │ model on the desktop GPU (OpenAI-compatible HTTP)
 bot's prompt ─> DiplomatStrategy = Hard's search + stance bias + deal constraints ─> move (≤3 s, never waits on the model)
```

- **Diplomat** (the model's side) wakes on other players' actions, chat lines, a new round, and the bot being next to
  act, and updates two things:
  - **the stance:** how hard to press each player, which units to protect or go after, and which hand cards to play or hold;
  - **the deal ledger:** the deals it has agreed to.
- **DiplomatStrategy** (the moving side) is Hard. The stance shifts its board score. A choice that would break one of
  its deals is left out while another legal choice remains; the persona's betrayal rule decides when it may break one.
  It uses whatever plan is current, even one a few actions old.
- **Reading the cards** reaches play through the stance. For example, "hold Kouhun Assassination for Maul" becomes a
  bonus or a penalty on Hard's root actions; Hard's search still does the tactics.
- **When the PC is off**, the level is hidden in the lobby, and a Diplomat already seated plays as Hard and says so once.

### What the model is asked

Two prompts, both built only from what the bot's seat can see (`BotBoardView`):
- **Plan**, for the bot's next turn, asked during other players' turns. It returns:
  - a read of the table;
  - a stance for each other player (ally, neutral, rival or target), each with a reason;
  - units to protect and to focus;
  - hand cards to play and to hold;
  - optionally, a deal to propose, with the chat line to send.
- **Negotiation**, for a chat line someone just sent. It returns:
  - whether the line is for the bot, and what it asks, in the model's words;
  - the deal's terms;
  - a decision: accept, counter, refuse, clarify or ignore;
  - a reply in character, of at most 200 characters.

  Each deal term is one promise the engine can check (L4):
  - `noAttack`: a player won't attack a player or one unit;
  - `attack`: a player will attack a player or one unit;
  - `choosePlayer`: when a player has an effect that chooses a player or an opponent, they choose a named one. Examples
    are Count Dooku, Offering Aid; Arms Deal; Coruscanti Spy; Kouhun Assassination; and the Credit-token cards.

  Each term lasts until the end of the phase, the end of the round, or the next round.

The prompt names everything by handle:
- players P1 to P4;
- units in play U1…;
- leaders L1…;
- the bot's hand cards H1….

The engine maps the handles back to cards and drops any it doesn't know. The answer is JSON held to a schema
(`response_format: json_schema`, strict), checked again with zod.

A prompt is about 3,500 tokens (about 14,000 characters). It runs in this order:
1. the persona;
2. a summary of the Twin Suns rules;
3. the bot's own precon's guide and what to fear from the other three;
4. the table: the turn, players, units in play, the bot's hand with costs and text, the last 20 log lines, and the last
   12 chat lines;
5. the task.

Steps 1 to 3 don't change during a game, so they go first, where the model server can keep them cached.

## Phases

| Phase | Where | What | Gate | Status |
|---|---|---|---|---|
| **L1 Foundations** | cloud | Model client, table describer, card text, personas, precon dossiers, the bake-off prompt set and runner | Spec: the describer shows no hidden card | **Done 2026-12-13** |
| **L2 Model bake-off** | desktop | Install a model server; run 2–3 models on the prompt set for speed, answers in shape, and judgement; pick one | Results logged here | Next |
| **L3 Silent strategist** | desktop | Stance, `DiplomatStrategy`, background planning in the lobby driver, the stance and deals in Watch Bots | Overnight self-play: Diplomat ≥ Hard (each with 2 Normals, 4 players, seated fairly); no move waits on the model | |
| **L4 Table talk** | desktop | Chat in and out, `DealLedger`, `PromiseWatcher`, negotiation and proposals, the personas' betrayal rules, a rate limit and the profanity filter | Specs with `FakeLlmClient`: K-2SO never breaks a deal; IG-88 only for a win or a big gain. A live game of 3 people and 1 Diplomat | |
| **L5 Lobby and deploy** | either | The level in the lobby and client, shown only while the model server answers; the droplet reaches the PC over Tailscale (`HOSTING.md`); the fallback to Hard | `Bots.spec.ts`: chat to and from a Diplomat; with the model down, it plays as Hard | |
| **L6 Playtest and tune** | ongoing | Group games, logging every model call, prompt tuning; a LoRA fine-tune only if prompting falls short | The group's verdict | |

### The parts still to build (L3–L5)

| Part | What it does |
|---|---|
| `Stance.ts` | The plan in a form the engine uses: a weight per player (0 truce, 1 neutral, 2 focus), units to protect and to focus, hand cards to play or hold. Unknown handles are dropped. |
| `strategies/BoardScore.ts`, `HardStrategy.ts` | An optional bias: a weight per player on their share of `rivalBaseDamage` and on the value of their units, a bonus per unit, and bonuses on root actions. Without one, nothing changes (the Hard specs stay as they are). |
| `DealLedger.ts`, `PromiseWatcher.ts` | Deals the bot agreed to, each with its terms, expiry and status (proposed, active, kept, broken, expired). The watcher reads attack declarations and choose-player answers. When a person breaks a term, it marks the breach and lowers that player's trust. |
| `Diplomat.ts` | One per seat. `planAsync`, `negotiateAsync` (a chat line in, a reply and terms out) and `proposeAsync`. Debounced; cancelled on undo, at the game's end, or when the lobby goes. Never runs inside `game.simulate`. |
| `strategies/DiplomatStrategy.ts` | Hard plus the stance and the deal constraints. For a persona that may betray, it compares Hard's best try that keeps the deal with its best try that breaks it, and breaks the deal only when the rule allows. `BotStrategyName.Diplomat`. |
| `LobbyBots.ts`, `Lobby.ts` | Chat lines reach the driver (`onChat`), it plans on each state change, and a bot's line goes out through `game.chat`. `llmBotsAvailable` goes in the lobby state, and `addBot diplomat <persona>` works only while the model is up. The protocol specs follow. |
| Configuration | `LLM_BOT_ENDPOINT`, `LLM_BOT_MODEL`, `LLM_BOT_TIMEOUT_MS`, `LLM_BOT_API_KEY` (already read by `buildLlmClientConfigFromEnvironment`), in `GameNodeConfig` and `selfhost/docker-compose.yml`. |
| Client | `LobbyBotSeats.tsx` lists the personas after Hard, each with its one-line tagline, only while `llmBotsAvailable`. `BotWatchPanel` shows the stances and deals. |

## L2: the model bake-off, on the desktop

**The desktop** (the user, 2026-12-13): Windows 11, 32 GB of DDR5, an RTX 4070 with 12 GB (not the Super or Ti), and
an i7-12700KF. The KF has no integrated graphics, so Windows draws its display on the 4070 as well. Expect about
10–11 GB free for the model, not 12, and more taken while a browser or game is open.

**What we're choosing.** Two sizes fit:

| Model size (4-bit) | VRAM | Room for context |
|---|---|---|
| 8B | about 5 GB | 16k tokens or more |
| 12–14B | about 8–9 GB | about 8k tokens, if the display leaves room; otherwise a few layers spill to the CPU and it slows |

Try one or two of each, taking whatever instruct models are current. Today that means Qwen3 8B and 14B, Gemma 3 12B,
or Llama 3.1 8B.

A model that thinks before it answers (writing `<think>…</think>`) is slower. The client strips the thinking, but its
time still counts.

**Steps:**

1. Get the repo ready:

   ```bash
   npm install
   npm run get-cards
   npm run build
   ```

2. Write the prompt set: 5 self-play games of four Normal bots with the precons, 3 positions from each, so 15 plans and
   15 negotiations, written to `llm-bakeoff/` (gitignored):

   ```bash
   node scripts/llm-bot-prompts.js write
   ```

   Each prompt is also written as text, in `llm-bakeoff/prompts/<id>.txt`. Reading one or two is the quickest way to see
   what the model sees.
3. Start a model server and load a model.
   - **Ollama:**
     1. Install it and run `ollama pull <model>`.
     2. Set the environment variable `OLLAMA_CONTEXT_LENGTH=8192` and restart Ollama. Ollama cuts a prompt longer than
        its context window without saying so, and its default window may be smaller than a prompt.
     3. The endpoint is `http://localhost:11434/v1`.
   - **llama.cpp:** start `llama-server -m <model>.gguf -c 8192 -ngl 99 --port 8080`. The endpoint is
     `http://localhost:8080/v1`.
4. Run the set against each model. This takes a few minutes a model:

   ```bash
   node scripts/llm-bot-prompts.js run --endpoint http://localhost:11434/v1 --model <model>
   ```

   Its first request loads the model and is not timed. It writes `llm-bakeoff/results-<model>.md`: a summary table,
   then every answer with the checks it failed.
5. Paste each summary table into this file's log and read the answers. The checks catch only the mechanical mistakes.

**What the checks mean:**

| Check | Passes when |
|---|---|
| handles | Every handle in the answer is one the table has, in a place it fits: a player where a player goes, a unit or hand card where one goes |
| every player | The plan gives a stance for every other player |
| short proposal, short reply | The line is at most 200 characters |
| addressed | The model saw whether the line was for the bot. A line between two other players ("Alice, want to team up on the bot?") isn't |
| reply when answering | An accept, counter, refuse or clarify comes with a reply |
| decision | A vague "deal?" gets clarify, counter or refuse; chatter ("lol that was a brutal turn") gets ignore |
| terms | An accepted or countered deal has a term of the kind the line asked for |

**What a good model looks like:**
- Answered in shape at 95% or more. The schema is strict, so a miss means the server ignores schemas.
- **Negotiation:** 90% of answers within about 5 s. A person waits for these.
- **Plan:** 90% of answers within about 10 s. These run during other players' turns, so they only need to finish
  before the bot's turn comes.
- Prompt tokens near 3,500. A round number at the context size means the prompt was cut.
- Answers that read the table: the right leader, deals that make sense for the bot, replies in the persona's voice.

## What we need from the user

- **For L2:** Claude Code on the desktop, with forceteki cloned (the client can wait until L5). The desktop's specs are
  in "L2: the model bake-off" above.
- **Before L4:** a read of the four precon dossiers (`server/game/bots/llm/Dossiers.ts`). They were written from the
  card texts, not from playing the decks, and the user knows how the precons really play.
- **Before L4:** a read of the personas' voices (`server/game/bots/llm/Personas.ts`).
- **At L5:** a free Tailscale account, on the droplet and on the PC.

---

## Log

### 2026-12-13 — L1: foundations (cloud session)

#### Done

- **Model client** (`server/utils/llm/LlmClient.ts`). It speaks the OpenAI-compatible API, which Ollama, llama-server and
  most cloud services share:
  - `POST /chat/completions`, asking for JSON held to a zod schema (converted with `z.toJSONSchema`);
  - the answer is checked with zod, after stripping `<think>` blocks and code fences;
  - one request at a time, since there is one GPU, from a priority queue: chat replies before deals before plans;
  - a timeout through the scheduler (20 s by default);
  - cancellation while a request is queued or in flight;
  - a health check on `GET /models`.

  Every failure is a result, never a throw:
  - `timeout`, `cancelled` or `unreachable`;
  - `httpError`;
  - `badAnswer`: not JSON, or not the shape asked for.

  `LLM_BOT_ENDPOINT`, `LLM_BOT_MODEL`, `LLM_BOT_TIMEOUT_MS` and `LLM_BOT_API_KEY` are read by
  `buildLlmClientConfigFromEnvironment`. It is in `server/utils/` so that its spec is a fast non-game spec; it knows
  nothing of the game.
- **The table as text** (`server/game/bots/llm/TableDescriber.ts`). It builds the table text from the seat's
  `BotBoardView` only, with the handles above:
  - the turn line;
  - the players: base HP, resources, hand and deck counts, Credit tokens, the base's text, and the leaders with their text;
  - the units by arena: power and HP, damage, ready or exhausted, keywords, upgrades, and the text of the card and of
    its upgrades;
  - the bot's own hand, with what each card costs the bot and its text;
  - the game log and the table chat.
- **Card text:** a new `Card.printedText` getter returns the text, deploy box, epic action and pilot text, for reading a
  card as a player does (never for rules).
- **Chat and log as text** (`GameLogText.ts`):
  - `chatLines` gives the players' own messages;
  - the log lines now read as words where the client draws icons: `{keyword:sentinel}` becomes "Sentinel", and
    `{resource:2}` becomes "2 resources".
- **Personas** (`Personas.ts`): K-2SO, IG-88 and L3-37 as data (name, tagline, betrayal rule, appetite for deals,
  voice). The betrayal logic is L4's.
- **Precon dossiers** (`Dossiers.ts`): for each precon, how it wins, its key cards and combos, its political cards, and
  what the other decks should fear from it. Written from the card texts, for the user to review.
- **The prompts** (`Prompts.ts`):
  - the system prompt: the persona, the Twin Suns rules that matter, the bot's own deck and its rivals;
  - the plan and negotiation messages, with their answer schemas.
- **The bake-off** (`scripts/llm-bot-prompts.js`, `PromptSet.ts`):
  - `write` plays self-play games and reads positions from the first seat at its first action of each round, from
    round 2. For each position it writes:
    - a plan prompt;
    - a negotiation prompt for one of 8 canned chat lines (protect my unit, gang up on the leader, truce, a heal for a
      truce, a threat, chatter, two players plotting against the bot, a vague "deal?"). The lines name real units and
      players on that board.

    Players are renamed Alice, Ben and Cara, and the bot after its persona.
  - `run` sends them to a model server and scores each answer.

  `SelfPlay` gained an `onActionWindow` hook for reading positions.

#### Changed from the plan

- **No `CardGlossary`.** Every card already carries its data, so a getter (`Card.printedText`) replaces loading card
  text at the game's start.
- **The dossiers are strings in `Dossiers.ts`, not Markdown files,** so the build carries them and nothing reads files
  at run time.
- **`FakeLlmClient` moves to L3, where it is first used.** The client's spec uses the existing `FakeHttpClient` and
  `TestScheduler` instead.
- **Simpler terms for now:**
  - Betrayal rules are `never`, `winsOrBigGain` (with a threshold in board score) and `leaderOnly`.
  - A deal lasts until the end of the phase, the end of the round, or the next round. "For n rounds" and "until their
    next action" can come with the ledger in L4 if the model handles the simpler set well.

#### Checked

- **New specs:**
  - `LlmClient.spec` (non-game, 18 specs): config, the request's shape, the key, usage, fences and thinking, bad
    answers, HTTP errors, an unreachable server, the timeout pinned to the millisecond on the virtual clock, the queue's
    order, queue and answer times, cancellation in each state, and the health check;
  - `TableDescriber.spec` (6 specs). Player 2's and player 3's hands, decks and resources never appear in player 1's
    text, though their counts do, and from player 2's seat its own hand shows. Other specs cover seats and counters,
    units and upgrades, leaders deployed and not, the hand, the chat, and icon tokens in the log.
- **Runs:**
  - The prompt set from 2 games: 12 prompts in 6 s, about 14,000 characters (3,500 tokens) each.
  - `run` against a fake model server in the scratchpad, which gave some answers in shape, some not, and one with an
    unknown handle. The summary, the failures and every check came out as expected.
- **Suites:**
  - eslint (whole repo), `validate-cards` and `validate-specs`;
  - the non-game suite (1,775 specs) and the bot specs (104), 0 failures;
  - the whole game suite (11,680 specs; 70 pending, none of them new), 0 failures.

#### Next

1. **L2 on the desktop** (steps above): pick the model, and log the results here.
2. The user reads the dossiers and the personas.
