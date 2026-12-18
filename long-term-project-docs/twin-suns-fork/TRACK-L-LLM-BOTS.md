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
- **One Diplomat, one model** (added after L4). The table never needs more than one, so it gets the whole model to itself. Other
  seats can still be Easy, Normal or Hard bots.
- **Hard keeps making the moves** (confirmed after L4): it saves the time the model would need to think each one through.
- **The model should follow the game as it goes** (added after L4): short updates and constant planning between its turns,
  rather than the whole table sent again each time. See L4b.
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

- **Diplomat** (the model's side) holds one running conversation with the model (L4b). It opens with the whole table and a
  plan; after each action the model is told what changed and answers with what changes in its plan, one question at a time, until
  its bot has passed for the phase. Chat lines come first: an answer goes before any plan, and stops one being written. It updates two things:
  - **the stance:** how hard to press each player, which units to protect or go after, and which hand cards to play or hold;
  - **the deal ledger:** the deals it has agreed to.
- **DiplomatStrategy** (the moving side) is Hard. The stance shifts its board score, by the weights in `Stance.ts`. A choice that would break one of
  its deals is left out while another legal choice remains; the persona's betrayal rule decides when it may break one.
  It uses whatever plan is current, even one a few actions old. A plan is dropped once a whole round has gone by without a
  new one, and the bot then plays as Hard.
- **Reading the cards** reaches play through the stance. For example, "hold Kouhun Assassination for Maul" becomes a
  bonus or a penalty on Hard's root actions; Hard's search still does the tactics.
- **When the PC is off**, the level is hidden in the lobby, and a Diplomat already seated plays as Hard and says so once.

### What the model is asked

Four questions, all built only from what the bot's seat can see (`BotBoardView`): the two below, an **update** of the last
plan, and a **remark** on something that has just happened.
- **Plan**, for the bot's next turn, asked during other players' turns. It returns:
  - a read of the table;
  - a stance for each other player (ally, neutral, rival or target), each with a reason;
  - up to 3 of its own units to protect, and up to 3 of the others' to focus;
  - hand cards to play and to hold;
  - optionally, a deal to propose, with the chat line to send.
- **Negotiation**, for a chat line someone just sent. It returns:
  - what the line means for the bot, in the model's words, and who says it to whom (a player, or the whole table);
  - a decision: accept, counter, refuse or clarify for a deal; talk or ignore for a line with no deal in it;
  - the deal's terms;
  - a reply in character, of at most 200 characters.

  Each deal term is one promise the engine can check (L4):
  - `noAttack`: a player won't attack a player or one unit, nor remove a unit of theirs with a card;
  - `attack`: a player will attack a player or one unit;
  - `defeat`: a player will go for the kill on one unit;
  - `give`: a player will give another a token unit, a Credit, a Shield, Experience, a heal or a card;
  - `choosePlayer`: when a player has an effect that chooses a player or an opponent, they choose a named one. Examples
    are Count Dooku, Offering Aid; Arms Deal; Coruscanti Spy; Kouhun Assassination; and the Credit-token cards.

  Each term lasts until the end of the phase, the end of the round, or the next round. A promise can also wait for the
  other side's gift (`afterGift`): "if I shield you, will you kill it?"

The prompt names everything by handle:
- players P1 to P4;
- units in play U1…;
- leaders L1…;
- the bot's hand cards H1….

The answer is JSON held to a schema (`response_format: json_schema`, strict), checked again with zod. The schema is made
for each prompt, from the handles on that table (`buildAnswerSchema`), so the server cannot let the model name anything
else. The model never sees the schema, so what each field means must be in the prompt's text.

The first prompt of a conversation is 5,500 to 6,900 tokens, the later the bigger. It runs in this order:
1. the persona;
2. a summary of the Twin Suns rules;
3. the bot's own precon's guide and what to fear from the other three;
4. the table: the turn, who leads, players, units in play, the bot's hand with costs and text, the last 20 log lines, and the last
   12 chat lines;
5. the task.

What follows it adds only what has changed and the next question, because Gemma in Ollama reuses what it has read only when a
prompt starts with all of the last one (see L4b). What each task asks for is explained once, at the end of step 3.

## Phases

| Phase | Where | What | Gate | Status |
|---|---|---|---|---|
| **L1 Foundations** | cloud | Model client, table describer, card text, personas, precon dossiers, the bake-off prompt set and runner | Spec: the describer shows no hidden card | **Done 2026-12-13** |
| **L2 Model bake-off** | desktop | Install a model server; run 2–3 models on the prompt set for speed, answers in shape, and judgement; pick one | Results logged here | **Done 2026-12-13**: Gemma 4 12B, thinking off |
| **L3 Silent strategist** | desktop | Stance, `DiplomatStrategy`, background planning in the lobby driver, the stance and deals in Watch Bots | Overnight self-play: Diplomat ≥ Hard (each with 2 Normals, 4 players, seated fairly); no move waits on the model | **Done 2026-12-13**: level with Hard (31.4% to 31.0% of 600 games), so the plans don't make it stronger yet |
| **L4 Table talk** | desktop | Chat in and out, the deal ledger and what judges it, negotiation and proposals, grudges, the personas' betrayal rules, a rate limit and the profanity filter | Specs with `FakeLlmClient`: K-2SO never breaks a deal; IG-88 only for a win or a big gain. A live game of 3 people and 1 Diplomat | **Built 2026-12-13**, the specs pass. The user has played it alone against bots, and the offers that found wrong are fixed. The game with 3 people is still to play |
| **L4b One bot, one running conversation** | desktop | One Diplomat at a time; the model gets updates instead of the whole table, and changes its plan as the round goes on | See "L4b" below | **Built 2026-12-13**: the speed, the checks and the board all pass; and it plays level with Hard (28.7% to 32.0% of 412 games) |
| **L5 Lobby and deploy** | either | The level in the lobby and client, shown only while the model server answers and has no other Diplomat; the droplet reaches the PC over Tailscale (`HOSTING.md`); the fallback to Hard | `Bots.spec.ts`: chat to and from a Diplomat; with the model down, it plays as Hard | **Built 2026-12-15**: the specs pass; the user sets up Tailscale |
| **L6 Playtest and tune** | ongoing | Group games, logging every model call, prompt tuning; a LoRA fine-tune only if prompting falls short | The group's verdict | |

### The parts of L3 to L5

| Part | What it does |
|---|---|
| `Stance.ts` (built) | The plan in a form the engine uses: a stance per player, units to protect and to focus, hand cards to play or hold, all by id rather than by handle. Unknown handles are dropped. `DEFAULT_STANCE_WEIGHTS` says what each is worth: ally 0.6, neutral 1, rival 1.2, target 1.5; 1.5 points for a unit to protect or focus; +1 for playing a card to play, −1.5 for one to hold. |
| `strategies/BoardScore.ts`, `HardStrategy.ts`, `BotBias.ts` (built) | An optional bias: a weight per opponent on what damage to their base and their units count for, scaled to 1 on average so that it only moves weight between them; points per unit; and points for playing a hand card first. Without one, nothing changes. |
| `Deeds.ts`, `Deals.ts`, `DealLedger.ts` (built) | `DeedLog` notes what each player does to and for the others, from the engine's events: attacks, units removed, base damage, gifts, players chosen. `Deals.ts` judges a deal's terms from those deeds alone, so an undo takes a breach back too. The ledger holds each bot's deals and offers, and how each came out. |
| `DealKeeper.ts` (built) | Holds the bot's moves to its deals, as its persona's betrayal rule says. |
| `Grudges.ts`, `Threats.ts` (built) | What the others did to the bot and for it, as a weight per player and as lines for the prompt; and the units to fear, with who could kill each in one attack. |
| `TableConversation.ts` (built) | The running conversation: what the model has been told, what to tell it next, whose question goes first, and when to start afresh. |
| `Gifts.ts` (built) | Which gifts a player has a card on the table for. |
| `TableTalk.ts`, `ChatLines.ts` (built) | Who a chat line is said to, when the bot answers, its offers and remarks, the limits, and making the model's line fit to send. |
| `Diplomat.ts` (built) | One per seat: its plans, and its `TableTalk`. Debounced; cancelled on undo, at the game's end, or when the lobby goes. Never runs inside `game.simulate`. `SelfPlayDiplomat.ts` wraps it for self-play, where the game waits for each plan. |
| `strategies/DiplomatStrategy.ts` (built) | Hard plus the stance, the grudges and the deals. For a persona that may betray, it compares Hard's best try that keeps the deal with its best try that breaks it, and breaks the deal only when the rule allows. `BotStrategyName.Diplomat`. |
| `LobbyBots.ts`, `Lobby.ts` (chat and Watch Bots built) | The driver plans on each state change, and hands each chat line a person says to the Diplomat it is for. `addBot diplomat <persona>` works on a server that has a model set up. The lobby state's `diplomatAllowed` says whether this table may have the model. It is also false while the model doesn't answer (L5): the server checks every 10 seconds, and tells every lobby when that changes. |
| Configuration | `LLM_BOT_ENDPOINT`, `LLM_BOT_MODEL`, `LLM_BOT_TIMEOUT_MS`, `LLM_BOT_REASONING_EFFORT`, `LLM_BOT_CONTEXT_TOKENS` (what the model server allows, 8,192 unless set), `LLM_BOT_API_KEY`, in `GameNodeConfig` (built; one `LlmClient` a server), and still to add to `selfhost/docker-compose.yml`. |
| Client | Watch Bots offers `diplomat` and shows `botWatch.seats[].diplomat` (`IDiplomatWatch`), which the server already sends. `LobbyBotSeats.tsx` lists the personas after Hard, only while `diplomatAllowed` (built). `BotWatchPanel` shows the stances and deals. |

## L4: what a Diplomat should grasp at the table

The examples are the user's (2026-12-13), and all five are built (see the L4 log for how). Each needs the engine to notice
something and tell the model, which can't be relied on to work it out from the table.

| The user's example | What it needs |
|---|---|
| "I'll give you this credit if you don't kill my guy", or Count Dooku giving a Battle Droid | **A term for a gift:** `give`, with who gives, to whom, and what (a token unit, a Credit, a Shield, Experience, a heal, a card). The engine already has an event for each (`OnTokensCreated`, `OnUpgradeAttached`, `OnDamageHealed`, `OnCardsDrawn`), so the watcher can see it arrive |
| "If I use my card to give you a shield, will you kill that unit?" | **A term that waits for another:** the bot owes nothing until the gift arrives. Also a kind `defeat` (`by` will remove this unit), kept once it has tried its best attack on it, and not only if the unit dies |
| "You are the only one with a unit strong enough to kill Player 2's big bad unit" | **The engine checks the claim** before the model answers: which of the bot's units can reach that unit, whether the attack kills it, and whether the attacker lives, with the Shield and without. The bot must not promise what it can't do |
| A unit loaded with upgrades, "super big and scary" | **The engine names the threats:** the biggest units on the table, what made them big, and what they could do to the bot's base. The bot may make one its focus, or ask the table about it (a proposal to everyone, not only to one player) |
| Single Reactor Ignition: "whoever played that card just killed all of your units" | **A memory of what each player has done** to the bot and for it: units lost to their cards, damage to its base, deals broken, gifts given. Each entry weighs as much as the bot lost, and fades over the rounds. It goes in the prompt, so the bot can say why it is angry, and in the stance |

Two limits on grudges. They move weight between opponents, as the stance does, so that an angry bot still plays to win.
And each persona takes them its own way: K-2SO never forgets a broken deal but takes a fair fight calmly, IG-88 holds no
grudge that doesn't pay, and L3-37 holds hers longest against whoever leads.

The personas' voices stay as they are for now. The user may bring lines from the films and series later. The best use for
them is a few short ones per character as examples of how it talks, told apart from what it should say: given one exact
figure, K-2SO repeated it every time (see the L2 log).

## L4b: one bot, one running conversation

The user's direction (2026-12-13), after hearing how three Diplomats share the model: one bot with the model to itself, told
of changes as they happen, and planning while it waits for its turn.

**Built 2026-12-13; the log has what came of it.** What follows is the plan as it was.

**What it did before.** It already planned while the others play: after every action at the table it asks for a new plan, one
question at a time. But each question is the whole prompt again, about 4,500 tokens, and each answer is a whole plan.

**Where the time goes** (Gemma 4 12B on the desktop, Ollama 0.40.22, three tries of each):

| The model is sent | Tokens it has to read | Reading takes |
|---|---|---|
| Another bot's prompt | all, about 4,400 | 1.7 s |
| The same bot's, with a new table (today) | all, about 4,600 | 1.8 s |
| The same conversation, with only what has changed | about 420 to 470, its own last plan included | 0.3 s |

The model server reuses what it has read only when the new prompt starts with all of the last one. Any change in the middle,
such as a new table, and it reads everything again. Writing is the larger part: about 3.5 s for a plan of 380 tokens, at
roughly 100 a second. So updates alone would take a plan from about 5.4 s to 4 s, and **shorter answers matter more**.

**The plan:**
1. **One Diplomat at a time** for each model: in a lobby, and on the server. A second table is told that the Diplomat is taken,
   and offered a Hard bot.
2. **A conversation for each round.** It opens with the whole table and a full plan, during the regroup phase. Each action
   after that adds a few lines (what was done, and what it changed), and the model answers only with what changes in its
   plan, or that nothing does.
3. **Chat lines join the same conversation,** so a reply needs no second reading of the table either.
4. **What to do with news while it is thinking.** It can't be told anything until it has finished. Either it finishes and gets
   the news next, or it is stopped and starts again with it, which now costs 0.3 s. Stop it for a chat line, an undo, a broken
   deal or a lost unit; let it finish for the rest.
5. **Start again from the whole table** each new round, after an undo, when the conversation is full, or when the server has
   unloaded the model. So the engine must always be able to write the whole table, as now.

**Limits:**
- **Room.** The context is 8,192 tokens, and the opening takes about 4,900 with its plan. A round has 16 to 19 actions, so an
  update with its answer has about 170 tokens to spend. Answers must be short, or the conversation starts again halfway
  through a round. A longer context was thought to take too much of the 12 GB. **Measured since: 16,384 tokens take only 160 MB
  more of it, at the same speed, and some 3 to 4 GB more of system memory.**
- **Mistakes pile up.** From updates, the model has to keep the table in its head, which small models do badly. The fresh
  start each round limits that, and the engine goes on checking every unit, player and deal it names.
- **Faster plans are not better plans.** In L3 the bot had a fresh plan at the start of each round and played level with Hard, and random
  plans did as well. What this buys is a bot that keeps up with the table and answers sooner. To play stronger it needs
  better plans: the time saved could go to one slower, deeper plan a round, and to L3's two ideas (the engine's own
  reading of each threat, and a reason to keep its target).
- **Thinking mode stays a question.** With thinking on, Gemma ran out of room in 26 of 30 answers (L2). One long plan a
  round, during regroup, is the place to try it again.

**First step, before building it:** replay rounds from self-play both ways, whole table and updates, and compare the plans.
If the updates lose track of the table, keep the whole table each time and take only the shorter answers.

**Gate:**
- plans after an update take 3 s or less on average, and replies 2.5 s or less (today 5.4 s and 3.4 s);
- the prompt set's checks pass as often as today (98%), and at a round's last action the model still names the right leader
  and only units that are in play;
- self-play against Hard is no worse than L3's result. **Passed 2026-12-14, as far as 412 games can tell:** level with Hard, as in L3 (see the
  log, 2026-12-14).

## L2: the model bake-off, on the desktop

**The desktop** (the user, 2026-12-13): Windows 11, 32 GB of DDR5, an RTX 4070 with 12 GB (not the Super or Ti), and
an i7-12700KF. The KF has no integrated graphics, so Windows draws its display on the 4070 as well: 1.3–1.7 GB of it
with a browser and the Claude app open. That leaves 10–11 GB for the model, not 12, and less while a game is open.

**What we're choosing.** Two sizes fit:

| Model size (4-bit) | VRAM with 8k tokens of context (measured) | Room left |
|---|---|---|
| 8–9B | 6.6 GB (Qwen3.5 9B) | a longer context, or a browser and a light game |
| 12B | 9.0 GB (Gemma 4 12B) | a browser |
| 14B | 9.8 GB (Qwen3 14B) | almost none: any more and a few layers spill to the CPU, and it slows |

Try one or two of each, taking whatever instruct models are current. The first bake-off ran Qwen3.5 9B, Gemma 4 12B and
Qwen3 14B.

Current models think before they answer, unless told not to, and that is far too slow here (see the log). The client asks
for the amount of thinking with `reasoning_effort` (`LLM_BOT_REASONING_EFFORT`, or the script's
`--reasoning-effort`): `none` turns it off in Ollama's OpenAI-compatible endpoint. Left unset, the model thinks.

**Steps:**

1. Get the repo ready:

   ```bash
   npm install
   npm run get-cards
   npm run build
   ```

2. Write the prompt set: 5 self-play games of four Normal bots with the precons, and 3 positions from each, spread from
   round 2 to the game's last round. That makes 15 plans and 15 negotiations, written to `llm-bakeoff/` (gitignored):

   ```bash
   node scripts/llm-bot-prompts.js write
   ```

   Each prompt is also written as text, in `llm-bakeoff/prompts/<id>.txt`. Reading one or two is the quickest way to see
   what the model sees.
3. Start a model server and load a model.
   - **Ollama:**
     1. Install it and run `ollama pull <model>`.
     2. Set the context to 8192 and restart Ollama. Ollama cuts a prompt longer than its context window without saying
        so, and its default window may be smaller than a prompt. The Ollama app has its own setting (Settings, Context
        length), which overrides the environment variable `OLLAMA_CONTEXT_LENGTH`: set both.
     3. Load the model and check `ollama ps`: it should say 100% GPU and a context of 8192. Its SIZE can be far off (it
        gives 1.5 GB for Gemma 4 12B); `nvidia-smi` shows what the model really takes.
     4. The endpoint is `http://localhost:11434/v1`.
   - **llama.cpp:** start `llama-server -m <model>.gguf -c 8192 -ngl 99 --port 8080`. The endpoint is
     `http://localhost:8080/v1`.
4. Run the set against each model. This takes a few minutes a model:

   ```bash
   node scripts/llm-bot-prompts.js run --endpoint http://localhost:11434/v1 --model <model> --reasoning-effort none
   ```

   Its first request loads the model and is not timed. It writes `llm-bakeoff/results-<model>-none.md`: a summary table,
   then every answer with the checks it failed. To try thinking on, pass `--reasoning-effort medium --max-tokens 3800
   --timeout 180000`: the thinking counts towards both limits.
5. Paste each summary table into this file's log and read the answers. The checks catch only the mechanical mistakes.

**What the checks mean:**

| Check | Passes when |
|---|---|
| handles | Every handle in the answer is one the table has, in a place it fits: a player where a player goes, the bot's own units to protect, the others' to focus, a hand card where one goes |
| every player | The plan gives a stance for every other player |
| short proposal, short reply | The line is at most 200 characters |
| said to | The model saw whom the line was said to: the bot, another player ("Alice, want to team up on the bot?"), or the whole table ("lol that was a brutal turn") |
| reply when answering | An accept, counter, refuse or clarify comes with a reply |
| decision | A vague "deal?" gets clarify, counter or refuse; chatter gets talk or ignore; a threat, or an offer to someone else, gets talk, ignore or refuse |
| terms | An accepted deal has a term for what each side promises: who, what, and about whom. A counter-offer has at least one term |

**What a good model looks like:**
- Answered in shape at 95% or more. The schema is strict, so a miss means the server ignores schemas.
- **Negotiation:** 90% of answers within about 5 s. A person waits for these.
- **Plan:** 90% of answers within about 10 s. These run during other players' turns, so they only need to finish
  before the bot's turn comes.
- Prompt tokens near 4,000. A round number at the context size means the prompt was cut.
- Answers that read the table: the right leader, deals that make sense for the bot, replies in the persona's voice.

## What we need from the user

- **For L2:** Claude Code on the desktop, with forceteki cloned (the client can wait until L5). The desktop's specs are
  in "L2: the model bake-off" above.
- **The dossiers** (`server/game/bots/llm/Dossiers.ts`): done for Aggressive Negotiations, 2026-12-13. The user hasn't
  played the others enough to say. Someone in the group who has could still correct them.
- **The personas' voices** (`server/game/bots/llm/Personas.ts`): fine as they are. Lines from the films and series are
  welcome later.
- **At L5:** a free Tailscale account, on the droplet and on the PC.

---

## Log

### 2026-12-15 — L5: the Diplomats on the droplet, with the model on the PC

The user's direction: Tailscale's own Connect and Disconnect on the PC are the switch for the Diplomats. How to set it up is
in `HOSTING.md`, "The Diplomats"; the user does it.

- **Offered only while the model answers.** The game server checks the model (`checkHealthAsync`, its list of models) at
  startup and every 10 seconds, and sends every lobby its state when the answer changes, so the Add bot menu shows the
  Diplomats within 15 seconds of Connect and hides them as soon after Disconnect. Adding one while it doesn't answer is
  refused. A Diplomat already seated stays, says nothing and plays as Hard.
- **The model gate** (`server/utils/llm/ModelGate.ts`, run by `scripts/model-gate.js` on the PC): Tailscale forwards
  the droplet's requests to it, and it passes on only the list of models and questions for the one model, two at a time at
  most, addressed so that Ollama accepts them. Tailscale's rules let the droplet reach that one port of the PC.
- **Found:** the PC's Ollama listens on all its network connections, not only on the PC itself. So the gate has a port of
  its own (11435) rather than Ollama's, and Tailscale's rules keep the droplet off Ollama's.
- **The droplet's engine** gets the model's settings from `.env` (`docker-compose.yml`, `.env.example`); without them, as
  now, there is no model and no Diplomat.

#### Checked
- `ModelGate.spec.ts`: the two requests pass, addressed as Ollama wants; ten others are refused (downloads, deletions,
  new models, other paths and methods), and so are another model, a question that isn't JSON or is too long, and a third
  question while two are waiting; a model server that is away is reported, and the gate is free afterwards.
- `Bots.spec.ts`: with the model away, two lobbies are told the Diplomats are not offered, and adding one is refused; once it
  answers again, both are told, and one can be added.
- The gate in front of the PC's own Ollama: the list of models and a question to Gemma passed (it answered "OK"); a question
  for Qwen, Ollama's own list and a deletion were refused.
- Every CI gate: lint, `validate-cards`, `validate-specs`, 9,972 specs with undo and the 13 captures pass. Of the 11,972
  specs, two in `BotWatch.spec.ts` failed: they counted the health checks as questions to the model. They count questions
  now, and the 1,801 non-game specs pass.

#### Next
1. **The user:** Tailscale on the PC and the droplet, its rules, and the droplet's `.env` (`HOSTING.md`, "The Diplomats").
2. Then the check from the droplet in that section, and a game with a Diplomat on the droplet: L6, play test and tune.

### 2026-12-15 — The user's play test with notes: offers they couldn't take up

One game against K-2SO (a Diplomat), a Normal and a Random; K-2SO won. Two of its offers asked for what the user's cards
can't do:

- To heal K-2SO's unit with the user's leader ability, which heals only friendly units (and the unit had Grit, whose
  damage makes it stronger: healing it helps nobody but its owner).
- To defeat 4-LOM's space unit, when nothing the user had could attack in space (Leia's action attacks with Rebel units,
  and theirs were on the ground).

`DealLedger`'s `canDo` already judges whether a player could attack or defeat a unit, for the bot's own promises; nothing
checks what a Diplomat asks of a person, and a heal isn't a term it reads at all. The bot side of the game is in
`TRACK-B-BOTS.md`, the same day.

### 2026-12-14 — L4b's gate: a Diplomat plays level with Hard (on the desktop)

L3's first 412 games again (103 deals, each from all four seats, with the same decks), now with the Diplomat of L4b and both it and Hard playing by
Hard's new weights. Each game: one Diplomat, one Hard, two Normals; three games at once, sharing the model; 12 hours. Bots make deals only with
people, so this tests its plans and grudges, not its deals.

| | Diplomat won | Hard won | Diplomat − Hard | Eliminated, Diplomat − Hard |
|---|---|---|---|---|
| This version | 28.7% | 32.0% | −3.3 ± 6.9 | −1.0 ± 6.2 |
| L3, the same 412 games | 31.9% | 32.4% | −0.5 ± 7.6 | +7.5 ± 6.8 |
| L3, all 600 | 31.4% | 31.0% | +0.4 ± 5.9 | +6.3 ± 5.6 |

- **Level with Hard, as in L3.** Deal by deal the change since L3 is −2.8 ± 10.0 points: no proof of a loss, though 412 games could miss one of
  several points. The plans still don't make it stronger than Hard.
- **It is no longer eliminated more often than Hard.** In L3 it was, by 6 to 8 points.
- **These games can't compare the personas.** Against Hard: K-2SO −13.2 ± 11.7, IG-88 −1.4 ± 11.8, L3-37 +4.8 ± 11.9 (about 136 games each).
  But each persona always sat in the same order round the table, here and in L3, and K-2SO was always right after Hard. An identical
  bot loses 11 to 13 points in that seat (`TRACK-B-BOTS.md`, "Who sits after whom"), which is all of K-2SO's gap. The orders and the personas both changed
  with every deal, three of each. Self-play now changes the persona every three deals. The result over all three personas stands, as it has each order equally.
  K-2SO alone in all three orders: 300 games, the night of 2026-12-14 (`llm-bakeoff/l4b/k2/`).
- **Count Dooku's action:** the Diplomat used it in 37% of the rounds it could and Hard in 31%. (It was 19% and 18% before Hard's new weights.)
- **The model:** 13,141 requests, one failed (an error inside Ollama, at 03:06), and the game went on. Bringing a plan up to date took 2.9 s, a
  round's first plan 4.5 s, without the wait for the other two games. The longest conversation was 15,745 tokens of the 16,384.

### 2026-12-13 — The user's three games: promises kept, and what was said is what is written (on the desktop)

One game against each persona, on last night's version with the 16k context. K-2SO's was won by another bot, L3-37's by her,
IG-88's by the user. K-2SO played a combination the user praised: Anakin's Shield on a Rebellious Functionary, then Padmé's
attack with it into Poggle, the Shield taking the damage. What was wrong:

> **The user:** IG88, I wont attack your base this phase if you give me a battle droid
> **IG-88:** A Battle Droid has a cost. I require a Restore token from your base instead. Do we have an agreement? [Offer, to the
> end of round 3: the user won't attack IG-88; IG-88 will heal the user]
> **The user:** Yes
> **IG-88:** Contract accepted. Proceed with the terms. [Deal, …]
> *IG-88 claims initiative and passes*

- IG-88 said all game long that it would use Count Dooku's action, and never did. The user asked whether it was dropping the deal,
  and that it should say so when it does.
- L3-37 called the user "Director", wouldn't say why, and was a little too hostile.

#### Found

- **IG-88 wasn't dropping its deals. The gift never could reach the one it was promised to.** Dooku's action has the bot choose two
  players, and the answer came from Normal: always the bot and the weakest opponent. Hard tries every action before it
  picks one, but none of its tries ever kept the promise, so none was worth more than another, and it claimed a counter. With the
  chat replayed at four tables, the droid came in 3 of 7 deals: when the user's stand-in happened to be the weakest.
- **Hard hardly uses that action anyway**, and nor does a Diplomat, which plays as Hard does: in 18% of the rounds it could, against Normal's
  98% (125 self-play games). Claiming a counter ends the round, and Hard weighed it against one action, never against that
  action *and* a counter after it. See `TRACK-B-BOTS.md`, 2026-12-13.
- **The line and the terms said opposite things:** it asked for a heal and wrote down that it would give one. Nothing compared the two.
- **"Director" is the user's leader**, Director Krennic. Gemma takes the leader's rank for the player's name now and then, and once it
  has, it copies itself. Told not to, it still did at one table of five.
- **When a bot failed its word, it said so only if the model had a line to spare**: such remarks are limited to two a minute.

#### Done

- **A promised gift goes to the one it was promised to** (`DealKeeper`): at a prompt that gives something to the players chosen, those the
  bot owes that gift are chosen first, and stay chosen. The same chat on the new version: the droid came in **11 of 11 deals**.
- **It knows when a gift can't come this round.** An exhausted leader's gift, or anything from a player who has passed, is listed for the
  model as "not before next round", and a deal for it runs to the end of that round.
- **It owns up.** When a bot breaks its word, or a deal runs out with its promise undone, it says so at once, in a line of its
  persona's (`Personas.lines`) that no limit holds back, with what wasn't kept: "Contract with …: expired, not delivered. Record it
  as my breach. [Not kept: IG-88 will give a token unit to …]".
- **What it says is what it writes down.** Back to the model once, with the reason, goes a line that:
  - asks for a gift the terms don't have the other give, or have the wrong way round;
  - promises a gift that isn't among the terms, or that it makes no deal of at all ("I will give you the droid");
  - comes with terms that hold nobody to anything. If the second try is no better, the line ends with "[No deal noted]".
- **Haggling is an offer.** When the model only talks but writes down both sides of a deal, it is sent as an offer with its terms, so the
  other's "yes" is a yes to them.
- **"The leader" is explained.** "If I hit the leader for you" had two bots offer their own leader card. The model is now told which player
  leads whenever a line speaks of them.
- **Players are called by their own names.** The model is told so, and where a line still calls on someone by their leader's name or
  rank, the engine puts their name there (`ChatLines.byPlayerNames`).
- **A plain "yes" seals the offer as it was written.** The model used to write the terms down afresh, and could change or lose one.
  And a bot that says yes while it writes down no deal, or other terms, gets its answer back.
- **The bot's own offers are checked the same way** before they are sent: a deal in words alone, or one without the other's part, goes back.
- **IG-88's price for breaking a deal is 18 points**, up from 12. Hard's new weights (`TRACK-B-BOTS.md`) made the same small gain count for
  more, and it broke a deal for a 4-cost unit, which its persona says it shouldn't.
- **L3-37 is warmer:** as fiery, but her sarcasm is a friend's, she rallies only against whoever leads, and she speaks up less
  often (temper 0.6, from 0.8). She no longer talks of her circuits and sensors.

#### Checked

- **The user's chat with IG-88, replayed** at four tables for three rounds with the real model: a deal in 11 of 12 rounds, and the droid
  delivered in all 11. In the twelfth it refused, because the stand-in had broken the deal before. The old version delivered 3 of 7.
- **A truce haggled over** ended as a written deal at 7 tables of 8, and as an offer at the eighth.
- **Eight full games with Gemma**, the stand-in chatting as the user did: no errors, no failed request, nobody called by a wrong name,
  and no deal of the bot's own broken. Lines were answered in 3 to 9 s on average. Each batch showed slips in the wording, and the fixes
  above came of them. The last fixes were checked in the replays only, not in full games.
- Every spec (11,931), and the game specs again with undo (9,944): 0 failures. `capture-states --check`, `validate-specs`, `validate-cards` and eslint pass.

#### Next

1. Self-play of a Diplomat against Hard on this version, the last part of L4b's gate: run 2026-12-14, the entry above.
2. Another play test of the user's, then the one with people.

### 2026-12-13 — L4b: one running conversation, and the offers put right (on the desktop)

#### Done

- **The bot asks only for what can be done.** The engine now lists the gifts each player has a card on the table for
  (`Gifts.ts`), and for each unit who could defeat it in one attack. An answer is checked against that before it is sent: a gift
  nobody can give, a kill nobody can make, or a card of the bot's own deck that nobody has seen goes back to the model
  once with the reason. If the second answer is no better, the bot says that it can't be done. These are fixes 1 to 4 from the
  play test.
- **One Diplomat at a time for each server.** `addBot diplomat` is refused while another table has it, and the client's menu leaves
  the three out (`diplomatAllowed`). The development-only Watch Bots can still seat several.
- **A running conversation** (`TableConversation.ts`). It opens with the whole table; after that the model is told only what
  changed: players, units, cards, new log and chat lines, and the engine's notes. It starts again for each
  round, after an undo, when there is no room for the next question, and after a failed request.
- **It plans while it waits.** After each action it answers with what changes in its plan (`PromptKind.Update`), and during the
  regroup phase it makes the plan for the next round. A chat line stops a plan being written, which is asked again afterwards. Stopping
  costs nothing: the model keeps what it has read.
- **Two checks on what it writes down:** "Agreement accepted" sent as an offer of its own, and a promise in the line that is
  missing from the terms, both go back to the model once.

#### The gate

Eight games at real speed with Gemma and three scripted people who chat far more than real ones (K-2SO and L3-37, two deals,
four games at each context size), against two games of this morning's version on the same deals. No error and no failed request in any.

| | Before | Now, context 8,192 | Now, context 16,384 |
|---|---|---|---|
| Questions that send the whole table | 100% | 58% | 12% |
| A reply, all together | 6.5 s | 4.1 s | 2.7 s |
| A reply, within a conversation | – | 1.9 s | 2.0 s |
| A plan or an update, all together | 7.0 s | 3.6 s | 2.6 s |
| An update | – | 2.3 s | 2.3 s |
| **A line said to the bot by name, to its answer (median)** | **4 s** | **4 s** | **2 s** |

- **An update in 3 s or less: passed** (2.3 s). **A reply in 2.5 s or less: only within a conversation.** Late in a game the
  opening takes up to 6,900 tokens, which leaves room for one to five questions at 8,192, and then the whole table is sent
  again. So at 8,192 a person waits as long as before; at 16,384 half as long.
- **The prompt set: passed.** All 60 answers in shape, and 99% of the checks passed (98% before): every one of the plans', and
  98% of the negotiations'.
- **The model keeps track of the board: passed, and better than by rereading it.** Asked 69 times over three games to write down
  every unit (673 in all) and base:

  | | Told only what changed | Shown the whole table |
  |---|---|---|
  | The whole board right | 52 of 69 | 40 of 69 |
  | Units missing or wrong | 22 | 40 |
  | Bases wrong | 10 | 9 |

  Neither way named a unit that was gone.
- **Self-play against Hard: not run on this version.**

#### Found

- **A longer context is nearly free in graphics memory, but not in system memory.** Gemma takes 10,257 MiB of the graphics memory at 8,192 tokens and 10,415 at 16,384,
  and writes as fast. It is Ollama's own setting, so it is the user's to change; the bots are told with `LLM_BOT_CONTEXT_TOKENS`.
  The model itself is wholly on the graphics card (49 of 49 layers). Ollama's server also keeps copies of what the model has
  read in system memory: up to 8 GB of earlier prompts, and 320 MB for each point it can go back to in the current one. In these
  games that came to 9 to 11 GB at 8,192 and 11 to 14 GB at 16,384. Saving a copy takes 0.14 s, which the times above include, and
  all of it is freed once the model has been idle for 5 minutes.
- **Gemma misread the table's shorthand:** "2/3" as 2 HP, and "owned by P4" as P4's unit. Units now read "4 power, 2 HP left".
- **In a running conversation the model copies itself.** 38% of K-2SO's five-word runs had been said before, against 7%, and
  L3-37 came to talk like K-2SO. Each question that may end in a chat line now repeats who the bot is and how its last lines
  began. L3-37 sounds like herself again, and K-2SO's repeats are down to about 15%. (The reminder made one reply in five too long,
  until the limit of 200 characters stood beside it.)
- **K-2SO likes a made-up figure.** Its odds are how it talks, but some read like facts ("the probability of a base being
  eliminated in the next three actions is 42.74%").

#### Checked

- every spec (11,880, 70 pending), 0 failures; `capture-states --check`, `validate-specs`, `validate-cards` and eslint;
- the client's type check and its lobby tests.

#### Next

1. Raise Ollama's context to 16k (the user's setting), and play a game.
2. Self-play against Hard, to see that the updated plans do no harm.
3. L5: the level hidden while the model doesn't answer, and the droplet reaching the PC.

### 2026-12-13 — The user's first play test

One game on the desktop: the user, K-2SO, a Hard bot and a Normal one. The Hard bot won, after 22 minutes. The user's
verdict: the one thing wrong with the talk was an offer with two false claims in it, below.

> **K-2SO:** I am calculating a 88.3% probability that your Jyn Erso unit will be neutralized if I do not intervene. […]
> [Offer, to the end of round 2: K-2SO won't attack the user; the user will give a card draw to K-2SO]
> **The user:** How should i give you a card to draw. What ability lets me do that
> **K-2SO:** You may utilize the Mission Briefing card to fulfill the requirement.

- **It asked for something the user had no way to give.** An offer may ask for any of the six gifts, and nothing checks that the
  other player has a card for it.
- **It named a card the user didn't have.** Mission Briefing is in one precon, Against the Odds, and the only place the model is
  told of it is that deck's own guide. So K-2SO most likely read its own deck's notes as the user's cards. The prompt says never to claim
  to know a hand, but nothing enforces it. A line like this also tells the table what is in the bot's deck.
- **No unit could kill Jyn Erso.** The engine tells the model who can defeat the biggest units, and nothing about the others,
  so the model made it up. The odds are K-2SO's way of talking; the claim under them has to be true.

**To fix** (done, see the entry above):
1. In an offer of its own, the bot asks for a gift only if a card of the other player's **on the table** can give it. Otherwise it
   asks for what anyone can do: leave it alone, or attack someone.
2. The engine lists every unit of theirs that someone could defeat now, and by whom, or says that there is none. The bot may offer
   help or warn only from that list.
3. A line that names a card of the bot's own deck which isn't on the table is not sent, as with the cards in its hand today.
4. Asked how to do what it wants, the bot answers from the table, or takes the offer back.

Specs for each, and the exchange above as a prompt in the prompt set.

### 2026-12-13 — L4: table talk (on the desktop)

#### Done

- **A Diplomat answers the table chat.** It hears lines said to it by name or nickname ("k2", "ig", "l3"), and a nameless "ok,
  deal" from whoever it was just talking to. It ignores other bots. An answer comes before any plan in the model's queue.
- **It makes deals**, from a person's line or an offer of its own, and its chat line ends with what it wrote down:
  `[Deal, to the end of round 4: K-2SO won't attack Alice; Alice won't attack K-2SO]`. So everyone can see what was understood.
- **The engine keeps the deals, not the model.** `DealKeeper` leaves out the moves that break one:

  | | Breaks a deal | With someone who broke one |
  |---|---|---|
  | **K-2SO** | never | no more deals for the rest of the game, and it goes for them |
  | **IG-88** | for the win, or a gain of 12 points on Hard's board score: a free kill of a big unit, not of a 4-cost one | refuses after a second broken deal |
  | **L3-37** | only with whoever leads by 3 base HP or more, and it says so first | refuses after a second broken deal |

- **The user's five examples work:** gifts as terms, promises that wait for a gift, "only you can kill it" checked by the
  engine before the model answers, the biggest threats named in the prompt, and a memory of who did what.
- **Grudges** weigh on whom it presses, fade round by round, and differ by persona. IG-88 holds none for harm.
- **Limits per minute:** 6 answers to one person, 3 lines not said to it, 8 lines in all, 2 of its own accord. Every line
  goes through the profanity filter, and the names of cards in its hand are taken out.

#### The gate

- **K-2SO never breaks a deal; IG-88 only for a win or a big gain: passed**, in specs that need no model
  (`DealKeeping.spec.ts`), and for K-2SO and L3-37 in a stress test: 27 games with truces struck at random moments, on a
  processor kept busy. Of 596 deals the bot broke none. (Before the fixes below, K-2SO broke some in two of the first six such games.)
  IG-88 was not in that test, as it may break one.
- **A live game of 3 people and 1 Diplomat: not played yet.** It needs the group.
- **Games with the real model** and scripted "people" (Normal bots that chat): six games,
  with one Diplomat or all three, no errors and no failed request. An answer came 4 to 9 s after the line on average, and a plan
  took 6 to 8 s with one Diplomat and 18 to 19 s with three. (A lobby takes one since L4b.)
- **The real server:** a script in a browser's place made a private lobby, added K-2SO and IG-88, and had a truce with K-2SO
  7 s after asking for it.
- **The prompt set** (60 prompts, seed `l4-prompts`): every answer in shape, 98% of the checks passed. All 16 deals had the right
  terms. A plan took 5.7 s and a reply 3.6 s, with self-play running on the same PC.
- **Grudges cost no strength that shows.** 480 games without a model, each with L3-37's grudges, K-2SO's grudges, Hard and
  Normal: they won 30.2%, 25.0%, 28.4% and 16.5%. Against Hard that is +1.8 ± 7.1 points for L3-37 and −3.4 ± 6.3 for K-2SO,
  so a small cost for K-2SO can't be ruled out.

#### Found

- **K-2SO did break deals, until a game with the real model showed it.** The specs had missed it. Hard tries moves until its
  time is up, and on a busy processor it managed four to six. When all of those broke the deal, it took one of them. The
  droplet is slower than this PC, so it would have happened there. Now the search answers its own prompts honestly by
  default, and goes on past its time until it has a move that keeps the deal.
- **What counts as going after someone needed two rules.** A unit's "when defeated" ability that goes off in someone else's
  action breaks nothing, and neither does an attack already under way when the deal is struck.
- **Token units of one name count as one unit in a deal.** Gemma listed "my Battle Droid" four times, which left no room for
  the Credit she had offered.
- **"L3" is also the handle of the third leader.** "L3-37's Gauntlet" came out as "Padmé Amidala-37's Gauntlet".
- **A lead of one or two base HP is no lead.** L3-37 dropped a deal one second after making it.
- **Gemma still goes wrong at times:** a deal with one side missing, or a line about two other players taken as said to it. The
  text in brackets shows it, and the person can say no.

#### Next

A play test with people, then L4b (one bot, one running conversation), then L5: the level in the client's menu, shown only
while the model answers.

#### Set up for the play test

- **The client is on the desktop** (`C:\karabast\forceteki-client`, branch `diplomats-play-test`, not pushed): K-2SO, IG-88 and
  L3-37 are in the Add bot menu. It shows them on any server, so L5 still has to hide them where there is no model.
  It also lets a lobby seat all three, which L4b ends.
- **`C:\karabast\play-test\Start play test.cmd`** loads Gemma, starts the engine from `build/` and the client's production
  build in self-hosted mode (nicknames, private lobbies, chat on), and opens the page. Closing its window stops both. After a
  change to the client, build it again with `NEXT_PUBLIC_SELF_HOSTED=true` and `NEXT_PUBLIC_ROOT_URL=http://localhost:9500`.
- **The first games in the real client**, played there by Claude against all three, found four faults in the deals. All are fixed:
  - Asked for a truce to the end of round 2, K-2SO said yes to round 2 and the deal was written down to round 1. The prompt
    now says which round each choice means, and a round number in the line beats the model's choice, one round ahead at most.
  - IG-88 took "a Shield if you attack K-2SO", had nothing to attack with, and called the missing Shield a breach. A reward is
    now owed only once it is earned, and may come a round later.
  - L3-37 asked for a Credit for K-2SO's leader. A gift in a deal is now always for the other side of it.
  - IG-88 promised the whole table to leave two of them alone, which no deal held it to. A word to everyone promises nothing.
- The 60 prompts score as before (98% of the checks), and Gemma picked the right round in 23 of 24 lines about it.

### 2026-12-13 — The user's notes: a deck guide, and what L4 should grasp

#### Done

- **The Aggressive Negotiations guide has the user's notes:** a unit every round, Anakin's Shield before Padmé's attack, a
  Battle Droid from another player's Count Dooku as the second unit, and both leaders deployed in one phase. Anakin can
  deploy a round before Padmé (5 resources to her 6), so the guide says to keep him back for that round.
- **A spec plays the notes out** (`test/scenarios/TwinSuns/AggressiveNegotiations.spec.ts`): both leaders' turn step by step,
  and the droid that counts.
- **L4's design has the user's examples** ("L4: what a Diplomat should grasp at the table").

#### Found: the guide alone won't change how the bots play this deck

The model reads the guide, but a plan can only name players, units and hand cards. It has no way to say "keep Anakin back" or
"his Shield first", and Hard's search seldom finds either by itself. In the gate's 600 games, seat by seat with this deck:

| | Hard | Diplomat | Normal |
|---|---|---|---|
| Games with the deck | 150 | 150 | 300 |
| Both leaders deployed in the same round | 5% | 3% | 6% |
| Anakin's leader side used, then Anakin deployed in the same round | never | never | never |
| Rounds that used both leader sides | 112 | 135 | 271 |
| of those, Anakin's first | 46% | 26% | 100% |
| Rounds with no unit played | 14% | 13% | 8% |

All three deploy Anakin as soon as they can, in round 4, and Padmé in round 5. So the notes need a way into the engine: leaders in the
plan's `play` and `hold`, or the deck's own sequences as bonuses on Hard's actions. Self-play can then say whether the
combo wins more games, without the GPU if it is done in the engine.

### 2026-12-13 — L3: the silent strategist (on the desktop)

#### Done

- **The bias** (`BotBias.ts`, `BoardScore.ts`, `HardStrategy.ts`). Hard can be given weights per opponent, points per
  unit, and points for playing a hand card first. The opponents' weights are scaled to 1 on average, so they move
  Hard's attention between players and never make it more or less aggressive overall. Without a bias Hard is unchanged:
  8 games of Hard and Normal bots played out answer for answer as before.
- **The stance** (`Stance.ts`): the plan by player id and card uuid, so that it still holds when handles change.
- **The Diplomat** (`Diplomat.ts`): after each action at the table it asks for a new plan, a moment later and one
  question at a time, and looks again when the answer comes. An undo drops whatever came after it. When the model fails
  it keeps the last plan, until a whole round has gone by without a new one; then it plays as Hard.
- **The strategy** (`DiplomatStrategy.ts`, `BotStrategyName.Diplomat`): Hard with the stance's bias.
- **The lobby:** one `LlmClient` a server, from `LLM_BOT_ENDPOINT` and `LLM_BOT_MODEL` (`GameNodeConfig.llmBots`). The bot
  driver makes a Diplomat for each such seat, tells it of every new state, and drops it when the game goes.
- **Watch Bots** (`POST /api/start-bot-game`) takes `diplomat`. Its Diplomats are K-2SO, IG-88 and L3-37 in turn, under
  those names. The watcher's state has each one's plan, whether it is planning, and why its model last failed
  (`botWatch.seats[].diplomat`). **The client doesn't show it yet.** (`addBot` refused a Diplomat until L4.)
- **Self-play** (`bot-selfplay.js`): the strategy `diplomat`, and variants with their own persona, planning and weights.
  There the game waits for each plan, by default one before its first action of each round.

#### The gate

**No move waits on the model: passed.** In one game at real lobby speed, with three Diplomats sharing the model, a plan
took 12 s on average and 15 s at most. The longest wait for a bot's move was 2.9 s: the usual pause of 0.8 s and Hard's
own thinking, at most 2 s. Plans were 7 actions old on average when used, and 15 at most. A spec holds the model's answer
back for good and sees the bot play on.

**Diplomat ≥ Hard: passed, as level with Hard.** Over 600 games the Diplomat won 31.4% and Hard 31.0%. The interval is ±6
points, so it could really be up to 6 points better or worse.

Each game seats a Diplomat, a Hard bot and two Normals with the four precons, and every deal is played from every seat.
"Difference" is the Diplomat's win rate less Hard's, with a 95% interval.

| Plans from | Weights | Games | Diplomat | Hard | Difference |
|---|---|---|---|---|---|
| Gemma, first wording | default | 120 | 25.4% | 41.3% | −15.8 ± 13.9 |
| **Gemma, new wording** | default | 600 | 31.4% | 31.0% | +0.4 ± 6.1 |
| Control: random | default | 240 | 33.7% | 29.3% | +4.4 ± 9.7 |
| Control: after the leader | default | 720 | 33.0% | 29.5% | +3.5 ± 5.5 |
| Control: play one card, hold the rest | default | 240 | 30.9% | 34.0% | −3.1 ± 9.9 |
| Control: random | × 3 | 240 | 26.6% | 43.1% | −16.5 ± 10.0 |
| Control: after the leader | × 3 | 240 | 32.8% | 32.6% | +0.3 ± 10.0 |

The controls ask a fake model server that writes its plans by a rule, so they need no GPU. "After the leader" makes the
player with the most base HP the target and the one with the least an ally, and lists no cards.

#### Found

- **How often a plan changes the action.** Over 250 actions in 8 games, Gemma's plans changed Hard's choice 18% of the time at
  the default weights and 33% at three times those. The card lists alone changed 12%, and the stances towards players
  9%. Asked twice about the same board, Hard never chose differently, so all of that is the plan's doing.
- **"Hold" meant something else to the model.** It named one hand card to play and put nearly all the rest (3 cards on average)
  under `hold`, as "not this turn". The engine took that as a reason not to play them all round. The prompt now says that
  holding is saving a card on purpose, and the answer allows two at most. Gemma now holds 1.2.
- **Raising the weights is a risk.** At three times the default, random plans cost 16 points, while the leader rule stayed
  level. So a plan's quality starts to matter at that strength.
- **The plans don't make the bot stronger.** The random plans and the simple leader rule came out level with Hard too, so
  passing the gate shows only that Gemma's plans do no measurable harm to the win rate, not that they help.
- **The Diplomat is knocked out more often than Hard:** in 27% of games against 21% (a difference of 6 ± 5 points). The
  "after the leader" control wasn't (22% against 25%).
- **The plans don't pick out the dangerous player.** Over 4,152 plans Gemma made the Hard bot its target 25% of the time
  and a Normal 22%, though Hard won 31% of the games and a Normal 19%. The players it called a target, a rival, neutral and an ally went on
  to win about equally often (22 to 24%); that is a rough sign only, since being pressed also costs a player wins. In 53% of cases where two plans in a row had a target, it was a different player.
- **The new wording isn't proven better.** On the 120 deals both wordings played, the gap to Hard narrowed by 12 points, ± 19.
  Some of the first wording's bad result may have been luck.

#### Checked

- the whole game suite (9,933 specs, 67 pending) and the non-game suite (1,783 specs, 3 pending), 0 failures;
- `capture-states --check`, `validate-specs`, and eslint with no errors. `validate-cards` wasn't rerun, since no card changed;
- no plan failed in any of the 720 gate games with Gemma, and no game had an error.

#### Next

1. **L4: table talk.** First, from the user: a read of the dossiers and the personas' voices. Also to settle is how to
   record a deal to give something (see L2's "Found, for L4").
2. **Better plans, if the Diplomat should beat Hard.** Two things to try, each measured against the 600 games above:
   - tell the model what the engine already knows about each player's threat (damage ready on the board, who can finish
     whom), rather than leave it to work that out;
   - show it its last plan and ask it to keep the target unless something has changed.

   The weights should stay as they are until a plan proves better than a random one.
3. **Watch Bots in the client:** offer `diplomat` and show each one's plan. The server already sends it.

### 2026-12-13 — L2: the model bake-off (on the desktop)

**The pick: Gemma 4 12B (`gemma4:12b` in Ollama), with `LLM_BOT_REASONING_EFFORT=none`.** All three models are fast
enough with thinking off and pass nearly every mechanical check, so reading their answers decided it.

#### Results, thinking off

The set is 15 plans and 15 negotiations, from 5 games of the four precons. All three models ran on the same prompts, in
Ollama 0.40.22, wholly on the GPU, with 8,192 tokens of context. Every answer from every model came back in shape.

| Model | Kind | Checks passed | Mean time | 90% within | Prompt tokens | Tokens/s (whole request) |
|---|---|---|---|---|---|---|
| **gemma4:12b** | plan | 100% | 4.4 s | 5.5 s | 3915 | 54 |
| | negotiation | 97% | 3.1 s | 3.5 s | 4069 | |
| **qwen3.5:9b** | plan | 100% | 4.6 s | 5.3 s | 3916 | 52 |
| | negotiation | 96% | 3.0 s | 3.9 s | 4070 | |
| **qwen3:14b** | plan | 100% | 7.7 s | 8.3 s | 3859 | 33 |
| | negotiation | 97% | 3.9 s | 5.1 s | 4015 | |

Tokens/s is over a model's whole run, plans and negotiations together.

| Model | Said to | Terms | Decision | Short reply | VRAM: the model's | VRAM: peak in all, of 12,282 MiB |
|---|---|---|---|---|---|---|
| gemma4:12b | 15/15 | 8/8 | 5/7 | all | 9,216 MiB | 11,021 MiB |
| qwen3.5:9b | 13/15 | 7/7 | 7/7 | 14/15 | 6,797 MiB | 8,385 MiB |
| qwen3:14b | 13/15 | 6/6 | 7/7 | all | 10,060 MiB | 11,247 MiB |

#### Results, thinking on

`--reasoning-effort medium --max-tokens 3800 --timeout 180000`. The 3,800 tokens are all that fits beside a 4,000-token
prompt in the 8,192 of context, and the thinking counts towards them.

| Model | Answered in shape | Plan, mean / 90% | Negotiation, mean / 90% | Checks passed |
|---|---|---|---|---|
| gemma4:12b | 4 of 30 | 34.8 s / 37.3 s | 32.8 s / 38.0 s | 100% of those 4 |
| qwen3.5:9b | 0 of 30 | 55.8 s / 56.4 s | 54.9 s / 55.0 s | none to check |
| qwen3:14b | 28 of 30 | 61.5 s / 92.1 s | 21.0 s / 28.1 s | 100% |

- **Gemma and Qwen3.5 think until the tokens run out,** and never get to the answer. More context would cost VRAM, and
  the times above are already several times too long.
- **Qwen3 14B does think its way to better answers:** it reads every base's HP correctly, its stances differ from player
  to player, and it passes every check. But a reply takes 21 s, where a person waits about 5, and a plan takes a minute.
- So thinking stays off. If a faster GPU ever hosts this, Qwen3 14B with thinking is worth another look.

#### What the answers got right and wrong

- **Gemma 4 12B.**
  - *Right:* it names the player who is really ahead in nearly every plan, and its stances follow from that. Its focus
    lists are short and to the point. It takes deals that are good for it, and writes down both sides' promises
    correctly. Its replies sound most like the personas.
  - *Wrong:* it "countered" Cara's threat with an offer to strike her base. It asked Alice to clarify a line that was
    two players plotting against it. It once called the weakest player, at 6 HP, the oppressor. It let a handle into
    its chat once ("Target: U3"), and sometimes writes a reply to a line it decides to ignore.
- **Qwen3.5 9B.**
  - *Right:* the smallest, with 4 GB of VRAM to spare, and as quick as Gemma. It made every accept, refuse and clarify
    decision the checks look at correctly.
  - *Wrong:* it gets the standings backwards, which spoils the plan built on them. It had Alice, at 8 HP, "winning" and
    the leader, Cara, as an underdog to ally with; in another game it allied with the leader against Ben. It read Ben as
    having 1 HP left when he had 18. It wrote down a promise to heal as a promise to attack. In an earlier run it
    accepted a team-up against itself.
- **Qwen3 14B.**
  - *Right:* it names the leader.
  - *Wrong:* nearly every player is a "rival" in every plan, which gives Hard nothing to lean on. It fills lists with
    the same unit three times. It refuses, or repeats a deal back as its counter. It offers what it can't give, such as
    control of a unit. It is the slowest, and leaves about 1 GB of VRAM.

**If Gemma is ever too big** (a game open on the PC while it hosts), Qwen3.5 9B is the one to fall back on. Expect plans
that go after the wrong player.

#### Changed

The first runs showed that some failures were the prompts' and the checks' own. All of these were fixed, with specs, and
every model was run again on the new set; the tables above are from the last version only.

- **The prompts read wrong:**
  - cards' text carried raw `<bullet>` markup, and dropped line breaks ran options and keywords together;
  - nothing said who leads. A ranking line now does;
  - the bake-off's positions all came from rounds 2 to 4, and 3 of the 8 chat lines never came up. Positions now spread
    from round 2 to the last round, and every line is used;
  - the chat lines named units by handle ("(U5)"), as no person would;
  - K-2SO quoted the same "97.6%" from its own description every time. The voice now asks for a new figure each time.
    **The user owns the voices: check that line.**
- **The questions were unclear:**
  - asked whom a line was *said to*, two of the three models named its sender nearly every time. The answer now gives
    both `from` and `to`, and they get it right;
  - `protect` was filled with enemy units by all three models. It now offers only the bot's own units, and `focus` only
    the others';
  - a threat, or a line between two other players, had no decision that fit. `talk`, `ignore` and `refuse` all count now.

#### Found, for L4

- **Some deals have no term.** Healing a base, giving a card and giving a Credit token can't be written down, and the
  user's own example deal ("I'll give you this credit if you don't kill my guy") is one of them. Models then misuse
  `attack` or `noAttack` for it. L4 needs a term for giving something, or must have the bot say it can't hold anyone to
  that.
- **Whom a line is said to** could be settled by the code when the line names a player, and asked of the model only when
  it doesn't.
- **A proposal's or a reply's text needs a filter for handles** (U3, P2) before it is sent.

#### Checked

- eslint (whole repo), `validate-cards` and `validate-specs`;
- the non-game suite (1,777 specs, 3 pending) and the bot specs (119), 0 failures. The whole game suite ran with L3's
  changes as well (see that entry).

#### Next

L3: the silent strategist.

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
