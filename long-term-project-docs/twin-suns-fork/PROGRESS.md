# Twin Suns fork — progress log

**Start here every session:**
1. Read the newest entry below.
2. Do its "Next" item.
3. Add a new dated entry before you finish.

Plan: `ROADMAP.md`. Rules and status: `RULES.md`.

## Session start checklist
- Use Node 26 (`.tool-versions`). If the environment setup script didn't install it: download `node-v26.12.1-linux-x64.tar.xz` from nodejs.org into `~/.local` and add it to `PATH`.
- `npm install`
- The card data is in the repo (`card-data/`) since 2026-12-29, and every build generates `test/json/` from it: nothing to download.
- Merge upstream `main` at the start of each phase (`git fetch upstream main && git merge upstream/main`).
- **Screenshots:** when a session changes anything visible, save curated JPEGs to `screenshots/<date>-<phase>-<topic>/` and add a captioned section to `GALLERY.md`, newest first. Scratchpad files are lost when the container is reclaimed.

---

## 2026-12-31 — Session 34: SWUDB's search syntax in the deck builder

The user asked for https://swudb.com/syntax in the deck builder's card search.

### Done (branch `card-search` in both repos)
- **The search box reads SWUDB's syntax** (client, `cardQuery.ts`): aspects, cost, power, HP, keywords, traits, types, sets,
  rarity, formats and the rest, with `or` and parentheses. Plain words still look at the whole card. A question mark beside
  the box has examples to click, and a word that can't be used is left out with a notice.
- **`GET /api/deck-builder/cards` has more on each card:** the rarity of each printing, the formats it is legal in, what a
  Pilot adds as an upgrade, and the other side of a leader that flips. `SetRarities.ts` now also has IBH, TS26 and IC27.
- **Left out,** as the card data has none of it: artists, languages, foils, stamps, Trilogy and owned cards.
- **Deploy the engine and the client together:** the search needs the new fields.

### Checked
- More than a hundred searches against SWUDB's own counts. Where they differ, the card was looked up. The reasons: tokens,
  promos and newer previews, which the deck builder doesn't have; cards that only give a keyword to others, which SWUDB lists
  as having it (Teeka, Miraj Scintel, Diplomatic Envoy); `hp<power`, where SWUDB also compares a Pilot's HP as an upgrade with
  its power as a unit; and slips in SWUDB's data (Summa-verminoth has no Sentinel there).
- The whole engine suite, types and lint; the client's 286 tests, types, lint and production build. In Edge at PC and phone
  size, with the engine's real card list: every example in the help. **Not tried:** `v:` with real arts, as only the droplet
  has them.

### Next
1. A new set needs its rarities in `SetRarities.ts` once they are known. Until then `rarity:` doesn't find its cards.

## 2026-12-31 — Session 33: the card fixes join `main`

The user had `deck-builder-fixes` pushed to `main` in both repos, then played a game with Cad Bane (He Who Needs No
Introduction) and found him "so broken" with units and their controllers. They asked for the card audit's fixes to be deployed.

### Done
- **Cad Bane, reproduced on `main`:** with three players, the opponent chosen to choose a unit was offered the other
  opponent's units too. The audit's shared fix (`CardTargetResolver`, CR 11.4.2) covers him and every card worded like him.
  He has specs of his own now, for both sides, a unit taken from another player, and 2v2 (`OpponentChoosesTheirOwn.spec.ts`).
- **`card-audit` is merged** with everything since Sealed and Draft: 300 cards and the shared code (`CARD-AUDIT.md`).

### Next
1. **The user:** deploy `main`, make a profile, and play a three-player game. A card that still looks wrong: note its name,
   who played it and what was offered.
2. After that deploy: check that `./profiles.sh list` shows the profile (session 32).

## 2026-12-31 — Session 32: decks on any device, a drawer, and a new home page

The user built a full deck and sent two bugs (cards drawn over the menus, and a card popup that was cut off). They asked for
decks on any device with a light lock, a drawer beside the cut cards, dragging to look around the table, the decks in the
lobby's list, and a simpler, wider home page with news.

### Done (branch `deck-builder-fixes` in both repos)
- **Deck builder:** menus and dialogs are above the cards, and the card popup fits and scrolls to all of its arts. Dragging
  the mat (or the wheel button, over cards too) moves the table, and Shift selects. The **drawer** keeps cards beside the
  deck, saved with it, but neither counted nor played.
- **Profiles** (`server/profiles/`, `/api/profiles`): a name and three cards in order, kept as files in `selfhost/profiles/`.
  `PROFILES_DIR` turns them on, on a self-hosted server only. `selfhost/profiles.sh` lists, resets and deletes them, and
  `deploy.sh` backs them up first. See `HOSTING.md`, "Profiles and decks".
- **Decks on any device** (client, `deckSync.ts`): each browser keeps its own copies, so building goes on without the server,
  and uploads changes a moment later. A deck changed on two devices is kept twice, never overwritten. Friends' decks can be
  copied.
- **The lobby's saved decks** list the finished ones, on the home page and in the lobby, and Play chooses one.
- **Home page:** Play, Your decks and What's new side by side, and one column on a phone. Add to the news in the client's
  `_constants/whatsNew.ts`.
- **Deploy the engine and the client together:** the page needs the new routes.

### Checked
- Engine: the whole suite, types, lint and the validations. Client: 271 tests, types, lint and the production build.
- In Edge against the local engine and client: one profile on a "PC" and a "phone" (wrong cards, opening, a change on both
  at once, deleting, closing), a friend copying a deck, that 80-card deck into a Twin Suns lobby, the home page at seven
  sizes, the table and the drawer with mouse and touch, and Sealed with a friend.
- **Not tried:** the Docker side (the profiles folder, its backup and `profiles.sh`), as this PC has no Docker; a real phone.

### Next
1. **The user:** deploy, make a profile, and open it on the foldable.
2. After that deploy: check that `selfhost/profiles/` has the profile in it, and that `./profiles.sh list` shows it.
3. The arts chosen in the deck builder still show only there.

## 2026-12-31 — Session 31: the deck builder

The user asked for a Twin Suns deck builder that works like building from binders: pull every card that looks good, see
them all, then prune. Their choices: piles go anywhere on a free table, pruned cards go to a Cut pile, every card is
available. Desktop first, with touch for the inside screen of a foldable phone.

### Done
- **Client, `/DeckBuilder`** ("Build a deck" on the home page): a table of pulled cards on the left; search (grid or list)
  and a binder by set on the right. Drag and drop, named piles, Tidy, highlights, card arts, Cut tray, undo, several
  decks, import, copy, and Play, which fills in the lobby form. See "Deck builder" in the client's `CLAUDE.md`.
- **Engine, `GET /api/deck-builder/cards`** (public): every card once, with its printings, arts and deckbuilding rules, from
  `DeckBuilderCardList.ts`. The deck size and copy rules come from `DeckValidator`, so the page has no copy of them.
- `selfhost/Caddyfile` compresses that answer (1.26 MB, about 200 KB compressed; tried with Caddy 2.6).
- **Deploy the engine and the client together:** the page needs the new route.

### Checked
- The page driven in Chromium against the real engine and client, with a mouse at 1440 wide and emulated touch at 860x720
  and 390x844, up to a Twin Suns lobby accepting an 80-card deck built on it. **Not tried on a real phone or in Safari.**
- On top of `main` with Sealed and Draft, and its official card data: 12,332 engine specs, 10,007 with undo, the captures, lint
  and the validations, and the client's 257 tests (20 new), lint and production build. No failures.
- Against that build: pulling, dragging and the binder again, then an 80-card deck from the builder into a started game with
  two bots. The touch runs above were on stand-in card data made from SWU-DB.

### Next
1. **The user:** try it on the droplet and on the foldable, and say what feels wrong.
2. Decks are kept in the browser that built them. If moving one between desktop and phone matters: keep them on the
   server. Copy decklist and Import carry only the list, not the piles, highlights or cuts.
3. The arts chosen show only in the builder. Games could use them (lobby form to engine to board).
4. The card audit's fixes (branch `card-audit`), once this deploy is confirmed, as a deploy of their own.

## 2026-12-30 — Session 30: Table size, Swiss and bracket, and special pulls

The user asked for three more things for Sealed and Draft: to choose the number of players and play without bots, Swiss or
bracket pairings, and the card art setting there too, with Showcase and Prestige cards turning up far more often by default.
The user then asked for the name filter to stop refusing ordinary names, and for all of it to go to `sealed-and-draft`.

### Done
- **The host chooses the table:** 2 to 8 players, whether bots take the empty seats, and how the players are matched up.
  Everyone sees the choices while they wait, and the host can change them until the start.
- **Free play, Swiss or bracket,** in Sealed and in Draft:
  - Free play is as before: anyone plays anyone.
  - Swiss is always three rounds of one game, 3 points for a win and 1 for a draw. Level on points, whoever met the
    stronger opponents is ahead. With an odd number, one player a round has no opponent, which counts as a win once the
    round is over.
  - A bracket is one game a match. The bots are the best seeds, so they get the byes and friends meet as late as possible.
- **The Play tab shows the player's match first,** then the rounds with the standings or the bracket. Other games are still
  there, for fun, and don't count.
- **Nobody can hold up a tournament.** After three minutes away, a player's match can be decided without them. Bots' matches
  against each other are decided by a coin, once the people have played.
- **Special pulls:** one leader in four is a Showcase, and one pack in three has a Prestige card where the foil would be.
  They are marked, light up when opened, and look the same in the deck and in the game.
- **The card art setting counts here too.** Its new **Default** shows cards as they were pulled. **Best available** and
  **Random** choose the art of every card, and **Standard** keeps only the pulls special.

- **The name filter no longer refuses ordinary names** (Anna, Hannah, Diana, Anakin; JACK and GRACE in capitals) or words
  (banana, Canada). Karabast's list wrote "an i or an l" as `[i][l]`, which in the `obscenity` library means that both may
  be missing, so every entry with an l also matched without it. Now i and l are read as one letter. It refuses what it did
  before, but for four odd spellings out of 2,548 tried, and 47 more. Worth sending to Karabast too.

### How it is built
- `server/limited/LimitedTournament.ts` knows rounds, pairings and results, and nothing about cards. `LimitedTable` tells it
  which games start and end.
- `Boosters.ts` rolls the pulls. `Deck.copyArts` carries each copy's art into the game, and only the server sets it.
- A server without the art catalogue (`CARD_ART_CATALOGUE`) has no special pulls. That includes this PC, so
  `tools/limited-friends.js` shows stand-ins for the pictures. It also plays `swiss` and `bracket` now.

### Left out for now
Best of three, a choice of how many Swiss rounds, and a match for third place.

### Checked
- 10,208 game specs, 10,007 with undo and 2,120 server specs, with no failures; the captures, types and lint.
- The client's 237 tests, and its production build.
- In the browser, against that build: three friends without bots through the first Swiss round; two friends through a whole
  draft (45 picks each) and the final of a bracket; session 29's two runs again; and the new pages at phone size.
- Not checked: the real alternate arts on these pages, which only the droplet has.

### Next
1. **The user:** deploy `sealed-and-draft`, and try it with a friend. Look at the real Showcase and Prestige arts.
2. The card audit's fixes (branch `card-audit`), as a deploy of their own.

## 2026-12-30 — Session 29: Sealed and Draft with friends, and packs that tear open

The user played Sealed and Draft on the droplet ("it all works pretty well so far") and asked for four things: go back to
the deck after a game, some simple pack opening animations, full multiplayer, and whether the outlined card was the foil
(it was). The work is on the branch `draft-with-friends` in both repos, on top of `sealed-and-draft`. Not pushed yet.

### Done
- **Everything happens at the table.** A game starts straight from the deck, without the lobby page. After it, **Back to my
  deck** goes back to the same cards and deck, to change it and play again. So do leaving and conceding. A rematch with the
  same decks is one button. The page shows the player's wins and losses, in all and against each opponent.
- **Up to eight people at a table, and bots in the other seats.** The host picks **With friends** and sends the invite
  link. In a draft, everyone picks at the same time and the pack waits for the slowest. Sealed can also be joined later, in
  a bot's place; a draft cannot once it has started.
- **Friends play each other by asking.** The other accepts, and the game starts for both.
- **Nobody can hold up the table.** Whoever's browser has been gone for 20 seconds shows as away, and anyone can let a bot
  pick for them until they are back. Whoever leaves for good is replaced by a bot with their cards. If the host is away,
  the first person who is there becomes the host.
- **Packs tear open.** The cards are dealt face down and turned over, the rare last and with a glow. In a draft, a round's
  first pack tears open, and later ones slide in from the side they are passed from. A device set to reduce motion shows
  the cards at once.
- **The foil** has a moving shine and says "Foil", instead of an outline.

### How it is built
- `server/limited/LimitedTable.ts` is one table, and `LimitedEvents.ts` keeps them all, in memory as before: a restart of
  the server ends them. The table's id is also its invite code.
- The page asks for the table again every 1 to 10 seconds, depending on what others could change, and says which version it
  shows, so that most answers are empty.
- A game from a table is an ordinary private lobby marked `isLimitedMatch`: it starts by itself once both have come, and
  tells the table who won.
- `tools/limited-friends.js sealed|draft` plays both with two or three browsers.

### Left out for now
Best of three and games of 3 or 4 with these decks, chat at the table, and a timer on picks.

### Checked
- 10,208 game specs, 10,007 with undo and 2,066 server specs. Three failed in the full run and pass since: two wanted the new
  addresses in the list of routes, and one Diplomat spec, which passes on its own, ran while the PC was also building the client.
- The client's 229 tests, and its production build.
- In the browser, against that build: two people through a whole Sealed, each other's game and one with a bot; three through
  the start of a draft with one going away and one leaving; and the pages at phone size.

### Next
1. **The user:** try it with a friend, then say when to push and deploy.
2. The card audit's fixes (branch `card-audit`), as a deploy of their own.

## 2026-12-29 — Beside session 29: the card audit

The user: "find a way to go through every card, note ones that might be a problem, test how they work and see if they need
fixed." The method, the families of mistakes and the known gaps are in `CARD-AUDIT.md`. Work is on the engine's branch
`card-audit`, which starts from `sealed-and-draft`. Not pushed yet: it is for the deploy after Sealed and Draft.

### Done
- **Every card's text was read beside its code** (2,153 cards), and every card was played by a new tool with random answers
  in three-player and 2v2 games.
- **Fixes in the engine or a shared helper** for: who chooses and among whose cards; the teammate's cards in 2v2; attacks on
  units of two opponents; an attack nested in an attack; cards that left play before their ability resolves; what a defeated
  Clone was; once-per-round limits after a change of control; replaced defeats; exchanging control; Bounties with several
  opponents. Many of them change two-player games too.
- **Some of Karabast's own tests contradicted official rulings** and were changed with the code: Hondo Ohnaka, Luke Skywalker
  (You Still With Me), Sebulba's Podracer, Dengar, Umbaran Mobile Cannon (by analogy) and Fire Across the Galaxy. Expect
  conflicts there when merging from Karabast.
- **Two small commits wait on the local branch `sealed-and-draft`:** seven cards that stopped a game with three or more
  players, and the uniqueness rule in 2v2. They can join that pull request when the user says so.

### Next
1. **The user:** say whether the two commits join the Sealed and Draft pull request, and when `card-audit` may be pushed.
2. After each merge from Karabast, the three steps at the end of `CARD-AUDIT.md`.

## 2026-12-29 — Session 28: Sealed and Draft against bots

The Diplomats are on hold (the user: setting up Tailscale is the obstacle), and the user asked for Sealed and Draft instead.
Work is on the branch `sealed-and-draft` in both repos, pushed on 2026-12-29; the user opens and merges the pull requests.

### Done
- **Merged Karabast's latest into the engine.** FFG moved its card API, so `get-cards`, and with it a fresh deploy, no longer
  worked. Karabast now keeps the card data in the repo; `selfhost/deploy.sh` generates it from there. The client took only
  the two changes the server's new messages need (Plot reveals, the undo menu), not Karabast's sign-in rework.
- **Sealed:** six packs of any of the nine main sets, a deck builder (or a suggested deck), then a game against any of
  seven bots, each with a deck from six packs of its own.
- **Draft:** the user and seven bots. Leaders first, then three packs passed left, right, left. Each bot then plays the
  deck it drafted.
- **How a bot drafts (the user's design):** it takes a leader, then about half its cards in that leader's aspects and the
  rest in one other colour, which its base has. The second colour is random, but likelier to be one it is being passed
  good cards in, so the bots spread out.
- **A friend** can play too: "Play a friend" opens a lobby, and they paste the deck they built from their own packs.
- **Bots may sit in private Limited lobbies** (1v1), not only Twin Suns ones.

### How it is built
- `server/limited/`: `SetRarities.ts` (each card's rarity, read from swu-db.com; the engine's card data has none),
  `Boosters.ts`, `CardRating.ts` (stats for cost, the bots' card profiles, rarity), `LimitedDeckBuilder.ts`, `DraftBot.ts`,
  `LimitedDraft.ts` (any seat may be a person's, for live drafts later) and `LimitedEvents.ts` (one event a player, in
  memory for a day: a restart of the server ends them).
- **The odds in a pack are approximate,** and the page says so: 9 commons with every colour, 3 uncommons, a foil, and a
  rare, or a legendary 1 time in 8. A new set needs its rarities in `SetRarities.ts` and its name in `LimitedCards.ts`.
- Packs exist for one event only: nothing is collected (`BRAINSTORM.md`, C).
- `node scripts/bot-selfplay.js --decks draft --set hmw --strategies hard,rules` plays drafted decks, 1v1.

### Checked
- In self-play with drafted Homeworlds decks, Hard beat Normal in 49 of 80 games (61% ± 11). Normal beat Easy in all 80
  of its Sealed and Draft games. No crashes in 168 games.
- Over eight tables a set, a bot's deck of 30 has 14 to 17 cards in its leader's aspects and 1 or 2 outside its own.
- 10,200 game specs, 9,999 with undo and 2,051 server specs, 0 failures; the client's 218 tests. A Sealed game was started
  against a Hard bot, and a whole draft made, in the browser.

### Next
1. **The user:** play a Sealed and a Draft on the play test, and say how the bots pick and play.
2. Push, merge and deploy, when the user says so.
3. **Live drafts** with friends in some of the seats.

## 2026-12-15 — Session 27: the first play test with notes, a fix from it, and the push

The user played a game on the play test with the Note box, and the work of December 13–15 went to GitHub for the droplet.
Details in `TRACK-B-BOTS.md` and `TRACK-L-LLM-BOTS.md`, top of each.

### Done
- **Krennic's plan, corrected by the user:** his When Deployed hit is huge with another high-power unit, so Claude's plan
  deploys him at 7 or later, once a big unit can defeat a big enemy unit with it. A position spec: Hard does so with a
  spent Devastator against Home One. With only a small unit to hit with it deploys him all the same (a TODO); the user
  doesn't want time spent on the bot playing that deck.
- **The user's notes:** four on what they resourced and why, three on bad bot moves. As it is, the bot would have
  resourced Home One, the card they were saving, every time; reading the profiles agreed with them twice in four.
  Better resourcing is for later (the user).
- **Hard passes rather than use an ability the game says will do nothing** (the user's note: Anakin's and Padmé's
  leader actions, used to no effect). It came from trying the answers Normal declines.
- **Pushed** (the user's go-ahead): the engine's `claude/epic-heisenberg-46k1wm` and the client's
  `diplomats-play-test`, for pull requests into `main`.

### Checked
- Self-play, the build before the fix and with it on the same 240 games: Hard won +0.6 ± 3.0 points a seat, and used no
  leader action with no legal target (118 before).
- Every CI gate on the pushed engine branch: lint, `validate-cards`, `validate-specs`, 11,966 specs and 9,972 with undo
  (0 failures each), the 13 captures unchanged.

### Next
1. **The user:** merge both pull requests (engine, then client) and run `./deploy.sh` on the droplet. No new settings:
   without a language model the droplet offers no Diplomat, and without `BOT_NOTES_DIR` no Note box.
2. **Track L, L5** (taken off hold by the user, 2026-12-15): the Diplomat on the droplet, with the model on the PC
   reached over Tailscale, and Tailscale's own Connect and Disconnect on the PC as the switch (the user: "will work fine").

### Then (the same day)
- **Merged** by the user: engine #14 and client #11.
- **L5 built:** the server offers a Diplomat only while the model answers (checked every 10 seconds); a gate on the PC
  passes on only the Diplomat's two requests; the droplet's engine reads the model's settings from `.env`. Setup steps for
  the user in `HOSTING.md`, "The Diplomats". Details in `TRACK-L-LLM-BOTS.md`, top.
- `C:\karabast\play-test\Model gate.cmd` (not in the repo) starts Ollama and the gate on the PC.

## 2026-12-14 — Session 26: reading the cards, and the Note box (Track B, B6)

The user changed direction: understanding the game comes before the Diplomats' voices. Track L's L5 is on hold (the user wants a
way to control when the droplet can reach the PC first). The plan is `ROADMAP.md`, B6; the log is `TRACK-B-BOTS.md`, top.

### Done
- **Every card read once by the local model** into a short profile: how dangerous its lasting abilities are, how keen to kill it,
  how much it is worth keeping, when to play it, its roles, and why in a line. 2,113 cards, saved in the repo
  (`server/game/bots/cardSense/CardProfileData.ts`), so the droplet's bots use them without the PC. People's corrections go in
  `CardProfileCorrections.ts` (the first: Galen Erso).
- **Hard can read them** (off by default until measured): a unit is worth its stats plus its threat, on both sides; a card in hand
  is worth its keep value; Normal resources the cards less worth keeping first.
- **The Note box** on the play test: "My move" saves why the player is about to move, and the moves they make next; "Bad bot move"
  saves what a bot should have done, with the bots' last six moves. Each note has the board from the player's seat and their
  choices, and is saved in `play-test/notes/<day>/` on the user's PC, with a readable list in `notes.md`.
- **Move now:** while a bot thinks, every player sees "<bot> is thinking… Move now" at the top; a click has it play the best
  move it has found so far.
- **A mulligan that reads the cards** (off until measured): only the cards meant to be played early count as early plays.
- **Hard defeats its own units when that pays** (on by default): it never used an action whose cost is a friendly unit, as
  Director Krennic's, because its Normal refused to pay it while Hard tried the action out. Now Hard tries what Normal
  refused. Reading the cards, it also no longer expects an opponent to attack a unit nobody should defeat (K-2SO), and it
  sends a unit through Saw Gerrera's action when the extra damage defeats a unit worth it.
- **The user's decks as test positions** (`PlayerDeckPositions.spec.ts`): the plays the user describes for each.
- **The group's three decks** in the repo (`PlayerDecks.ts`), with how each is played, and self-play with them
  (`--decks lists`), or with decks built around random leaders (`--decks fitted`).
- **A plan for each of the seven decks, written by Claude** (`cardSense/DeckPlanData.ts`, the user's idea): how the deck
  wins, each leader's use and when to deploy it, the cards to play early, to keep and to resource first, combos, the units
  worth defeating on purpose, and what it fears. A draft for the group to correct; each deck's plan is shown beside the
  local model's in `llm-bakeoff/b6/deck-plans-v2/<deck>.compare.md` (the index: `llm-bakeoff/b6/PLANS-REVIEW.md`). Hard can resource and keep its opening hand by it (off
  until measured).
- **The local model's plans graded against Claude's**, and its instructions made better (a leader deploys for free and
  comes back when defeated; Plot and Smuggle cards go to the resources): from 29% to 42% of the same cards to resource
  first, 11 to 7 contradictions. Not good enough yet for a random decklist to get a plan.
- **Bots never go round in circles:** 44 of 960 self-play games on decks built around random leaders never ended, a bot
  giving the same answers over and over with nothing happening. A bot now doesn't give an answer again where it is if
  nothing has happened since it gave it there (every strategy, `BotPlayer`). The five deals replayed all end.

### Found
- swudb sent one card of the Andor deck as `TS26_18`; a lobby reads it, self-play didn't. Fixed in the list, and the spec checks ids.
- **The Pilots were read without their Pilot text** (32 cards, read as plain units), and the model rated 74 units "avoid
  defeating" for any When Defeated, Executor among them, and backwards for the Bounty units and Wartime Profiteer, whose
  deaths help whoever defeats them. Fixed in the prompt and read again; 27 corrections by hand for what it still got wrong.
- A self-play lineup can't name a variant "hard" (a strategy's own name); caught by a logged game before the long run.

### Checked
- Every CI gate, on 2026-12-15 at 08:20, with the fix for going round in circles: lint, `validate-cards`,
  `validate-specs`, 11,964 specs (0 failures), 9,970 with undo (0 failures), the 13 captures unchanged.
- Self-play, in `TRACK-B-BOTS.md`, "B6": the card weights, the deck plans and the cards read again, more tries, the
  mulligan, the declined answers, and more thinking time. Nothing tried is stronger beyond the noise. Valuing units by
  their threat leans weaker, and the profiles of the first reading were weaker (its many "avoid" ratings, likely).
  Trying the answers Normal declines is no weaker, and stays on. Every other new option is off. 100 tries rather than
  40 won no more over three runs (+0.7 ± 2.5), so the default stays at 40.

### Next
- The user reads the seven plans (`llm-bakeoff/b6/PLANS-REVIEW.md` on the PC) and corrects them, especially the four
  deploy points that differ from the leaders' costs.
- Notes from the play test, with the Note box, to measure how often Hard plays as the user would.
- Krennic on a spent Battle Droid (Hard values the 1/1 above the Credit).

## 2026-12-13 — Session 25: the user's three games, and promises kept (Track L and Track B)

On the user's desktop: one game against each Diplomat, at the 16k context. What was said, what was found and the numbers are in
`TRACK-L-LLM-BOTS.md`, top of the log; Hard's part is in `TRACK-B-BOTS.md`.

### Done
- **A bot's promised gift reaches the player it was promised to.** IG-88 kept agreeing to give the user a Battle Droid with Count
  Dooku's action and never did: the action always went to the weakest opponent, so no move of its kept the deal.
- **A bot that breaks its word says so**, in its own voice and at once.
- **What a bot says is what it writes down:** a gift asked for or promised in a line has to be in the terms, and haggling that names
  both sides is sent as an offer.
- **Players are called by their names.** L3-37 called the user "Director" after their leader, Director Krennic. She is also warmer.
- **Hard, and so every Diplomat, uses its leader's action more** before it claims a counter: Count Dooku's in 38% of the rounds it could, from
  16%. It wins no less for it.

### Found
- **Hard, and so every Diplomat, claimed a counter rather than use its leader's action first:** Dooku's in 18% of the rounds it could,
  against Normal's 98%.

### Checked
- Hard's new weights against the old in 960 games: won 26.3% to 24.0% (+2.3 ± 4.2), eliminated 30% to 33% (−3.8 ± 4.0).
- **A Diplomat plays level with Hard** on this version, which was the last part of L4b's gate: won 28.7% to 32.0% of 412 games (−3.3 ± 6.9).
  K-2SO did worst of the three, but always sat right after Hard, a poor seat. A run of K-2SO alone, in every seating order, will tell.
- The user's chat with IG-88, replayed with the real model: the droid came in 11 of 11 deals, against 3 of 7 before.
- Every spec (11,931), and the game specs again with undo (9,944): 0 failures. `capture-states --check`, `validate-specs`, `validate-cards` and eslint pass.

### Next
1. **Another play test** of the user's, then the one with people (L4's gate).
2. **Track L, L5:** hide the Diplomats while the model doesn't answer, and the droplet reaching the PC.
3. Set aside by the user for now: the leader combo of Aggressive Negotiations. The voices may get lines from the films later.
4. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 24: one Diplomat, one running conversation (Track L, L4b), and Credits last

On the user's desktop, after the first play test. The numbers are in `TRACK-L-LLM-BOTS.md`, top of the log.

### Done
- **K-2SO's offers are put right.** A Diplomat asks only for a gift the other player has a card on the table for, speaks of danger only
  when the engine sees it, and never names a card of its own deck that nobody has seen.
- **One Diplomat at a time** for each server, and the client's menu hides the three while one is seated.
- **The model gets updates instead of the whole table**, adjusts its plan after each action, and plans the next round during the
  regroup phase.
- **Bots keep their Credits** until resources can't pay (`ROADMAP.md`, B4.6).

### Found
- **The model follows the board better from updates** than by rereading it: the whole board right in 52 of 69 quizzes, against 40.
- **The time gained needs a longer context.** At Ollama's 8k a person waits about 4 s for an answer, as before; at 16k about 2 s, for
  160 MB more graphics memory and some 3 to 4 GB more system memory (11 to 14 GB in all).
- **Bots that save their Credits win more:** 30.0% to 20.0% in 120 games with the Credit counter (± 8.3 points).

### Checked
- Every spec (11,880), 0 failures; `capture-states --check`, `validate-specs`, `validate-cards` and eslint. Eight full games with
  Gemma at real speed: no errors, and no request to the model failed.

### Next
1. **Ollama's context to 16k** (the user's setting), then another play test. After that the one with people (L4's gate).
2. **Self-play of a Diplomat against Hard** on this version: the last part of L4b's gate.
3. **Track L, L5:** hide the Diplomats while the model doesn't answer, and the droplet reaching the PC.
4. Set aside by the user for now: the leader combo of Aggressive Negotiations. The voices may get lines from the films later.
5. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 23: LLM bots, table talk (Track L, L4)

On the user's desktop. The design, the gate and what went wrong on the way are in `TRACK-L-LLM-BOTS.md`.

### Done
- **The Diplomats talk and make deals.** They answer people by name, accept or haggle, make offers of their own, speak up when
  someone breaks a deal or wipes their board, and end a line with the deal they wrote down.
- **The engine holds them to it:** K-2SO never breaks a deal, IG-88 only for the win or a big gain, L3-37 only with the leader.
- **The user's examples work:** gifts (a Credit, a Shield, Count Dooku's droid), "if I shield you, will you kill it?", the
  biggest threat on the table, and grudges for a board wipe.
- **The lobby takes a Diplomat** (`addBot diplomat k2so`) on a server with a model. The client's menu has the three
  on its local branch `diplomats-play-test`.

### Found
- **K-2SO broke deals at first**, when the processor was too busy for Hard to look at enough moves. A stress test of truces
  struck at random moments found that and four smaller holes; all are closed.
- **Grudges don't measurably weaken the bots:** over 480 games L3-37's won 1.8 points more than Hard (±7.1), K-2SO's 3.4
  fewer (±6.3).
- **The first games in the real client** found four faults in how deals were written down, such as a truce one round too
  short. All are fixed.

### Checked
- The game suite (10,063 specs) and the non-game suite (1,787), 0 failures; `capture-states --check`, `validate-specs`,
  `validate-cards` and eslint. Full games with Gemma at real speed: no errors, and no request to the model failed.

### Next
1. **The user's first play test** (against bots, 2026-12-13): fix K-2SO's offers, which asked for what the user couldn't give and
   made up a danger (`TRACK-L-LLM-BOTS.md`, top of the log). For later: bots should spend Credits last (`ROADMAP.md`, B4.6).
   Then the play test with people (L4's gate), on the desktop or the droplet.
2. **Track L, L4b** (the user's direction, 2026-12-13): one Diplomat with the model to itself, sent updates instead of the whole
   table, and planning as the round goes on. First a check that the model keeps track of the table from updates alone.
3. **Track L, L5:** the Diplomats in the client's menu only while the model answers, and the droplet reaching the PC.
4. Set aside by the user for now: the leader combo of Aggressive Negotiations. The voices may get lines from the films later.
5. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 22: LLM bots, the silent strategist (Track L, L3)

Overnight on the user's desktop, after session 21. The design, the numbers and the controls are in `TRACK-L-LLM-BOTS.md`.

### Done
- **The Diplomat plays.** It is Hard, with a plan from Gemma 4 12B that shifts which player it presses, which units it
  protects or goes after, and which cards it plays or holds. Planning runs in the background after each action, and the
  bot plays as Hard whenever there is no recent plan.
- **Watch Bots can seat it** (`POST /api/start-bot-game` with `diplomat`), and the server sends each one's plan. The client
  doesn't show that yet, and the lobby doesn't offer the level until L5.
- **Self-play can seat it too** (`bot-selfplay.js --strategies diplomat,hard,rules,rules`).

### Found
- **It is as strong as Hard, not stronger:** 31.4% of 600 games to Hard's 31.0% (±6 points), and it is knocked out a little
  more often. Random plans did as well, so the model's plans don't help yet.
- **No move waits on the model.** In a game at real speed with three Diplomats, plans took 12 s and the longest move 2.9 s.
- **"Hold" misled the model** into holding nearly its whole hand. The prompt now explains it and allows two cards.

### Checked
- The game suite (9,933 specs) and the non-game suite (1,783), 0 failures; `capture-states --check`, `validate-specs` and eslint.

### Next
1. **Track L, L4**, table talk. The user has given notes on Aggressive Negotiations and examples of the deals and grudges
   a Diplomat should grasp; both are in the track doc, and the voices are fine for now.
   - First, perhaps: let the bots use the leader combo from those notes. The guide alone can't make them (track doc, newest log).
2. Optional: better plans, so that the Diplomat beats Hard (two ideas in the track doc's L3 log).
3. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 21: LLM bots, the model bake-off (Track L, L2)

On the user's desktop, in Claude Code. The full results and what each model got wrong are in `TRACK-L-LLM-BOTS.md`.

### Done
- **The model is picked: Gemma 4 12B in Ollama, with thinking off.** It takes about 4.4 s to make a plan and 3.1 s to
  answer a chat line, and uses 9 GB of the RTX 4070's 12 GB. Qwen3.5 9B was as fast and smaller, but often took the
  weakest player for the leader. Qwen3 14B was slower and called nearly everyone a rival.
- **Prompt and check fixes** that the first runs showed were needed: who leads is now stated, markup is gone from the
  card text, the answer says who a chat line is from as well as to, and a bot can only choose its own units to protect.

### Found
- **Thinking has to be off.** With it on, Gemma used up its 3,800 tokens thinking and gave no answer 26 times out of 30,
  and Qwen3.5 all 30 times. Qwen3 14B answered, and better than without, but took a minute a plan and 21 s a reply.
- **Deals to give something** (a Credit token, a heal, a card) have no term the engine can check. L4 has to settle that;
  the user's own example deal is one.
- **Ollama's window is set in its app** (Settings, Context length), not only by `OLLAMA_CONTEXT_LENGTH`. Both are now
  8192 on this PC.

### Checked
- eslint (whole repo), `validate-cards` and `validate-specs`.
- The non-game suite (1,777 specs) and the bot specs (119), 0 failures.

### Next
1. **Track L, L3**, the silent strategist.
2. The user reads the dossiers (`Dossiers.ts`) and the personas' voices (`Personas.ts`) before L4. One line of K-2SO's
   voice changed here: it quoted the same odds every time.
3. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 20: LLM bots, L1 foundations (Track L)

The user decided on a fourth bot level, the "Diplomats". These bots talk and make deals in the table chat, read the
card text, and run on a model on the user's RTX 4070. The plan, the decisions and this session's log are in
`TRACK-L-LLM-BOTS.md`, and the ROADMAP has a Track L.

### Done
- **The model client:** OpenAI-compatible, giving JSON held to a schema, with a priority queue, timeouts, cancellation
  and a health check. Its non-game spec has 18 specs.
- **The table as text** for a bot's seat, built from `BotBoardView` only. A spec checks that no hidden card shows.
  - `Card.printedText` gives a card's text.
  - The game log now reads icon tokens as words.
- **Data:** the three personas (K-2SO, IG-88, L3-37) and the four precon dossiers, all for the user to review.
- **The bake-off:** `scripts/llm-bot-prompts.js` writes real prompts from self-play and scores a model's answers to
  them.

### Checked
- eslint (whole repo), `validate-cards` and `validate-specs`.
- The non-game suite (1,775 specs) and the whole game suite (11,680), 0 failures.

### Next
1. **Track L, L2**, on the user's desktop: run the model bake-off (`TRACK-L-LLM-BOTS.md`, "L2: the model bake-off").
2. The group plays with the slow mode on (session 18's Next) and tries session 19's fixes.

---

## 2026-12-13 — Session 19: two bugs, another player's Credit tokens and choosing 2 players

The group reported two bugs. Pictures: `GALLERY.md`, 2026-12-13.

### Done
- **"Defeat a Credit token" could only take the player's own tokens** (Arvel Skeen). The engine already offered every
  player's; the Twin Suns seat showed another player's credits only as a count, with nothing to click. The count is now
  a Credits button that opens that player's tokens (`SeatInfo`, `usePilePopup(..., 'credits')`), lit while one of them
  can be chosen. A four-player spec for Arvel Skeen, the `twin-suns-defeat-credit` control capture, and a client test.
- **Choosing 2 players** (Count Dooku, Offering Aid's leader ability, and Chio Fain) offered one button per pair ("You and
  IG-88 (bot)", ... six with four players). The user asked for each player by name, clicked to select, then a confirm.
  `IPlayerTargetResolver` has a new `numPlayers` (MultiplePlayers mode): every player still in the game, teammates
  included, listed as "You" and then by name; Done enabled once exactly that many are selected; Pass (for an optional
  ability) and Cancel in the same prompt; with no more players than that (1v1), all of them without a prompt, as
  before. `choicesForEachPairOfPlayers` is gone.
- **The multi-select menu** (`HandlerMenuMultipleSelectionPrompt`) has a minimum, disables Done while the selection is
  out of bounds, and takes extra buttons that end it (Pass, Cancel). Fixed on the way: deselecting a choice also dropped
  every choice selected after it (Yoda, Old Master's prompt had this too).
- **Bots** select players in such a menu one click at a time and then click Done (`togglePlayers` in
  `RulesOfThumbStrategy`; Hard asks the same rules for follow-up prompts), rather than clicking the first button until
  they fall back to random answers.
- **Client:** a selected choice in a menu shows a check and `aria-pressed`. /BoardPreview can open the connected
  player's menu prompt (`openPrompt`), for screenshots. The `twin-suns-choose-players` control capture and a client
  test that walks it.

### Found
- "Choose any number of players" (Yoda, Old Master: `MultiplePlayers` without `numPlayers`) still lists only the player
  and their opponents, so in 2v2 a teammate cannot be chosen (rulings R30 says they can). Left as it is; giving it
  `numPlayers`'s list would change its labels ("Opponent: ...") as well.

### Checked
- Engine: the whole suite (11,351 specs) and the undo suite (9,654), 0 failures; eslint; validate-cards; validate-specs;
  `capture-states --check`.
- Client: lint, build, and 174 tests against this branch's states.

### Next
1. The group plays with the slow mode on (session 18's Next) and tries the two fixes.

---

## 2026-12-12 — Session 18: slow mode (beta) for following the bots (Phase 6)

The group found the Hard bots too quick to follow: an IG-88 bot used its Leia leader to attack with two Rebel units,
each attack triggering an ability, all in about a second, and everyone read back through the log. We mocked up ten
ideas as an interactive page; the user chose three for a beta, each on its own switch until it is tuned, then to become
one Slow mode switch. Plan and the choices: `ROADMAP.md`, Phase 6. Pictures: `GALLERY.md`, 2026-12-12.

### Decided (user)
- Keep **Bot's clicks**, **Numbers & marks** and **In order**. Only the lobby's host controls the slow mode, and only in
  Twin Suns for now. Defaults: 1 s a click, 0.75 s more after damage.
- Leave out the spotlight (hovering a card already shows it), a banner describing the action, a recap, and holding the
  bots until a player clicks on. (The pill in the middle of the table is the player's own prompt, not an action banner.)
- Arrows only as each player's own choice, under a new Accessibility area in the settings.

### Done
- **Engine:** the animation log records each attack (attacker and targets) and each damage's type (combat, overwhelm,
  ability, …). Captures regenerated.
- **Server:** the `slowMode` lobby setting (`server/gamenode/SlowMode.ts`), offered in a private Twin Suns lobby, changed
  by the owner only, between games or during one; turning it on or off is told in the chat (the game log during a game).
  While on, the bots wait `waitMs` before each move, and `pauseAfterDamageMs` more (plus a step for each further step of
  damage, with in order on) after a move that dealt damage. `BotMoveWatch` records which cards each bot clicked and as
  what, for cards everyone can see, and a Twin Suns game's states carry it all as `clarity`
  (`{ actionNumber, slowMode, botPicks }`).
- **Client:** the Twin Suns board's clarity layer (`Gameboard/TwinSunsBoard/clarity/`): it reads every game state the
  socket receives, in order (`_utils/gameStateFeed.ts`), and draws the picks, the marks, the floating numbers, the damage
  shown a step at a time, and the arrows. The host's controls are in the lobby and in the in-game settings; the arrows
  in the new Accessibility tab (kept on the device). `NEXT_PUBLIC_TWIN_SUNS_CLARITY=off` turns all of it off on a server.

### Found
- The engine's `attackTargetingHighlightAttacker` never reaches a prompt (`CardTargetResolver` does not pass it on), so
  the attacker is not highlighted while its target is chosen. `BotMoveWatch` reads the resolving attack instead. Left as
  it is: a fix belongs upstream.
- In Twin Suns a player cannot pass while a counter is unclaimed (the Pass button is disabled; they claim instead). Not a
  bug, but a browser script has to claim first.
- A live run caught two things the specs had not: past picks hidden early by the previous picks' timer, and "Defeated"
  fading out with its unit. Both fixed, with tests.

### Checked
- Engine and server: the bot, animation and slow mode specs; the non-game suite (1,498, 0 failures); eslint;
  validate-cards; validate-specs; `capture-states --check`.
- Client: lint, build, and 170 tests against this branch's states (`npm run states -- --local ../forceteki`), including
  the slow mode drawn on the Twin Suns attack capture.
- Live, with three Hard bots (`tools/twin-suns-slow-mode.js`).

### Next
1. The group plays with the slow mode on and says which parts to keep and how long the waits should be.
2. Then fold the kept parts into one Slow mode switch, and consider offering it beyond Twin Suns.

---

## 2026-12-09 — Session 17: the tuned weights are the defaults, and Karabast's latest (Track B, B4.5)

The user ran b12 overnight (1,800 games, Hard looking ahead) and sent its results; the pull requests from Session 16
(forceteki #11, forceteki-client #8) were merged, so both branches restarted from `main`. Details in
`TRACK-B-BOTS.md`, 2026-12-09, "b12".

### Done
- **The tuned weights are the defaults** (`rivalBaseDamage` 1.5, `readyAttack` 0.75): with looking ahead they won
  5.4 points more (±3.1) than Hard as it was, +1.2 standing (±0.6), for the same thinking time. `readyAttack` 0.75
  alone gained no more than chance (+1.1, ±3.1), so the gain is `rivalBaseDamage`'s.
- **Two test positions are two-player now:** with a third player, Hard at 1.5 hits a rival's healthy base rather than
  take a free trade, the choice that won more in self-play. In a game of two it still takes the trade.
- The board score spec checks a rival's base by the weight, not by its old value.
- **Karabast's `main` merged into both repos** (the first time since 2026-12-03), at the user's request after they saw
  token units stacked on karabast.net:
  - client, 8 commits: identical token units stack on the board under a ×N count (#863); spectators are told they
    can't chat or see the players' chat; admins grant roles and feature flags from the mod page; a terms update.
    Conflicts in `UnitsBoard` (kept our `unitsInArena`), `ChatCard`, `constants.ts` and the test setup.
  - engine, 16 commits: the SKY set's data and first cards, the players' chat redacted in everything a spectator is
    sent, new spectation rules, the LKI codemod and its lint rule, the card image tool. Conflicts in `Game` (the game
    log moves to upstream's `MessageLogPositions`; our seat order, teams and team chat stay), `Lobby` (bot driver and
    watcher beside the resend limiter), `TestDecklistBuilder` and `.gitignore`. It needs `npm run get-cards`.
- **Token stacks at the Twin Suns table too:** the grouping moved into the client's `unitStacking.ts`, shared by the
  two-player board and `SeatArena`, where a stack takes the room of one unit. The four-player render board gives
  player4 three Clone Troopers, one damaged, so the client tests a stack of two beside the one that differs.
  Screenshots in `GALLERY.md`, 2026-12-09.
- **Two flaky bot lobby specs fixed** (`Bots.spec`, from B4), which failed about one run in ten because lobby games are
  dealt at random: a bot that played Galactic Escalation had three resources after setup, not two (now read from the
  game log), and the Hard specs could leave no bot to think after the person's claim (Plan still asks for a card, and
  when both bots had claimed, the claim ended the round). The helper answers Plan and starts another game when both
  bots are out of the round.

### Checked
- Every bot spec (110) and the test positions pass with the new weights.
- After the merge from Karabast, everything CI runs: eslint, validate-cards, validate-specs, `capture-states --check`,
  test-parallel (11,624 specs) and test-parallel-undo (9,683), all with 0 failures; the bot lobby spec 40 times in
  random order with 0 failures. The client's lint, build and 148 tests, against this branch's states.

### Next
- **The pull requests** (bot weights, the merge from Karabast, stacks at the table) are merged, then deployed
  (`selfhost/deploy.sh` downloads the card data each time, so the new set needs nothing more).
- **Playtest Hard** with the group; the odd moves they find become test positions.
- **What the score counts:** units valued by their text, not only their stats.

---

## 2026-12-09 — Session 16: Hard looks ahead by default (Track B, B4.5)

The user ran b11 overnight (1,800 games, seated fairly) and sent its results. Details in `TRACK-B-BOTS.md`,
2026-12-09.

### Done
- **Looking ahead is on by default** (`DEFAULT_HARD_LOOK_AHEAD` 3): against Hard not looking ahead it won 10.9 points
  more (±3.0), +2.1 standing (±0.6), and was eliminated in 24% of its games rather than 34%, for a quarter more
  thinking time.
- **The tuned weights wait:** +3.8 (±3.0) without looking ahead, but `rivalBaseDamage` 1.5 fails two test positions
  (a healthy base over a free trade). b12 tests them with looking ahead, and `readyAttack` 0.75 alone
  (`tools/bot-benchmarks/b12-variants.json`).

- **Pull requests to merge it all into `main`:** forceteki #11 and forceteki-client #8 (B3.5, B4 and B4.5), for the
  group's server and a playtest of Hard.

### Checked
- Every bot spec (110) and the test positions pass with looking ahead on; the lobby specs (213) and the whole non-game
  suite (1,483) pass; eslint on the bots and scripts.
- Before the pull requests, everything CI runs: eslint, validate-cards, validate-specs, `capture-states --check`,
  test-parallel (11,319 specs) and test-parallel-undo (9,637), all with 0 failures; the client's lint, build and 142
  tests, against the branch's states.

### Next
- **b12** on the user's desktop overnight (command in `TRACK-B-BOTS.md`), then adopt the weights that win clearly
  and pass the test positions.
- **What the score counts:** units valued by their text, not only their stats.
- **Playtest Hard** with the group (now looking ahead) once the pull requests are merged and deployed; the odd moves
  they find become test positions.

---

## 2026-12-08 — Side session: brainstorm, beyond the private site (no code)

The user asked for a planning session only, with no code changes: brainstorm, plan and reality-check the next ideas.
- **The ideas:** bots in the 1v1 formats; a deck simulator ("Deck Lab"); sealed and draft with packs to open; going
  public under our own name; paying its way legally.
- **Where they live:** the new `BRAINSTORM.md`, with a reality check and a rough size for each, a suggested order and
  the open questions. `ROADMAP.md` has a short pointer to it, "Beyond the private site".

### Found while checking the ideas against the code
- **1v1 bots.** Bots are kept to Twin Suns by one check, `Lobby.botsAllowed` → `formatUsesElimination`. `BotBoardView`
  already works from a list of opponents. `SelfPlay` takes a format and a player count, but `scripts/bot-selfplay.js`
  doesn't pass a format.
- **Deck Lab.** `SelfPlay` already plays seeded games, rotates seats and reports win rates with an interval. A 1v1 game
  hasn't been timed yet; the first spike should time one.
- **Limited.** `SwuGameFormat.Limited` and its deck validation are upstream. Our card data has no rarity
  (`fetchdata.js` keeps none), so packs need a script of our own that reads it from the card API.
- **Legal posture.** Karabast's Terms call it "a free, non-commercial, open-source fan project designed for online
  playtesting". FFG's community IP guidelines PDF couldn't be read: its host (`images-cdn.fantasyflightgames.com`) is
  blocked here, so the user should read it.

### Next
- The user answers the open questions in `BRAINSTORM.md`. Ideas they decide on move into `ROADMAP.md` as phases.
- The suggested first build is idea A (bots in 1v1), then Deck Lab D1 as a command-line tool.

---

## 2026-12-08 — Session 15: the overnight tuning, and who sits after whom (Track B, B4.5)

The user ran the weight tuner overnight on their desktop and sent its results. Details in `TRACK-B-BOTS.md`,
2026-12-08.

### Done
- **Read the night's run** (38 rounds, 7,600 games): it changed `rivalBaseDamage` to 1.5 and `readyAttack` to 0.75,
  but the weights as they were won 27 of 38 rounds, suspiciously often.
- **Found why: who sits after whom.** Self-play rotated a lineup through the seats but never changed its order round
  the table, and the seat right after a Hard bot is a poor one. Three identical Hard bots, 200 games: 34.0% from the
  seat after the Normal, 22.5% and 20.9% from the others. Every Hard-against-Hard comparison was tilted: the tuner's
  towards the weights as they were, the look-ahead benchmarks towards plain Hard. Hard against Normals only (B4, the
  standing score) wasn't.
- **Fixed self-play:** each deal seats the strategies in the next of every order round the table (`--fixed-order`
  keeps the old way). The tuner needs a gain to be twice its standard error as well as the margin, and its rounds
  default to 12 deals. A game with a Hard bot gets 30 minutes before it's taken for stuck, not 2.
- **The weights stay as they are.** With the seats allowed for, no weight raised or lowered by a fifth to a half made
  a difference the night's rounds could see: a plateau. More tuning isn't where Hard gets stronger.
- **Look-ahead is open again:** allowing for the seats, its benchmarks look better (roughly −4 to +19 rather than
  −7 to +8). Still off by default until a fair benchmark.

### Next
- **b11, a fairly seated benchmark:** Hard as it is, with the tuned weights, and looking 3 ahead, with a Normal
  (`tools/bot-benchmarks/b11-variants.json`). The 192 games here (seed `b11-cloud`): the tuned weights −2.2 (±9.3)
  against Hard as it is, looking ahead +8.2 (±8.6), eliminated less, for a quarter more thinking time. 1,800 on the
  user's desktop overnight (seed `b11-ffa4`, command in `TRACK-B-BOTS.md`) decide. Adopt what wins clearly; nothing
  else.
- **What the score counts:** units are valued by stats and a few keywords, never by their text. Hand-written values
  for the abilities that matter most is the likeliest next gain for Hard.
- **Playtest Hard** with the group, test positions from the group, and PRs (on the user's go-ahead), as before.

---

## 2026-12-07 — Session 14: watching bots, and a stronger Hard (Track B, B4.5)

After B4 the user asked how free-for-all wins are counted, asked for a way to watch games of bots, and chose four
ways to make Hard stronger without an LLM. Details and measurements in `TRACK-B-BOTS.md`, 2026-12-07 "B4 continued";
the plan item is `ROADMAP.md` B4.5.

### Done
- **Free-for-all wins are counted right** (12.7.1: the most base HP left wins, ties share), checked on 40 games.
- **Watching a game of bots** (development only): the client's Test tab, **Watch Bots**. Every hand and resource is
  shown to the watcher; the panel pauses, steps, and sets the bots' wait, Hard's thinking time, tries and look-ahead
  (`POST /api/start-bot-game`, `setBotWatch`, `stepBots`; `BotWatch.ts`, `BotWatchPanel`). A spectator's game log now
  names every seat, not just two.
- **The standing score:** in free for all Hard weighs each rival's base by how they stand. 38.6% of wins against
  three Normals over 200 games, up from 33.6%.
- **Looking further ahead** (`lookAhead`, off by default): Hard plays its best actions on through everyone else's
  next action. Over three benchmarks (720 games) it won about as often as without it (+7.5, +5.9, −6.8), so it stays
  an option and a slider when watching. I made it the default for a while on a misread benchmark and took it back.
  Simulations now deal the other players' hands again from what the bot can't see. Two blind spots it showed are
  fixed: lines played to different lengths, and an opponent's leader yet to deploy counting for nothing
  (`leaderInReserve`, opponents' only: counting the bot's own made Hard put off deploying and win less).
- **Weight tuning by self-play:** `npm run bot-tune`, demonstrated on one round; a real run is a night's work.
- **Learned unit values:** `scripts/bot-learn-unit-values.js` and self-play's `--round-ends`. Too noisy from 1,500
  games to use, and the script now says so and won't write them.
- **Fixes:** Fortune and Glory's bounty crashed when its collector had no unit to capture with.

### Checked
- eslint, validate-cards, validate-specs and `capture-states --check` pass.
- test-parallel: 11,319 specs, 0 failures once a watch spec that assumed how far random bots get was fixed.
  jasmine-undo-parallel: 9,637 specs, 0 failures. Non-game: 1,483 specs, 0 failures.
- The client: lint and 142 tests pass; the panel checked in a browser (`GALLERY.md`).

### Next
- **Playtest Hard** with the group (still to do from B4): one Hard bot on a team, then two, and in free for all.
- **The tuning run** the user started on their desktop overnight (2026-12-07): benchmark the weights it finds
  against the defaults before changing any (`TRACK-B-BOTS.md`, "Tuning the weights by self-play").
- **Test positions from the group** for `HardPositions.spec.ts`, as before.
- **PRs** for this branch (both repos) wait for the user's go-ahead.

---

## 2026-12-07 — Session 13: Hard bots (Track B, B4)

The B4 handoff (`B4-HARD-BOTS-HANDOFF.md`), all five steps. Hard is a new bot level beside Easy and Normal: at each
of its actions it plays its actions out in a simulation of the game, scores the boards they lead to and takes the best.
Details and measurements in `TRACK-B-BOTS.md`, 2026-12-07 "B4: Hard bots".

### Done
- **Measured first:** 11 test positions with a known right answer (Normal gets 7, Hard all 11); time per decision in the
  self-play summary; the seat-1 advantage seen in B2 doesn't show with the bots' decks (200 free-for-all and 120 2v2
  games, all Normal). That run found a Normal crash (an attacker that left play before its target was chosen), fixed.
- **The sandbox:** `game.simulate` plays a "what if" on the live game and puts it back exactly, quietly, whatever the
  lobby's undo mode, and leaves the undo history alone. Bug reports from games of three and four players now carry the
  board.
- **The board score** (`BoardScorer`): the base race, units, what the bot's side can still do this phase, hand sizes,
  the initiative and the threats against it, in Normal's points.
- **The Hard bot** (`HardStrategy`), within 40 tries or 3 s an action. In a lobby it thinks in slices, so other lobbies
  and players' messages go on meanwhile.
- **The client** offers Hard in the add-bot control.
- **Result:** in 2v2 self-play with the precons, Hard and Normal beat two Normals in 95 of 120 games (79%, ±7; a fair
  share is 50%), from every seat and with every precon. It takes 0.8 s per action on average. Two variants of the score
  made no difference these runs can see. In free for all it is no clear gain yet (40 four-player games: 20% against a
  fair 25%; 30 three-player games: 43% against 33%).
- **Fixes found on the way:** Normal crashed on an attacker that left play before its target was chosen; a rescued
  unit's pre-enter-play ability had no player (Fives, I Have Proof); a lobby could hang on shutdown while a bot thought
  (caught by a spec before it shipped).
- `BotDecks.spec.ts` (B3.5) failed validate-specs, a game-group spec with no game harness: it is now exempt, like the
  self-play spec.

### Checked
- eslint, validate-cards, validate-specs and `capture-states --check` pass (no capture changed).
- test-parallel: 11,298 specs, 0 failures. jasmine-undo-parallel: 9,630 specs, 0 failures. test-nongame: 1,469 specs,
  0 failures (its first run caught a Hard lobby spec that depended on who went first: fixed).
- Self-play: 360 2v2 games and 70 free-for-all games with Hard, all ended; the one error (the rescue) is fixed.
- The client: lint, build and 136 tests pass.

### Next
- **Playtest Hard** with the group, when they can: one Hard bot on a team, then two.
- **Free for all:** weigh an opponent's base damage by how they stand (only standing against the best rival wins), and
  measure with a few hundred games (`TRACK-B-BOTS.md`, "Step 5: results").
- **Test positions from the group:** situations they remember a bot (or a person) getting wrong make good positions for
  `HardPositions.spec.ts`.
- **PRs** for this branch (both repos) wait for the user's go-ahead, as do the B3.5 ones.

---

## 2026-12-07 — Session 12: better bots (Track B, B3.5)

The group played 2v2 with one Normal bot: combos resolved fine, but the bot hardly ever played a card and resourced units
it could have played. The user asked for bots to play the four 2026 Twin Suns precons (decklists to come from the user),
a way for the host to give a bot a deck by link, and resourcing by their rundown. Details and measurements in
`TRACK-B-BOTS.md`, 2026-12-07; the plan for Hard bots is `ROADMAP.md` B4.

### Done
- **Decks that fit:** a lobby bot now gets a deck built around its leaders and base, with no aspect penalty, only
  implemented cards and a cost curve, or one of the four 2026 Twin Suns precons when one is legal, a different one per
  bot (`chooseBotDecklist`, `TwinSunsPrecons.ts`, from the swudb.com links the user sent).
- **A deck for a bot:** the lobby's owner pastes a deck link (or JSON) on a bot's seat, between games
  (`POST /api/lobby/:lobbyId/change-bot-deck`). The server takes only a deck legal as it stands.
- **Resourcing** by the user's rundown, by stage of the game (`resourcePreference`).
- The aspect-penalty matching moved from `Player` into `Helpers.getPenaltyAspects`, which the deck builder shares.
- Result: a Normal bot plays 1.33 cards a round rather than 1.18, and a card in 86% of its first rounds rather than 78%.
  With the precons: 1.45 cards a round, and a card in 89% of first rounds.

### Checked
- eslint, validate-cards, validate-specs and `capture-states --check` pass (no capture changed).
- test-parallel: 11,245 specs, 0 failures. jasmine-undo-parallel: 9,583 specs, 0 failures. test-nongame: 1,464 specs,
  0 failures.
- Self-play: 16 2v2 games with `--decks bot` before the precons and 16 with them, all ended, no errors.
- The client: lint, build and 135 tests pass, 5 of them new (the bot's deck box and the request it sends).

### Next
- **Playtest:** the group with a bot on its new deck, and one given a deck by link.
- Then **B4, Hard bots**: start from `B4-HARD-BOTS-HANDOFF.md`, step 1 (measure first). The user can't playtest for a
  while, and is holding the PRs for this branch.

## 2026-12-06 — Session 11: 2v2 Twin Suns, the card sweep, a defeated base plays on, and bots on teams

The user asked for the card sweep (Crucible named as important), bots on teams (the user's group of three needs at least one bot to play 2v2), and a change to how a 2v2 game ends: a player whose base is defeated keeps playing, and both players are out only when both of their team's bases are defeated. The user decided:
- the game ends at once when a team has lost both bases (no end-of-phase countdown);
- a defeated base stays defeated at 0 HP;
- the enemy who defeats a base heals 5.

### A defeated base plays on (RULES.md T9, T10)
- `Player.baseDefeated`: in a team game a base at 0 HP no longer eliminates its player. The base stays at 0 HP and can't be attacked, damaged or healed (`CardTargetSystem` refuses it). Its player keeps their cards, takes turns and claims counters. The chat says "{player}'s base has been defeated, and they play on".
- `Game.checkTeamBaseDefeats`: the enemy who dealt the last damage heals 5 from their own base, if it still stands.
- `Game.endGameIfATeamIsOut`: a team is out when both its players' bases are defeated or both have conceded, and the other team wins at once. A player who concedes is eliminated as before; if their teammate's base is defeated too, the team is out.
- `baseDefeated` is in each player's state. The client shows a "Base defeated" badge on the seat and greys the base out (`SeatInfo`, `TwinSunsSeat`). The capture `twinSunsTeams` now has player1 defeat player2's base.

### The card sweep (ROADMAP 8a step 4)
- A script read every card's text and code and listed each card whose text says "friendly", "enemy" or "opponent" but whose code checked the player alone. That was about 230 cards. Cards that choose "a friendly unit" through a target resolver were already team-wide since step 2.
- New helpers:
  - On `Player`: `getFriendlyArenaUnits`, `hasSomeFriendlyArenaUnit`, `getFriendlyArenaCards`, `getFriendlyInPlayCards` and `getFriendlyLeaderCards` (the team), and `playersInTurnOrder` ("each player", the teammate included).
  - On the phase watchers: `someDefeatedFriendlyUnit`, `getDefeatedFriendlyUnits`, `someDefeatedWhileAttackingFriendlyUnit`, `someFriendlyUpgradeDefeatedThisPhase`, `someFriendlyUnitLeftPlay` and `someFriendlyLeaderUnitLeftPlay`.
- What changed:
  - "Each friendly unit" and "for each friendly X" include the teammate's units: Crucible, Rallying Cry, Encouraging Leadership, Kanan Jarrus, the TS26 bases and Take events, and others.
  - Constant "friendly units get …" abilities with their own controller check now include the teammate's units: Home One, Maul, Nala Se, Fortify bases, Fulcrum, and others.
  - "When a friendly unit …" triggers and "attach to a friendly unit" include the teammate's units.
  - "If a friendly unit was defeated / left play / entered play this phase" counts the teammate's units.
  - "Enemy" and "opponent" checks (`controller !== player`) never match the teammate. Examples: Gideon Hask, Iden Versio, Relentless, and "can't be defeated by enemy card abilities" (Lurking TIE Phantom, Chewbacca, Shadowed Intentions).
  - "Each player" lists include the teammate: Galactic Escalation, Jar Jar Binks, AT-DP Occupier, Yord Fandar, Vermillion.
  - Survivors' Gauntlet can move a teammate's upgrade.
- "You control" stays the player's own. Unity of Purpose counts friendly units but buffs only yours, and Tatooine Repulsor Train's "can't be attacked while you control" stays yours. What else stays your own on purpose is listed under the RULES.md table (player choices, Impropriety Among Thieves, Bothan-5, and others).

### Bots on teams (Track B)
- `BotBoardView`: `isTeamGame`, `isFriendly(card)`, `hasStandingBase`, and a defeated base counting 0 HP. No end-of-phase countdown in 2v2. The bot never plans an attack on a defeated base, and "lowest base" means the bot's team's lowest standing base.
- `BotEvaluation`: in 2v2 a bot goes after the enemy base closest to falling, with no race for HP to weigh. Defeating the last enemy base standing is the win; the first is worth 30 points and a heal. It never scores an attack on its own side.
- `RulesOfThumbStrategy`:
  - its teammate's cards count as its own side for helpful and harmful effects, damage splits and player choices, but it attacks only with its own units;
  - Blast counts only standing enemy bases, and Restore is worthless once its base is defeated;
  - upgrades count the teammate's units as somewhere to go.
- Self-play plays 2v2 (`npm run bot-selfplay -- --teams`). Rules bots alone: 24 games, all ended, no errors. A rules
  bot with a random teammate, against two random bots: its team won all 48 games. Random bots: 100 games. Two of them
  found Greater Sarlacc offering the teammate's resources to defeat for its cost ("resources you control"), which the
  engine then refused with an assertion. Fixed (`DefeatResourcesCostAdjuster`: only the player's own, RULES.md T5),
  with a test. Details in `TRACK-B-BOTS.md`.

### Checked
- eslint, validate-cards, validate-specs and `capture-states --check` pass; the captures `twinSunsTeams.player1/player3/spectator` changed (player2's base defeated, player1 healed), regenerated with `--update`.
- test-parallel: 11,214 specs, 0 failures. test-parallel-undo: 9,569 specs, 0 failures. test-nongame: 1,447 specs, 0 failures.
- New specs: `FriendlyCards.spec` (8: Crucible played and defeated, Encouraging Leadership, Unity of Purpose, Gideon Hask, Last Words, Nimble Prowess, Greater Sarlacc, Galactic Escalation), `TeamBots.spec` (3), one more in `SelfPlay.spec`, and `TeamEnd.spec` rewritten for T9 and T10 (a base defeated, the heal, a team out with both bases, concessions).
- Self-play in 2v2: 172 games, all ended; the one error found is fixed (above).
- The client: lint, build and 130 tests pass, 2 of them new (the "Base defeated" badge and the greyed base, for player1 and a spectator).

### After the merge: a deploy fix
- The first deploy after merging (#9, #7) stopped with "Port 80 is already in use", though the port was the stack's own
  Caddy. `deploy.sh` piped `docker compose ps` into `grep -q caddy` under `set -o pipefail`. When grep stopped reading at
  the Caddy row before compose had finished writing, compose died of SIGPIPE, so the pipeline failed and a running
  Caddy looked stopped. The check now reads each command's output whole, and the error names what holds the port.

### Next
- **Playtest:** the group of three with one bot (Normal) in a private 2v2 lobby, with `BOTS_ENABLED=true` on the droplet.
  Watch for cards that treat the teammate wrongly, and for how the bot plays as a partner.
- T8 (Bounty in 2v2) is still todo.
- Vuutun Palaa lets the teammate's Droids be exhausted as if they were resources. R24 allows costs that exhaust a
  friendly card, but R46 says a teammate's resources are never spent. Left as it is until a ruling or the group decides.

## 2026-12-05 — Session 10: 2v2 Twin Suns, steps 1 to 3 and 5 (playable from the lobby)

The user put the rest of Phase 6 on the back burner and moved to Phase 8, starting with a 2v2 Twin Suns mode. It is unofficial and not Always Two (Doubles), which comes later: four players with ordinary Twin Suns decks, two leaders each, in two teams of two. The user decided the rules (`RULES.md`, "2v2 Twin Suns", T1–T12): Twin Suns timing with the team's combined base HP deciding, Sentinel protecting only its controller, teammates seeing each other's hands, a team chat, and the host picking the teams. The plan is ROADMAP 8a, in five steps.

### Step 1: teams (engine)
- A team game is a 4-player Twin Suns game with `teams` in its configuration (`GameConfiguration.teams`, two lists of player ids). `GameTeams.teamIdsBySeat` checks it: Twin Suns only, two teams of two, every player seated, and teammates never next to each other (the last seat counts as next to the first). So teammates sit across and turns alternate teams: A, B, A, B.
- Each player's `teamId` comes from their team. `isOpponentOf` was already by team, so a teammate is never an opponent: "each opponent", "an enemy unit", attack targets and the Blast counter all mean the other team only.
- `Player.teammates`, `isTeammateOf`, `isFriendlyTo`; `Game.isTeamGame`, `getTeams`, and `teams` in the game state (left out without teams, so other states are unchanged).
- The initiative prompt at setup now offers every other player by name, not just "Opponent".
- The test harness takes `teams: true` (player1 and player3 against player2 and player4).

### Step 2: friendly means the team (engine)
- `Player.isFriendlyCard(card)`: the player's own cards, and the teammate's cards **in play** (arenas, base zone, resources). The teammate's hand, deck and discard pile are never friendly: "your hand" is never theirs (T6).
- Card selection (`BaseCardSelector`) and constant effects (`OngoingCardEffect`) use it, so "friendly" targets and "other friendly units get +1/+1" include the teammate's units. "Any card" selection now includes the teammate's cards too, which it skipped before.
- Your own only (T5):
  - attacks: `AttackStepsSystem` lets a unit attack only enemy cards, and `InitiateAttackAction` already refused another player's attacker. So Mon Mothma's "attack with any number of friendly units" offers only yours;
  - Exploit defeats only your own units (upstream ruling R15);
  - Coordinate and Plot already counted only yours.
- A Pilot can be played on, or moved to, the teammate's Vehicle, and its player keeps the upgrade (R36).
- Fixed: "each player discards" (Smoke and Cinders) found no cards in the teammate's hand, because the discard prompt took any player who wasn't you for an opponent.
- Cards that check "friendly" through the player's own helpers (`context.player.getArenaUnits()`, as Crucible does) still mean only yours. They are step 4, the card sweep.

### Step 3: the end of the game, and the teammate's hand (engine)
- After the first elimination the game ends at the end of the phase, as in Twin Suns. Each team's base HP is added up, an eliminated player's counting 0, and the team with the most wins, both its players, the eliminated one too. Tied teams share the victory. If a whole team has been eliminated, the game ends at once.
- A card's win or loss is the whole team's (R50): Final Showdown loses for both teammates, and Confidence in Victory wins for both. A teammate's units in the arena also stop Confidence in Victory ("the only player who controls units").
- Each player's game state shows them their teammate's hand. The enemies and spectators still see neither.
- Team chat moved to step 5: it is a game command, and its spec needs a team game started from the lobby.

### Step 5: the lobby and the client (done before step 4, so 2v2 can be played sooner)
- **Lobby (server):** the owner of a private, best-of-one Twin Suns lobby gets a "2v2 Teams" setting (`teams`; the lobby state's `teamsAllowed` says where it is offered). With it on, every player and bot is on Team 1 or Team 2 (`team` on each user): a newcomer joins the team with fewer players, Team 1 on a tie, and the owner moves anyone with `setTeam`. The game starts only with two teams of two (otherwise an alert says so), and seats them alternating teams, Team 1's first player first (`server/gamenode/LobbyTeams.ts`).
- **Team chat (server):** the `teamChat` game command, and each player's team's messages in their state (`teamChat`). The other team and spectators get none. The captures leave it out, like the table chat.
- **Client, lobby:** the "2v2 Teams" checkbox in the house rules, a Team 1 / Team 2 picker under each player's name (only the owner can change it), and the start waits for two teams of two.
- **Client, table:** the teammate's seat is in your colour with a teammate marker (an icon, "Teammate" on hover), and their hand count is a button that opens their hand. A spectator sees each seat's team number instead, and no hand. The chat drawer has a Table / Team switch. A team's win shows "Team victory: A and B".
- **Bots on teams** work as they are: they read `opponents`, which is the other team. Their judgement still weighs each base on its own rather than the team's total; a later bot change.
- New capture `twinSunsTeams` (player1, player3, spectator): a 2v2 board after player1's attack, both teammates holding cards.
- **In a real game** (`tools/twin-suns-2v2.js`, screenshots in `GALLERY.md`): Han and Leia against two bots, through the lobby and the setup to the first turn. The first run showed a teammate's seat and chat in the enemy red, and the teammate's hand button pushed out of their seat by three badges. Now the teammate's side, seat frame, log name and chat are in your blue (`sideColorOf`), and the teammate and team markers are small icons.

### Checked
- eslint, validate-cards, validate-specs and `capture-states --check` all pass. The captures are unchanged: a game without teams sends what it did.
- test-parallel: 11,191 specs, 0 failures. test-parallel-undo: 9,557 specs, 0 failures. test-nongame: 1,436 specs, 0 failures.
- After step 5: eslint, validate-cards, validate-specs and `capture-states --check` pass. test-parallel: 11,202 specs, 0 failures. test-parallel-undo: 9,557 specs, 0 failures. test-nongame: 1,447 specs, 0 failures. `TeamLobbies.spec` (7) is new, with four new rows in `CommandRejections.spec`. The client: lint, build and 128 tests pass, 16 of them new (`TwinSunsTeams.player1/player3/spectator`, `test/lobby/teams.test.tsx`, `test/utils/teams.test.ts`).
- New specs in `test/scenarios/TwinSuns/Teams/` (also in undo mode): `Teams.spec` (7: opponents and teammates, turn order, attack targets, the Blast counter, Sentinel, the state's teams, a game without teams), `Friendly.spec` (7: In The Shadows, General Dodonna, Mon Mothma, Exploit, a Pilot on the teammate's Vehicle, the teammate's discard pile, Smoke and Cinders), `TeamEnd.spec` (7: the team-HP win with an eliminated player's team winning, a tie, a whole team eliminated, Final Showdown, Confidence in Victory twice, the teammate's hand). `test/server/utils/GameTeams.spec` (4) checks the seating.

### Next
- **Step 4, the card sweep:** the ~380 "you control" and ~490 "friendly" cards, set by set, with tests. Upstream's `card-notes.json` (`a2` notes) and `rulings.md` are the checklist, for the parts that apply here. Known: cards that check "friendly" with `context.player.getArenaUnits()` (Crucible), "attach to a friendly unit" upgrades (Legal Authority), and the few that turn a player into Self or Opponent with `EnumHelpers.asRelativePlayer` (Survivors' Gauntlet).
- **Playtest** a 2v2 game with friends or bots; then the bots' team judgement (the team's total base HP).

---

## 2026-12-04 — Session 9, continued: alt arts, steps 3 and 4 (choosing the art, and showing it)

The user merged step 2 (#7) and chose to deploy once steps 3 and 4 were both done, since step 3 alone shows nothing. Both are in this one pair of PRs, so one deploy brings the alt arts to the table.

### Step 3: choosing the art (engine)
- **`server/utils/cardArt/CardArtCatalogue.ts`** reads `catalogue.json`, which the deploy writes, once when the server starts (`CARD_ART_CATALOGUE`). No file, or an unreadable one, means standard art everywhere: it logs, and never stops the server. It keeps only well-formed arts: the image root must be a plain path on the site, and an art id letters, digits, `_` and `-`, since the client builds links from both.
- **The choice:**
  - **Best available** is the default, and bots get it too. It takes the first of Showcase, Prestige, Hyperspace that a card has. Showcase is only ever a leader's art and Prestige never is, so that one order gives the user's rules: leaders get Showcase, other cards Prestige and then Hyperspace. Promos (Weekly Play and the rest) are never picked, so the 8 leaders with only promo arts stay Standard.
  - **Random alt** picks uniformly among all of the card's arts and its standard art, for each copy on its own. So three Battlefield Marines can show three different arts.
  - **Standard.**
- **When:** each card's art is picked once, in `Player.prepareDecksAsync`, and each token's in `Game.generateToken`. So a card never changes art mid-game. A change of choice applies from the player's next game.
- `card.art` is a plain field, not snapshot state. It is cosmetic, never read by the rules, and set before the game's first snapshot or as a token is made, so undo can't change it. Undo mode runs the new scenario specs too.
- **The choice's path:** on a self-hosted server nobody signs in, so the choice travels the same way as the card back. It is kept in the browser (`cosmetics.cardArt`), sent with the player's identity and with `setCosmetics`, and checked by `AnonymousUser.normalizeCosmeticsSelection`. The Lobby passes it into the game settings.
- **swudb variants (the roadmap's "use the deck's variant"):** moot. A swudb deck export gives only each card's id and count, and its set codes are the standard printings, so a deck never names a variant.

### Step 4: showing it (engine → client)
- **Engine:** each visible card sends `art: { root, id }` in `getState`, in the short summaries, in displayed prompt cards (searches and reveals), in ongoing-effect sources and as `clientUIProperties.lastPlayedCardArt`. A hidden card sends no art, as it sends no `setId`.
- **Client:**
  - `s3CardImageURL` links an art to `<root>/<format>/<id><side>.webp` on the play site, with the same side suffixes as Karabast's images (`-base` for a leader side, `-base2` for a double-sided leader's other side). The card-art tool names its images to match.
  - A clone shows the standard image of the card it copies. The art is English only, so it is shown whatever the image language.
  - The cards in chat, popups, the ongoing-effects panel, the opponent's last played card and the leader flip preview carry it too.
- **The setting:** Preferences → Cosmetics → **Card Art** (self-hosted only): Best available, Random alt, Standard, each with a line saying what it does.
  - Found while testing: the browser's preference loader copies only the cosmetics fields it knows, so it would have dropped `cardArt` on every reload. Fixed, with a test that fails without the fix.
- **Captures:** the render board's player1 chose Best available on the real art ids (`test/helpers/CardArtFixtures.ts`), and player2 Standard. The client's render tests check each of player1's units and base link to their alternate art, and player2's to the standard images.
- **Deploy:** `docker-compose.yml` mounts `card-art-build/` into the engine read-only, with `CARD_ART_CATALOGUE=/card-art/catalogue.json`. `deploy.sh` sets `CARD_ART_VERSION` from the catalogue, so a changed catalogue restarts the engine, as the cosmetics catalogue does. `HOSTING.md` says so.

### Checked
- **Engine:**
  - eslint, validate-cards, validate-specs and `capture-states --check` all pass.
  - test-parallel: 11,166 specs, 0 failures.
  - test-parallel-undo: 9,536 specs, 0 failures.
  - test-nongame: 1,432 specs, 0 failures.
  - New specs: the catalogue (12), the card art scenario (7, also in undo mode), and a self-hosted server end to end (5: each player's choice as both see it, the default, a change in the lobby, a change mid-game, and a server with no catalogue).
- **Client:** `npm run lint` (no new warnings), `npm run build` (self-hosted), and `npm run test:run`: 112 tests, against this branch's captures (`npm run states -- --local`). The new tests are render tests on the board captures, a unit test of the links (leader sides, a token, a clone, another language) and the browser choice surviving a reload.
- **In a real game** (`tools/twin-suns-card-art.js`, screenshots in `GALLERY.md`):
  - The engine ran with step 2's catalogue (it logged arts for 2,448 cards) and bots. The self-hosted client served step 2's images.
  - Leia chose Standard and Han kept the default. They played a Twin Suns game with two bots through the setup until the bots had played.
  - Han's view had 15 alternate-art images and Leia's 11, none broken. Each player's cards were in their owner's art in both views.
  - Bots get Best available too.

### Next
- **The user:** merge both PRs (engine and client), then deploy once. The engine restarts with the catalogue. Everyone starts on Best available, and the setting is under Preferences → Cosmetics → Card Art.
- Possible follow-ups, none needed now: a choice per card (e.g. a favourite art); images in other languages (the official image server has some); our own copy of the standard images (Phase 7).

---

## 2026-12-04 — Session 9, continued: alt arts, step 2 (the images on the droplet)

The user merged #6 (with step 1) and client #5, and confirmed the promo question: every organised-play promo other than Weekly Play (prize walls, judge promos, tournament prizes, event packs) is treated like Weekly Play, so only Random alt picks it, never Best available. That is in the roadmap's step 3.

### What step 2 adds (`selfhost/card-art-tool/`)
- **`build-card-art.js <variant map> <output folder> [--limit <cards>] [--concurrency <downloads>]`.** It downloads each art the folder doesn't have yet from the official image server and makes Karabast's two formats. It then removes what the map no longer names, and writes `catalogue.json`: each card's arts that have every image, with family and variant type, and `imageRoot`, where the images are served.
  - Output: `originals/` (the downloads, kept so the images can be made again without downloading), `images/v1/{standard,truncated}/<file>.webp` (what Caddy serves) and `catalogue.json`.
  - A failed download is listed and tried again at the next deploy; it never fails the run. Files are written under a temporary name and then moved, so an interrupted run leaves nothing half-written.
- **`card-art-layout.js`:** the rules, with no dependencies, so a spec checks them (`test/server/scripts/CardArtLayout.spec.ts`, 6 cases).
  - Names, as Karabast's own images with the art's id (its `cardUid`) in place of the card number, so the client builds a link the same way: `<id>` for a card with one side; `<id>-base` (landscape leader side, the art's front) and `<id>` (unit side, the back) for a leader; `<id>-base` and `<id>-base2` for a leader with two landscape sides.
  - Sizes, from Karabast's `images-scripts/process_cards.py`: `standard` is the whole card with its longer side at 400 px, lightly sharpened, WebP quality 90; `truncated` is for upright images only, the top 255 px and bottom 32 px of the standard image joined, longer side 180 px. Landscape images (bases, leader sides) get no truncated image, as Karabast's don't.
  - `imageVersion` (`v1`) is in the path; bump it when the images are made differently, and the tool removes the old folder.
- **The deploy** (`selfhost/deploy.sh`, new step 4) runs both tools in a `node:<version>-slim` container after `get-cards`, into `selfhost/card-art-build/` (gitignored). If the step fails, the deploy only warns and the server keeps the art it has. Caddy serves `card-art-build/images` at `https://<play host>/card-art/`, cached for a year (the version in the path changes when the images do). `HOSTING.md` describes it.
- `build-variant-map.js` changes (below): a page request gives up after 60 s and is tried again, and of an art's printings it keeps the first one printed. Its spec has 10 cases now (curly quotes in names, and the first printing).

### Found: the same art printed more than once
Many arts were printed again with the same picture, and only the frame changes (the set code and number, a foil sheen, a silver or gold frame). Checked by eye on 9 pairs.
- Hyperspace arts reprinted in a later set: 104 Hyperspace arts have a second printing, 75 of them in IC27 (a 2026 reprint collection), the rest in later main sets (e.g. Wampa, SOR 427 and LOF 428).
- Promos of one variant type printed again: 47 promo arts. Prize walls and event packs in both P25 and P26, and 21 SEC "Promo" cards listed twice with the same number (silver and gold frames).

The map keeps one art per family (per variant type for promos), so that is right. But it kept whichever printing came first in its input. The live API lists printings by record id, but my test folder had been seeded from a map built from saved API pages, which the tool reads in file-name order (page-1, page-10, page-100, …). So 89 cards had another printing there, and the Docker run downloaded and swapped their images. The API doesn't promise an order, so the map no longer depends on one: it keeps the preferred printing (non-foil, then not serialized), then the first printed. The API numbers a printing when it is added, so the lowest record id is the first printing, the one a live fetch already picked. The whole card list, forward, reversed and shuffled, now gives the same map.

### Checked
- **Full run, here:** 3,903 images from 3,546 arts, 0 failures. The catalogue lists all 3,546 arts, for 2,448 cards. Images 227 MB, originals 634 MB; about 860 MB in all of the droplet's 50 GB.
- **Against Karabast's images,** by eye and by size, for a unit, a base and a leader's two sides: the same crop and sizes (287×400 and 180×180 for a unit, 400×286 for a leader side).
- **The deploy step in Docker,** with the exact command from `deploy.sh` on a folder where I had removed some images and an original and added stale files. It read the live API (2 min 30 s, the same 3,546 arts), fetched the missing original again, remade the missing images, and removed the stale files and the old `v0` folder. The catalogue listed all 3,546 arts. It also showed the printing-order problem above.
- **Caddy,** the real `Caddyfile` in `caddy:2.10.2` on a test host name: an image comes back as `image/webp` with `Cache-Control: public, max-age=31536000, immutable`; a missing one is a 404.
- The first Docker run of the step hung for over 10 minutes reading the card API: `fetch` has no timeout of its own, and one request stalled. Each page request now gives up after 60 s and is tried again.
- The second Docker run is how the printing order showed up: it downloaded 90 images and removed 268 files, where about 3 and 2 were expected. With the fix, two more runs in a row each downloaded nothing, made nothing and removed nothing, with all 3,546 arts in the catalogue.
- Only for the test here: the container needed this session's proxy (`--network host`, `HTTPS_PROXY`, `NODE_USE_ENV_PROXY=1` and the proxy's CA). The droplet has direct internet access, so `deploy.sh` has none of that.

### Next
- **The user:** merge the step 2 PR (birish03/forceteki#7), then redeploy. The first deploy downloads about 3,900 images (a few minutes) and uses about 860 MB; later deploys fetch only new arts. Check `https://<play host>/card-art/v1/standard/<an art id>.webp` loads (ids are in `selfhost/card-art-build/catalogue.json`).
- **Step 3, choosing the art:** the engine reads the catalogue and picks each card's art when a deck is loaded. A player setting: Standard / Best available / Random alt. Best available: leaders take Showcase; other cards take Prestige, then Hyperspace, then Standard. Random alt: any art, Weekly Play and other promos included, or Standard. A deck that names a variant printing (swudb) keeps it.
- **Step 4:** the art goes into the game state, the client builds the image link from `catalogue.imageRoot`, and the captures are regenerated.

---

## 2026-12-04 — Session 9, continued: upstream merged; alt arts, step 1 (the variant map)

The user merged the bot PRs (#5 and client #4) and redeployed from `main`. The droplet has 50 GB of disk.

### Upstream Karabast
Merged upstream `main` into both forks: birish03/forceteki#6 and birish03/forceteki-client#5. Upstream's repositories are public, so the session's git proxy reads them without adding them to the session. Add them as a remote, `git remote add upstream https://github.com/SWU-Karabast/<repo>.git`. The clones are shallow, so fetch with `--depth=400` on both sides to find the merge base.
- Engine: 5 commits.
  - Spectating limits: 15 games joined in 10 minutes, 18 hours a day.
  - Spectators get a trimmed lobby state.
  - Feature-flag admin routes, a timer test, and a Restore 0 fix.
- Two conflicts, both kept from both sides:
  - `Lobby.ts`: a field each.
  - `GameFlowWrapper.js`: both added constructor parameters. Ours come first, then upstream's `liveGameOptions`, and `GameStateBuilder` passes `[], undefined` before it.
- Client: 1 commit (the spectate page), no conflicts.
- Checked:
  - engine `tsc`, lint and the validators;
  - the full suite (11,126 specs) and the undo suite (9,529), 0 failures;
  - the non-game specs (1,399) and `capture-states --check`;
  - client lint, tests (103) and build.

### Alt arts, step 1: the variant map (`selfhost/card-art-tool/build-variant-map.js`)
`node build-variant-map.js <out.json> [--cards test/json/_cardMap.json] [--from <saved API pages>]`. It reads the official card API (109 pages of 100) and writes, for each engine card id, its alternate arts: family, variant type, set, number, front and back art links, and whether the art is landscape. The spec is `test/server/scripts/CardArtVariantMap.spec.ts` (8 cases).

What the card data looks like:
- **10,808 printings, 7,531 of them variants.**
  - A variant points at its card through `variantOf` (Hyperspace, Showcase, Prestige, foils).
  - A promo set's card (P25, P26, …) points at the card it reprints through `reprintOf`.
  - Some variants point at a promo reprint, so the tool follows the chain back.
- **Foils have the same art** as their non-foil, so a foil is kept only when it is the art's only printing (most Weekly Play promos).
- **The three Prestige printings** (Standard, Foil and Serialized) share one art in different frames (silver, gold, and gold with "000/250"), so the tool keeps the Standard Prestige (checked by eye on Logray, Bright Tree Shaman).
- **Organised-play promos** come in about 50 variant types: Weekly Play, prize walls, event packs, judge promos, and Champion / Finalist / Top 4 / Top 8 for each tier. Promos with no variant type are "Promo".
- **Reprints as new cards:** some cards and tokens were printed again in a later set as a new card with its own id: Shield and Experience in every set, Mos Eisley, Theed Palace, Pounce and others. The engine knows each by its first printing. The tool files these arts under the engine's card of the same title and subtitle, so the Shield token gets 7 Hyperspace arts.
- **Image links:** some links have two slashes after the host. That is part of the address, and the image server refuses the link with one slash (403). Keep links exactly as the API gives them.

The numbers (2026-12-04):
- 2,448 cards have an alt art. There are 3,546 arts: 2,453 Hyperspace, 170 Showcase, 259 Prestige, 156 Weekly Play and 508 other promos. 357 of them have a back side (leaders).
- A sample of 40 official images: 172 KB as PNG on average. As WebP at 400 px (Karabast's large size, quality 90), 38 KB for the full card and 10 KB for the in-play crop.
- So all ~3,900 images take about 190 MB. Keeping the downloaded originals too adds about 650 MB.

### Next
- **The user:** merge #6 and client #5. Step 1's commit waits on the branch until then, so the merge PRs stay separate.
- **Step 2, the images:** a deploy step in `selfhost/card-art-tool/` (Node and `sharp`, as the card backs use) runs `build-variant-map.js` after `get-cards`. It then downloads each art the droplet doesn't have yet, converts it to the full card and the in-play crop (`standard` and `truncated`, as Karabast names them), and writes a catalogue of the arts it has. Caddy serves the images, under `/card-art/`. Settle the crop for landscape and full-art cards, and for leaders' two sides, against Karabast's `images-scripts/process_cards.py`.
- **For the user to confirm:** OP promos other than Weekly Play (prize walls, judge promos, tournament prizes; 508 arts) are treated like Weekly Play: only Random alt picks them, never Best available.

---

## 2026-12-04 — Session 9: the bots merged into `main`

The group played several games with one or two bots on the droplet (deployed from `ts/bots`). The bots played well, and the user liked that each bot's deck is random. That was the roadmap's condition for merging Track B, so it is merged into `main` in both repos, through pull requests from `claude/elegant-hopper-x6do81`: birish03/forceteki#5 and birish03/forceteki-client#4.

- **Engine:** `ts/bots` already held all of `main`, so the merge has no conflicts. Besides the bots (B1–B3, `TRACK-B-BOTS.md`), this brings to `main` what was only on `ts/bots` and `claude/lucid-ramanujan-orro41`: the cards where each opponent chooses and the four crash fixes from the bot sweep (Lama Su, A New Adventure, Baylan Skoll, AAT Incinerator). See the entry below.
- **Client:** `ts/bots` (Add bot and Remove on empty seats, "Bot · Normal" under a bot's name) merged with no conflicts.
- **Deploy:** on the droplet, set `BRANCH=main` in `selfhost/.env` (it is `ts/bots` now), keep `BOTS_ENABLED=true`, and run `./deploy.sh`. The code still keeps bots off unless that switch is on. After the merge the `ts/bots` branches are no longer needed.
- **Alt-art images (decided today):** hosted on the droplet and served by Caddy, rather than in DigitalOcean Spaces (`ROADMAP.md`, Phase 6b.2). The user is checking the droplet's free disk.

### Checked
- **Engine:**
  - eslint, validate-cards, validate-specs and `capture-states --check` pass;
  - the full suite in parallel: 11,092 specs, 0 failures;
  - the undo suite in parallel: 9,525 specs, 0 failures;
  - the non-game specs: 1,369, 0 failures.
- **Self-play:** 40 four-player games with the rules bot in every seat, and 30 three-player games of one rules bot against two random bots (seeds `merge-1204-rules4` and `merge-1204-mixed3`). Every game ended, with no errors. The rules bot won all 30 of its games against the random bots.
- **Client:** lint (warnings only, all from before), the tests (99, against this branch's captured states) and `next build` pass.

### Next
- **The user:** merge the engine PR, then the client PR; switch the droplet to `main` and redeploy; check the droplet's free disk.
- **Phase 6b.2, alt arts.** First merge upstream Karabast `main` (last merged 2026-12-01), since alt arts touch the card download and the game state. This session's GitHub access covered only the two forks, so the next session has to add upstream as a read-only repository first. Then step 1: a variant-map script of our own, kept apart from `fetchdata.js`. Count the variants and measure the images' total size against the droplet's free disk.

---

## 2026-12-03 — Session 8, continued: cards where each opponent chooses

While the bots branch is playtested, the user put these cards first: the ones the first playtest entry listed as still using one chosen opponent (CR 7.1.4a, `RULES.md`).

### Engine
- **Player order:** `Game.getRemainingPlayersInPlayerOrder()` starts from the player with the initiative, goes clockwise and skips eliminated players. `Player.opponentsInPlayerOrder` is the same list minus that player and their team. Reveal Intentions uses it now instead of its own copy.
- **A given player chooses:** `chooseModalEffects` takes a `Player` as `choosingPlayer`, as `selectCard` already did, so a named opponent can make the choice.
- **`optional` (`OptionalSystem`)** takes the `player` who decides. It is no longer offered when the effect would change nothing (an opponent with no exhausted resource isn't asked to ready one), as an optional ability already worked.
- **A gotcha (Ziton Moj):** a `selectCard` whose props factory creates its inner effect on each call hits the ability's source, not the chosen card. The selection points one copy at the card and a different copy resolves. Create the inner effect once, outside the factory. No other card does this today (Maul passes his targets explicitly).

### Cards (each with new 3-player specs; the 1v1 specs are unchanged and pass)
- **Each opponent makes their own choice**, one after another in player order. The results happen together:
  - Giant Gorax: each opponent picks 3 damage to something they control, or a discard plus a resource defeat.
  - Emissary's Sheathipede and Wartime Profiteer: each opponent may ready a resource.
- **The controller chooses once per opponent** (K-2SO, Cassian's Counterpart): 3 damage to that opponent's base, or that opponent discards. With more than one opponent the buttons name the player.
- **Ziton Moj (Sowing Chaos):** the controller picks a unit for each player, their own first and then each opponent's in player order. The damage is dealt together, and a player with no units is skipped.
- **Lom Pyke (Making a Withdrawal):** each opponent in player order may heal 5 from their base. Lom Pyke's controller then gives 2 Experience to a unit once for each player who healed. When there is more than one, the prompts are numbered "(1 of 2)".
- **Theed Security:** its condition is "an opponent controls an upgrade", so it checks every opponent and no longer asks you to choose one first.
- **Wartime Refugee and Mother Talzin (Stealing the Spirit)** say "an opponent", so choosing one was already right. Specs confirm the chosen opponent is the one affected, and the "NOT ACCURATE FOR TWIN SUNS" markers are gone (none are left in the codebase).

### Checked
- Lint on the changed files, validate-cards and validate-specs.
- The full suite in parallel: 11,050 specs, 0 failures.
- The undo suite: 9,499 specs. Its one failure was the new Lama Su spec below, compiled during the run before its fix; it passes in undo mode now.
- The non-game specs (1,354), `capture-states --check` and eslint on the whole repo.
- New 3-player specs: Giant Gorax (2), K-2SO (2), Emissary's Sheathipede (2), Wartime Profiteer (2), Lom Pyke (2), Ziton Moj (2), Theed Security (2), Wartime Refugee (1), Mother Talzin (1).

### Bot crash sweep (`ts/bots`, run in the background)
- **400 four-player games, rules bot:** all ended. One error: Lama Su (We Modified Their Genetics) crashed in game `sweep-1203-rules4-112`.
  - Her leader action played Kill Switch on a damaged unit, and its -1 HP defeated that unit. When "deal 1 damage to that unit" resolved, the upgrade had no parent left.
  - Fixed: no damage when the upgrade is no longer in play; spec added. Replay the game with `npm run bot-selfplay -- --replay sweep-1203-rules4-112 --players 4 --strategies rules`.
  - Left as a TODO in the card: if the unique rule defeats the new copy while the unit stays, the unit should still take the damage. That needs the engine to remember the unit an upgrade was attached to.
- **Three-player games, random bot:** 151 games without an error, until a container restart stopped the run. A fresh run of 250 on `ts/bots`, with these cards merged in, found one problem (logged; the game went on):
  - **A New Adventure** played with no unit to return: its "play it for free" step fell back to "the opponent", and with two opponents there isn't one. It now does nothing when no unit was returned.
  - **Baylan Skoll (Enigmatic Master)** had the same gap when he used the Force with nothing to return; fixed the same way.
- **100 three-player games, rules bot:** one error, in **AAT Incinerator**. Shields made it crash in 1v1 too: a damage event a Shield replaced has no last-known information.
  - It now counts only damage that was dealt, so a friendly unit whose Shield took the hit doesn't count as damaged, and your base takes the 2. That is the card's wording: "if no friendly units were damaged by this ability".
- Each fix has a spec that failed before it. Replays: `npm run bot-selfplay -- --replay <seed> --players <n> --strategies <random|rules>` with seeds `sweep-1203b-random3-171` and `sweep-1203b-rules3-48`.

### Next
- Merge this into `ts/bots`, so the droplet's playtests get these cards, and the user redeploys.
- Playtest reports. Then Phase 6, alternate arts, and merging the bots into main.

---

## 2026-12-03 — Session 8, continued: house rules, more room for units, your own images

The user asked for both items under the last entry's "Not built yet", plus layout changes from an annotated screenshot. Their rulings:
- the host sets one amount, added to every base;
- Credit and Restore work like Plan and Blast: claiming one is your action and ends your turns for the round, and nobody takes more than one;
- an image a player uploads is seen by them alone, and a card back from the server's catalogue is seen by everyone.

### House rules (engine, lobby, table)
- **Where:** a new **House Rules** section in a private lobby's left panel, under Game Settings. The owner sets it until a player is ready, and everyone in the lobby sees it. The server refuses house rules for a public or quick lobby. At the start of setup the game's chat lists the rules in play.
  - That panel is capped at 45% of the window and its scrollbar is 2px wide (Karabast's layout), so you have to scroll the panel to reach both sections. If players miss them, give the panel more room.
- **Extra Base HP** (0 to 50, any format): added to every base's HP (`BaseCard.getHp`). Each base shows a "+N HP" tag, because the card itself doesn't.
- **Credit Counter** and **Restore Counter** (Twin Suns and Faux Suns): two more counters beside Plan and Blast, each turned on by its own box (the user's request the next morning).
  - Claiming Credit creates a Credit token for the claimer. Claiming Restore heals 1 damage from their base; it can be claimed with an undamaged base.
  - Everything else works as it does for Plan and Blast: claiming is your action and you pass for the rest of the phase; one counter per player per round; they return at the start of regroup; and nobody may pass while a counter they could take is left.
  - So with 4 players and 4 or 5 counters, the fourth player claims one too, where without house rules they would just pass.
- **Engine:**
  - `core/HouseRules.ts` defines the rules.
  - `Game.claimCounterTypes` lists the counters a game offers. One `counterClaimers` record replaces the separate Plan and Blast fields (`getCounterClaimer`, `setCounterClaimer`, `resetClaimedCounters`), and `ActionWindow` builds its Claim buttons from that list.
  - The game state gains an optional `houseRules` field, sent only when a rule is on, so no other captured state changed.
  - A game with house rules isn't reported to the stats sites.
- **Client:** `Lobby/_subcomponents/HouseRulesSettings/`. The Claim menu and the counter badges include Credit and Restore.

### Layout: more room for units (client)
- **Each player's details** now sit in the gap between their leaders and their base: name, counters, resources, hand, deck and discard (`TwinSunsBoard/SeatInfo.tsx`, which replaces `SeatStrip.tsx`). The text scales to the space (container queries). The card-back fan hides when the space is narrow.
- **The middle band has no height of its own.** "Waiting for … / Choose an action" sits on the line between the halves and overlaps the bases a little. It is a bit smaller than on the 1v1 board.
- **Unclaimed counters** moved to the tray's right column, above Pass and Claim (`UnclaimedCounters.tsx`). They stay on one line, and the "Unclaimed" label drops away when it doesn't fit.
- Checked at 1440×1000 and 1280×720, with 3 and 4 players, on your turn and not (`GALLERY.md`).

### Your own card back and background (client only)
- **Upload:** on a self-hosted server, each grid in Preferences → Cosmetics gets a "Your Image" tile. The image is resized in the browser:
  - a card back is cut to card shape at 400×560;
  - a background is scaled to fit 1920×1080;
  - it is saved as WebP (JPEG where the browser can't write WebP) at most about 1.1 MB, in `localStorage` (`localCosmetics`).
- **Who sees it:** nothing is sent to the server. Choosing your own image resets your server choice to Default, so the rest of the table sees the default card back. Choosing from the catalogue again makes your choice visible to everyone, as before.
- **Using it:** your own deck shows your image, and so does your table background. Replace and Remove sit under the tile. A change in one tab reaches the player's other tabs.
- **Code:**
  - `_utils/localCosmetics.ts` handles resizing, checks and storage;
  - `CosmeticsContext` exposes `localImagesInUse` and the upload, choose and remove actions;
  - `Preferences/_subComponents/OwnImageItem.tsx` is the new tile.
- The user ruled out hosting uploads, so nothing on the server stores them.

### Checked
- **Engine:**
  - lint, validate-cards and validate-specs;
  - the full suite in parallel (11,027 specs, 0 failures);
  - the undo suite, the non-game specs and `capture-states --check`;
  - new: `test/scenarios/HouseRules.spec.ts` (10 specs), `test/server/gamenode/lobby/HouseRules.spec.ts` (4), new rejections in `CommandRejections.spec.ts`, and the `twinSunsHouseRules.player2` render capture.
- **Client:**
  - lint and the tests (92), with new ones for the house rules, the layout, the uploads (storage, resizing, the picker, the board) and the house-rules capture;
  - the uploads end to end in Chromium: a card back kept as a 10 KB WebP of 400×560 from a 1200×800 PNG, and a background of 27 KB. The server choice was cleared, and the board drew both;
  - the lobby against the engine (`tools/twin-suns-house-rules-lobby.js`): the host's changes reach a guest, whose settings are greyed out.

### Next
- The user merges and deploys. The engine changes are on birish03/forceteki#4; the client branch needs a new PR, since #2 merged.
- Then: playtest reports, and the "each opponent chooses" cards from the previous entry.

---

## 2026-12-03 — Session 8, continued: fixes from the first playtest

The user's friends played a few three-player games and sent a list. Ruling from the user: **"each enemy unit" means every opponent's units**, and **"a deck" lets you pick any player's deck, yourself included, in one question.**

### Cards
An earlier sweep (commit 7023277) had given about 60 cards `chooseOpponent`, so the player picked one opponent where the text reaches further. An audit against the card notes (`twin-suns/card-test-needs/`) fixed 71 cards:
- **Each enemy unit / base** now hit every opponent, with no opponent asked for: Luke Skywalker (Answering the Call), Disruptive Burst, Hevy, Saw Gerrera, Zillo Beast, Fear and Dead Men, Thermal Detonator, Vanquish the Legion, Bo-Katan (Right Place), Death Field, Assassin Probe, Mace Windu's deploy, Lightmaker, Sandstorm, Prime Minister Almec, Watch This, Resolute, Slaver's Freighter, Clear the Field, Tempest Assault; the bases of Palpatine, Arihnda Pryce, 0-0-0, Arena Acklay, Coleman Trebor, K-2SO (Evacuate) and Sabine Wren (Galvanized).
- **Every player** (Reckless Gunslinger, AT-AT Suppressor, HK-87, Qi'ra, Wolffe, Shifty Suspects, Guerilla Attack Pod) and **any opponent** for conditions and totals (Darth Sion, Iden Versio, Boba Fett, Krrsantan, A Fine Addition, Greef Karga, Ephant Mon, Trandoshan Hunters, Millennium Falcon).
- **The defending player** (attack effects): Valiant Assault Ship, Rush Clovis, The Invisible Hand, Trench Run, Red Squadron Y-Wing, Sith Trooper, Tactical Heavy Bomber, Zuckuss, Cad Bane (whose rescue the defending player decides), Stolen Starpath Unit, TIE Bomber, Fallen Lightsaber, Ruthlessness. Moff Gideon, Adi Gallia and Whistling Birds use the player their event names; Hold for Questioning looks at the exhausted unit's controller's hand.
- **"A deck" in one question** (`core/utils/PlayerChoices.ts`, "Your deck / player2's deck / player3's deck"): Reanimated Night Trooper, Thrawn (both sides), Hired Slicer, Sabine Wren (Liberator), Watchful, Vermillion.
- **"Choose 2 players"** offers each pair ("You and player2", "player2 and player3", …): Chio Fain, Count Dooku (Offering Aid). With two players the only pair is picked without asking, so 1v1 is unchanged (a Select with a single choice no longer prompts).
- **Each opponent:** Lothal Insurgent, Senatorial Corvette, Jedi in Hiding.
- Engine: `Game.getRemainingPlayers()`, `Player.getEnemyBases()`; `playerChoosingOptional` can name a player; a look at an empty deck shows nothing.
- **Still one chosen opponent, needs engine work:** the cards where *each opponent* makes their own choice: K-2SO (Cassian's Counterpart), Giant Gorax, Emissary's Sheathipede, Wartime Profiteer, Lom Pyke (Making a Withdrawal); and Wartime Refugee, Ziton Moj, Mother Talzin, which carry the same marker. The modal-choice system takes only a relative player, so it needs a "this opponent chooses" form first.

### Table, lobby and server
- **Invite link:** the lobby keeps Copy Invite Link (with "N seats are still open") until every seat is taken.
- **Distribution buttons:** the -1 / +1 buttons under units were cut off by the Twin Suns arenas; arenas now keep room for them during a distribution (`GALLERY.md`).
- **Three-player table:** your seat spans the bottom.
- **No wait after leaving a game:** the "wait 20s" message came from the server refusing a new lobby for 60 seconds after the player's last action in an unfinished game (20 after dropping out of a matchmaking countdown). New config `enforceNewLobbyWait`, off when `SELF_HOSTED=true`: the new lobby takes the player out of the old one at once.

### Checked
Engine: lint, validate-cards, validate-specs, the full suite in parallel (11,007 specs, 0 failures), the undo suite, non-game specs, `capture-states --check`; the new 3-player spec `test/scenarios/TwinSuns/MultiplayerEnemiesAndPlayers.spec.ts` (11 specs). Client: lint, the tests (66), and screenshots through `/BoardPreview`.

### Not built yet (the user said these could wait)
- **House rules:** extra base HP for every base (e.g. +10), and two new tokens beside Plan and Blast, "Take a Credit" and "Restore 1". Each needs a lobby setting the host picks, carried into the game. The tokens also need rulings: claimed like Plan and Blast (once per round, ending your action)?
- **Your own uploaded card back and background, kept in your browser** (only you see them): client-only; resize on upload, store in IndexedDB, offer as "Your upload" in the picker.

### Next
Ask the user which of those to build. The user still has to deploy (PR #4 holds the engine side, client branch restarted from `main`).

---

## 2026-12-03 — Session 8, continued: the first deploy didn't show the new card backs

After merging and deploying, the user saw the Cosmetics tab but only the two "Default" choices. Two deploy bugs, both reproduced with the local stack and fixed in `selfhost/`:
- **The deploy ran its old steps.** `deploy.sh` pulls a new copy of itself, but bash carries on reading the copy it started with, so the new "card backs and backgrounds" step was skipped and no catalogue was loaded. `deploy.sh` now runs the copy it just pulled (`exec` with `SKIP_PULL=true`).
- **A second deploy would have broken the images.** The conversion tool deleted and recreated its output folder, but the running Caddy kept its bind mount of the deleted folder, so every image returned 404. The tool now empties the folder and keeps it, and Caddy restarts when the catalogue changes (`COSMETICS_VERSION`), which also repairs a server already in that state.
- Checked from the user's exact state (one deploy without the step, fresh database): a single deploy with the fix loads all 9 choices and serves all 7 images. A later deploy with the same images, adding an image and removing it again all work too.

**Next:** the user pulls and runs `./deploy.sh` once. Then as before: the two bot findings, and playtest reports.

---

## 2026-12-03 — Session 8: Phase 6b.1, card backs and table backgrounds

The user added four card backs and three backgrounds to `selfhost/cosmetics/`. Self-hosted players now choose theirs, and everyone at the table sees them. Screenshots: `GALLERY.md`.

- **Deploy** (`selfhost/`):
  - `cosmetics-tool/build-cosmetics.js` (run by `deploy.sh` in a Node container, with `sharp`):
    - converts each image to WebP, no larger than Karabast's defaults, named with a hash of its contents so a browser never keeps a stale copy;
    - writes `cosmetics-build/catalogue.json` (gitignored); ids come from file names (`cardback-darth-vader-law-sleeves`), and Karabast's defaults stay as "Default".
  - The `dynamodb-init` step loads the catalogue (`server/utils/cosmetics/CosmeticsCatalogue.ts`: checked with zod, stale entries removed).
  - Caddy serves the images at `/cosmetics/` on the play site, cached as immutable.
  - `COSMETICS_VERSION` (a hash of the catalogue) restarts the engine when the list changes, since it caches the list for an hour.
- **Engine:**
  - new config flag `allowAnonymousCosmetics` (on when `SELF_HOSTED`);
  - an anonymous player's identity can carry `cosmetics: { cardback, background }` beside the nickname (`UserFactory`, `AnonymousUser.normalizeCosmeticsSelection`);
  - new lobby command `setCosmetics` changes it in a lobby or during a game, and the game state goes out again at once. Refused (`NotAllowed`) on a server without the flag or for a signed-in user;
  - the choice is resolved against the catalogue as a signed-in player's is: an unknown id gives the default. Spectators still see only defaults.
- **Client:**
  - the Cosmetics tab works for self-hosted players. It's in the game's Preferences (players, not spectators) and on the Preferences page, reached from a new "Choose" row on the home page;
  - the choice is kept in the browser (`swu_preferences`) and sent with the nickname (`anonymousIdentityFields`), and a change made in a lobby or game is sent with `setCosmetics`;
  - Twin Suns seat strips show each opponent's card back on their hand count (a fan of up to three) and deck count. The 4-player board had no face-down cards across the table, so card backs would otherwise never be seen.
- **Captures:** the `twinSunsBoard` render board now gives three players cosmetics (player 2 keeps the defaults); `player1` and `player2` regenerated. Client tests check the strips' card backs and that a spectator sees only defaults.
- **Specs:**
  - `test/server/gamenode/lobby/SelfHostedCosmetics.spec.ts` (6);
  - `test/server/utils/cosmetics/CosmeticsCatalogue.spec.ts` (4);
  - additions to `SelfHostedConfig`, `CommandRejections` and `SocketCommands`.
- **Verified:**
  - lint, validate-cards and validate-specs;
  - `test-parallel`: 10996 specs, 0 failures;
  - `test-parallel-undo`: 9455 specs, 0 failures;
  - the non-game group: 1343 specs, 0 failures;
  - `capture-states --check`;
  - client: lint (no new warnings) and `test:run` (65 tests).
  - The production stack was built and run with stand-in hostnames. `deploy.sh`'s conversion step was run in the same Node container image, and the catalogue loaded (9 entries). `tools/twin-suns-selfhost.js` now chooses cosmetics from the home page and during a game, and it passed with four browsers.
- **Note on the images:** the card backs are full size. The backgrounds are about 1400–1630 px wide, under the README's 2880, so they look soft on a large or high-DPI screen. Bigger originals can replace them under the same file names, and players' choices are kept.

**Next:**
1. The user pulls on the droplet and runs `./deploy.sh`. Nothing else is needed: the images are already in the repo.
2. The two bot findings left from Session 7: Vanguard Ace, and the card that resources "the opponent".
3. Whatever the friends report from playtests.
4. Then Session 2 of the plan: action announcements and a coloured game log, behind reversible switches (`ROADMAP.md`, Phase 6).

---

## 2026-12-02 — Session 7, continued: pull requests to `main`; crashes found by bots, fixed

**Pull requests** (into the forks' own `main`, not Karabast's; the user merges them):
- https://github.com/birish03/forceteki/pull/1
- https://github.com/birish03/forceteki-client/pull/1

`selfhost/.env.example` now deploys `BRANCH=main`. A droplet set up before the merge changes its `.env` to match.

**Track B (bots) started on branch `ts/bots`**, with its own log in `TRACK-B-BOTS.md` on that branch. Milestone B1 is done: a random bot that answers any prompt as a browser would, and a self-play runner (`npm run bot-selfplay` there) that plays whole seeded 3–4 player games with random legal decks.

**What the bots found, fixed here on the main track** (specs in `test/scenarios/TwinSuns/MultiplayerBotFindings.spec.ts`). The first 48 games: 7 crashed and many more logged errors. After the fixes, the third round of 60 games had 57 finish. The last fixes below took both stuck games to a normal finish. The fixes:
- **Engine:**
  - a card revealed to "the opponent" is shown to every opponent in turn (`ViewCardSystem.getViewOnlyPromptedPlayers`);
  - a player-targeting system's default target and an opponent-chosen target no longer crash in legality checks made before an opponent is chosen (`PlayerTargetSystem.defaultTargets`, `TargetResolver.getChoosingPlayer` returns null until then);
  - indirect damage to one opponent goes only on their cards, and they distribute it (`DistributeIndirectDamageToCardsSystem.targetPlayer`, `DistributeAmongTargetsSystem.choosingPlayer`);
  - a card moved outside the game always goes back to its owner's control (an eliminated player's card captured under another player's unit; `EnumHelpers.zoneMoveRequiresControllerReset`);
  - resourcing your own card reads the same in chat whether it's named as Self or as the player;
  - `Player.getEnemyArenaUnits()` returns every opponent's units.
- **Cards that named "the opponent" when they meant a specific player.** They now name that player as chooser (`choosingPlayer`) or as the player who resolves the step (`resolvingPlayer`):
  - Look the Other Way;
  - Syril Karn;
  - In Debt to Crimson Dawn;
  - The Conflict Within;
  - New Tactics;
  - Qui-Gon Jinn (The Negotiations Will Be Short);
  - Mysterious Disappearance;
  - Galactic Escalation;
  - A New Adventure;
  - Baylan Skoll;
  - Rio Durant;
  - Third Sister;
  - Survivors' Gauntlet.
- **Cards that read every opponent, or the defending player, instead of a chosen one:**
  - Thrawn (Victory Is Mine);
  - Brutal Traditions;
  - Knobby White Ice Spider;
  - Equalize;
  - Commence the Festivities;
  - Lawbringer;
  - Backed by Black Sun;
  - Sabé;
  - You're All Clear, Kid;
  - Cal Kestis (the chosen opponent picks one of their own units);
  - The Eye of Aldhani (one delayed effect per opponent).
- **Cards that now ask for an opponent:**
  - Admiral Trench (Chk-chk-chk-chk) asks which opponent discards;
  - Kouhun Assassination's title no longer names an opponent before one is chosen.
- **A game that could freeze:** an effect asked a just-eliminated player to choose (e.g. "each player discards 2", Guerilla Insurgency, The Inquisitor's TIE), and nobody could act again. Now:
  - a card-choosing prompt (select or view cards, or split damage) meant only for eliminated players ends by itself (`UiPrompt.endsWhenOnlyEliminatedPlayersAreAsked`, opted into by `SelectCardPrompt`, `DisplayCardPrompt` and `DistributeAmongTargetsPrompt`; game-flow choices such as who takes the initiative are left alone);
  - discarding skips eliminated players;
  - the resource and mulligan prompts don't wait on an eliminated player (`InitiativePlayerFirstPrompt`). A player eliminated during the regroup resource step, by the card being resourced, froze the game in a bot run.
- **More cards fixed by the third round:**
  - Let the Wookiee Win and Watto ask which opponent chooses;
  - Admiral Ozzel lets each opponent ready a unit in turn;
  - The Ghost (Whale Watching) and Jango Fett (Concealing the Conspiracy) accept damage with no source card, such as Blast;
  - the trigger-order title handles events without a card.
- **Crashes that could also hit 1v1:**
  - Take Cover and It Binds All Things when nothing was healed;
  - Lothal Insurgent once it has left play.

**Next:**
1. The user merges both PRs, sets `BRANCH=main` on the droplet, and redeploys.
2. Playtest, then Phase 6.
3. On `ts/bots`: more self-play rounds as fixes land, then B2 (rules of thumb).

---

## 2026-12-02 — Session 7, continued: rulings for the Phase 3 leftovers

The user ruled on the open card questions: go with Claude's defaults, except that undo needs no approval (`RULES.md`, "Our rulings"). New specs:
- `test/scenarios/TwinSuns/MultiplayerCardRulings.spec.ts` (11);
- `MultiplayerBounty.spec.ts` (+3);
- `MultiplayerUndo.spec.ts` (approval removed).

The existing 1v1 specs of every changed card pass unchanged.

- **Undo:** with several opponents, `Game.confirmationRequiredForRollback` returns false, so an undo goes through at once. The refusal message is gone.
- **Bounty, controller's own unit:** the player chooses which opponent collects it. Generic support for it:
  - `PlayerOrCardAbility.getResolvingPlayerChoice` (another player chooses who resolves an ability);
  - a new first step in `AbilityResolver` (`chooseResolvingPlayer`) that hands the context to the chosen player;
  - `TriggeredAbilityWindow` doesn't put Trigger/Pass inline for such a trigger, so the chosen opponent makes that choice;
  - `AbilityContext.resolvingPlayerChosen`.
- **Cards:**
  - **Breach:** `chooseOpponent` on the excess-damage step.
  - **The Wrong Ride:** a Select prompt of every split, which auto-resolves with one opponent.
  - **Impropriety Among Thieves:** one unit per opponent (`ExactlyVariable` with one per controller), rotated a seat round the table.
  - **Reveal Intentions:** discards go in player order, each from the hand of the player to the right; written for any number of players.
  - **Vermillion:** any deck, any player, and the controller picks who gets the Credits. New `resolvingPlayer` property on then / ifYouDo steps names the exact player who resolves them.
- Verified:
  - lint, validate-cards and validate-specs;
  - the 311 specs of the changed cards, Bounty and the Twin Suns scenarios;
  - the full suite (`test-parallel`: 10970 specs, 0 failures);
  - the undo suite (`test-parallel-undo`: 9440 specs, 0 failures).

**Next:**
1. The user redeploys and playtests (the smaller table and these rulings).
2. Phase 6 work, steered by the playtests.
3. Phase 6b, added to `ROADMAP.md` at the user's request:
   - card backs and table backgrounds (our own manifest, chosen per browser);
   - alt arts (a variant map, our own image hosting, art picked when the deck loads).
   The user chose:
   - their own card backs and backgrounds, as PNGs in `selfhost/cosmetics/` (sizes in its README);
   - art tiers: Prestige > Hyperspace > Standard, no foils, Showcase for leaders, Weekly Play only at random (`ROADMAP.md`, Phase 6b).
4. Remaining TSTODOs (none block play):
   - another player's leader upgrade on a unit that leaves (11.3.1);
   - `AttackFlow` with units owned by different opponents;
   - per-player visibility refinements;
   - stats and the lobby list for 3–4 players;
   - multiplayer specs for the rest of `card-test-needs/`.

---

## 2026-12-02 — Session 7, continued: the server is live; the table made smaller (Phase 6 starts)

The deploy worked. The user and two friends played a few turns of a 3-player game on the droplet, and the invite link worked. Their first request: everything on the table is too big. With more than two units an arena felt cramped, and leaders, bases and the hand were larger than needed.

Client changes (screenshots in `GALLERY.md`, "Phase 6 start"):
- **Seat** (`TwinSunsSeat.tsx`): the leader and base row takes 25% of the seat instead of 34%. Hovering a leader or base shows the whole card.
- **Arena** (`SeatArena.tsx`): measures itself (new `_hooks/useElementSize.ts`), then picks the number of columns that makes the units largest (`unitWidthFor`, tested in `test/gameboard/twinSunsUnitLayout.test.ts`). The old version guessed columns from a fixed aspect ratio. A unit is now at most 96px wide (it was 7.5rem).
- **Card numbers sized to the card** (`Cards/cardScale.ts`): GameCard's power/HP/damage, tokens and strip labels, LeaderBaseCard's captured-card labels and the base damage counter now read optional CSS variables. Their fallbacks are the old values, so the 1v1 board is unchanged. The table sets the variables in container query units of each card's wrapper (`unitCardScale` and `leaderBaseCardScale` in `twinSunsSeats.ts`).
- **Hand**: the tray is 15dvh, down from 20, and the table is 85dvh. `PlayerHand` takes `hoverScale`: a hovered card grows 1.6× out over the table. Without the scroll box, which would clip it, cards overlap up to 80% so a large hand still fits. Only the Twin Suns board passes it, through `PlayerCardTray`'s `handHoverScale`.

**Next:**
1. The user redeploys (`deploy.sh`) and tries it in a game.
2. More Phase 6 work, steered by what the playtests show.
3. Backlog from earlier entries:
   - the TSTODO cards;
   - undo approval from every opponent;
   - the Bounty collector choice.

---

## 2026-12-02 — Session 7, continued: the first deploy on the droplet

The user's first `deploy.sh` on the droplet failed twice before this fix: Docker wasn't installed, then nginx held ports 80/443. `deploy.sh` now checks both. The build then ran for 42 minutes until the engine's `tsc` was killed for lack of memory (exit 137). The client's `npm ci` was running beside it.

- **Engine:** `npm run build-transpile` (`scripts/build-server-transpile.js`) compiles each file with `ts.transpileModule`, with no type check. Its output was compared with a full `tsc`: all 2604 JavaScript files are byte-identical and the 3 JSON files are equal. It takes 7 s; a full `tsc` takes 34 s and a 2.4 GB heap on a 4-core machine. The engine `Dockerfile` takes `ARG SERVER_BUILD` (default `build`, so upstream's image is unchanged), and `selfhost/docker-compose.yml` sets it to `build-transpile`. A per-file transpile can't emit `const enum`, and the project has none.
- **Client:** `NEXT_SKIP_TYPECHECK=true` in its Dockerfile sets Next's `typescript.ignoreBuildErrors`; `npm run lint` type-checks in CI.
- **`deploy.sh`:**
  - builds the engine and then the client, one at a time;
  - warns when memory plus swap is under 3 GB.
- **Checked in Claude's container:**
  - both images build: the engine in 39 s, the client in 105 s, with the whole machine peaking at about 3.2 GB while the client built;
  - the stack serves `/api/health` and the home page over HTTPS;
  - `tools/twin-suns-selfhost.js` took four browsers to the board.

**Next:**
1. The user stops the running build (Ctrl+C), pulls and reruns `forceteki/selfhost/deploy.sh`. If the droplet has no swap file, add 4 GB first (HOSTING.md step 5).
2. Then the playtest with friends, then Phase 6.

---

## 2026-12-02 — Session 7, continued: Phase 7a (the self-hosted server), code done

Same branches. The user is setting up the droplet and domain. All the code for 7a is done and was checked end to end in Claude's container, so the only steps left need the droplet: filling in `selfhost/.env` and running `deploy.sh` (`HOSTING.md`, "Deploying").

### 7a.1 Self-hosting config and deploy files
- **Engine** (`GameNodeConfig`):
  - `SELF_HOSTED=true` lets anonymous players choose nicknames, chat, spectate and play best of three, with no action timers or rematch cooldown;
  - `CLIENT_BASE_URL` sets where lobby links point;
  - unset, a deployed server behaves exactly as before (spec `SelfHostedConfig`).
- **Client:**
  - a `Dockerfile` (Next standalone, with the engine's address baked in at build time);
  - `COOKIE_DOMAIN`;
  - with `NEXT_PUBLIC_SELF_HOSTED`, deck imports go through the deck proxy, which on a self-hosted server fetches like any server (no Origin header and no CORS check), limited to known deck sites.
- **`selfhost/`** in the engine repo:
  - `docker-compose.yml`: Caddy, client, engine, DynamoDB Local with a health check, and a one-off table creation;
  - `Caddyfile`;
  - `.env.example`;
  - `deploy.sh`: pulls both repos on the branch, downloads card data in a Node container with 3 tries, builds and starts.

### 7a.2 Nicknames, no accounts
- **Engine:**
  - with `allowAnonymousNicknames`, a valid nickname becomes the anonymous player's name: 2–20 letters, digits, spaces and `_ - . '`, and no profanity;
  - an invalid nickname is ignored;
  - a nickname someone in the lobby already uses (ignoring case) is refused, both through `join-lobby` and through an invite link;
  - spec `Nicknames` (5).
- **Client:**
  - `selfHosted.ts` holds the switch, the rules, the stored nickname and `SiteName`;
  - `NicknameGate` asks for a nickname before anything loads;
  - the nickname rides on the anonymous identity, in request bodies and the socket handshake;
  - sign-in is hidden (`NEXT_PUBLIC_HIDE_LOGIN`).

### 7a.3 Lobby-first home page, without Karabast branding
- `SelfHostedHome` shows:
  - the site name (placeholder "Twin Suns");
  - the nickname card;
  - the existing create-lobby form, reused rather than copied: Twin Suns by default, always private, best of three without sign-in;
  - join-by-link help;
  - a footer: fan-project disclaimer and "Built on Karabast (MIT)".
- Hidden on a self-hosted build: news, public games, quick match, navbar, tutorials and announcements.
- The KARABAST titles (lobby, preferences, drawer, page title) use `SiteName`.
- Images are unoptimized, so there's no server-side resizing.
- A build without `NEXT_PUBLIC_SELF_HOSTED` is unchanged.

### Checked in Claude's container
- Both images were built from the real Dockerfiles. Only in this sandbox, a generated copy adds the proxy certificate after each `FROM`.
- The stack ran from the real `docker-compose.yml`, with stand-in hostnames `play.localhost` and `api.localhost` and Caddy's local certificates. What worked:
  - HTTPS for both hostnames;
  - the health check;
  - the development-only routes being absent.
- Four browsers (`tools/twin-suns-selfhost.js`):
  - each picked a nickname;
  - the host created a Twin Suns lobby by pasting deck JSON;
  - the others joined through the copied invite link and pasted theirs;
  - all readied, and all four reached the board.
- Screenshots are in `GALLERY.md`.
- Not tested here: Let's Encrypt certificates and deck imports from deck sites. This sandbox's containers have no internet, so both are first exercised on the droplet.

**Verification**
- Engine:
  - eslint clean;
  - non-game group **1,332 specs, 0 failures**.
  - Game code is unchanged since session 7's full run.
- Client:
  - lint has no errors;
  - **57 tests** pass;
  - the production build passes.

**Next**
1. **User:** finish the droplet (domain, DNS, firewall, Docker, swap), then follow `HOSTING.md`, "Deploying". Claude can help read logs if the first deploy fails.
2. **Playtest checkpoint** with 4 friends.
3. **Phase 6** (clarity and animations), steered by the playtest.
4. Items 3–6 of session 7's Next list below.

---

## 2026-12-02 — Session 7: Phase 5 wrapped up; no single-opponent reads left in the cards

Same branches (`claude/jolly-edison-2jsz8g` in both repos). Also this session:
- planned Phase 7a (`HOSTING.md`);
- recorded the user's no-accounts and lobby-first home page decisions (roadmap 7a.2 and 7a.3).

### Phase 5 wrap-up
- **Control captures:**
  - `twin-suns-attack`: attacking a unit of the opponent across the table;
  - `twin-suns-choose-opponent`: Viper Probe Droid in 4p.
- **Client tests:** `TwinSunsAttack` and `TwinSunsChooseOpponent`. They show every opponent's units and bases are targets, each in its own seat, and that the choose-an-opponent popup lists each opponent by name and sends the pick.
- **Client fix:** a prompt choosing from a discard pile or resources used to open the first other player's pile. It now opens the pile that holds the selectable cards, named after its owner. 1v1 titles are unchanged.
- **Server fix:** a Twin Suns lobby now refuses a best-of-three conversion. A rematch is still offered, and any one other player accepting it restarts everyone. Spec in `TwinSunsLobby`.

### Engine core (no more single-opponent reads outside 1v1-only paths)
- `EnumHelpers`:
  - `asConcretePlayer` takes the ability context and uses its chosen opponent;
  - new `asConcretePlayers` (Self, or every opponent);
  - new `playerMatches` (Opponent = any opponent).
- All-cards-for-player effects carry the concrete player (`targetPlayer`), and a plain Opponent effect covers every opponent.
- Each of these now works with several opponents:
  - damage modification "only from an opponent";
  - put into play under an opponent's control;
  - play permissions;
  - a Bounty's HP change credit;
  - `LookAtSystem`'s chat message (it crashed any look at an opponent's hand);
  - `ResourceCardSystem` (its target may be a given player);
  - `TakeControlOfResourceSystem`.
- `LoseGameSystem` (Final Showdown) eliminates the player in Twin Suns instead of ending the game.
- A target's `choosingPlayer` (and `SelectCardSystem`'s `player`) may be a given player, so "each opponent does X" can prompt each opponent in turn.

### Card sweep
Every `.opponent` read in the cards is gone. Every remaining `getOpponent()` is in a card that asks which opponent. Each card follows its notes in `../twin-suns/card-test-needs/`:
- **Every opponent:**
  - The Clone Wars, Execute Order 66, Turbolaser Salvo, Nameless Terror, Tusken Tracker, Bo-Katan, The Eye of Aldhani, Single Reactor Ignition, Qira, Regional Governor, Ryder Azadi, The Chaos of War, Cripple Authority, Guerilla Insurgency, Devastator, Nemik's Manifesto;
  - Thrawn's start-of-phase look (it stopped every round);
  - The First Legion, Galen Erso, Seismic Detonation, Crosshair;
  - pooled counts: AT-DP Occupier, Punishing One, War Juggernaut, Forced Pacification, Secret Battle of Pretend, Nute Gunray, Hotshot Maneuver, Let's Talk, Finalizer, Dengar, General Grievous;
  - Jar Jar Binks;
  - Confidence in Victory (no opponent may have units there).
- **Any one opponent** (conditions and cost reductions):
  - Savage Opress, Ahsoka Tano, Republic Defense Carrier (the most units), Crix Madine (more than each);
  - 17 constant abilities: Hunter of the Haxion Brood, Sugi, Jango Fett, Life Wind Sage, Terentatek, Lothal E-Wing, Duchess's Champion, Jyn Erso, Kazuda, Corellian Hounds, Hunting Assassin Droid, Corrupt Politician, Dedra Meero, Garnac, Yord Fandar, General Grievous (leader) and IG-88 (Murderous Phlutdroid);
  - Reputable Hunter, Home One, Blade Squadron, Special Forces TIE, Fully Armed and Operational.
- **A specific player:**
  - Choose Sides / Double-Cross (the enemy unit's controller);
  - Lightspeed Assault and Annihilator (the defeated unit's controller);
  - Rash Action (the defending player);
  - IG-88 leader (the defending player);
  - Krayt Dragon, Phee Genoa, Seasoned Fleet Admiral, Lux Bonteri (the opponent who acted);
  - Give In to Your Anger (the unit's controller);
  - DJ (the stolen resource goes back to its owner);
  - Stolen AT-Hauler.
- **Asks which opponent:** Never Tell Me the Odds, Cikatro Vizago, Elzar Mann, Scanning Officer, DJ, The Wrong Ride.
- **TSTODOs** (they work, but simplified with several opponents):
  - The Wrong Ride and Scanning Officer use one chosen opponent's resources instead of any combination;
  - Breach sends the excess damage to the enemy unit's controller's base instead of a chosen enemy base;
  - Impropriety Among Thieves swaps with one opponent instead of rotating among everyone;
  - Vermillion: picking a third player to play the card still lets the chosen opponent play it;
  - Reveal Intentions (no ruling): the exchange is with one chosen opponent.
- **New 3-player specs:**
  - `MultiplayerOpponentEffects` (4);
  - `MultiplayerCardSweep` (11);
  - `MultiplayerCardSweepConditions` (11).
- The existing 1v1 specs of every changed card pass unchanged.

**Verification**
- Engine:
  - `npx eslint --quiet`: clean.
  - `validate-cards` and `validate-specs`: pass.
  - `npm run test-parallel`: **10,947 specs, 0 failures**.
  - `npm run test-parallel-undo`: **9,425 specs, 0 failures**.
  - `capture-states --check`: 9 captures pass.
  - Non-game group: **1,324 specs, 0 failures**.
- Client: lint has no errors, and `test:run` passes **15 files, 53 tests**.
- One lesson: Jar Jar Binks picks a random target from an ordered list. Rewriting the list changed the seeded 1v1 result, so the original order (opponents' bases before your own) was kept.

**Next**
1. **Phase 7a** (`ROADMAP.md`, `HOSTING.md`), with the user setting up the droplet and domain in parallel. Claude builds:
   - 7a.1: self-hosting config and deploy files;
   - 7a.2: nicknames, no accounts;
   - 7a.3: the lobby-first home page without Karabast branding.
2. **Playtest checkpoint** on that server.
3. The TSTODOs above, plus the undo that needs approval from every opponent (`Game.rollbackToSnapshot`).
4. Phase 3 remainder:
   - per-card multiplayer specs from `../twin-suns/card-test-needs/` (most cards there still have only 1v1 specs);
   - the Bounty collector choice when you defeat your own Bounty unit.
5. Table polish after playtest feedback (see session 6, continued).
6. Merge both branches into the forks' `main` once reviewed.

---

## 2026-12-01 — Session 6, continued: Phase 5b (the table layout)

Same branches as below. The user compared session 6's panel board with Petranaki's 4-player layout and asked for that layout in Karabast's style. Your own hand gets a full-width tray at the bottom, since opponents' hands only need a count. Screenshots are in `GALLERY.md`.

### Client
- `TwinSunsBoard` is now a 2×2 table (`TwinSunsSeat` ×4).
  - You sit bottom left, and the others go clockwise in turn order (`SeatPosition`, `SeatsInTurnOrder`).
  - Each seat faces the middle:
    - its leaders (full cards with their text) and base sit beside the middle of the table, with the base on the inner side, so the four bases form the centre;
    - its space and ground arenas are further out;
    - its strip is on the outer edge.
  - The prompt (`BoardPrompt`, taken out of `Board`) and the unclaimed counters sit in a row through the middle.
  - With 3 players, the bottom-right quarter is empty.
- `SeatStrip` holds:
  - the name;
  - "Your turn" / "Their turn" / "Eliminated";
  - counter chips (blue for you, red for opponents);
  - for opponents: resources, credits, hand, deck, and a Discard button that opens their pile and highlights when a card in it can be selected.
- `SeatArena`:
  - one player's units in one arena;
  - units shrink as the arena fills (columns chosen for the arena's shape, sized with container query units), capped at 7.5rem.
- The active seat glows (blue for you, red for opponents). An eliminated seat is greyed out.
- Your tray (`PlayerCardTray`) runs the full width at the bottom, 20% of the screen high.
- Shared pieces, so nothing is copied:
  - `arenaUnits.ts` (`unitsInArena`, `cardsCapturedBy`, also used by `UnitsBoard`);
  - `BoardPrompt` (used by `Board`);
  - `useDiscardPilePopup` (used by `DeckDiscard`; names the player with several opponents);
  - `OngoingEffectsPanel` takes `placement` and `hideWhenEmpty`.
- Removed `TwinSunsOpponentPanels` and `useFocusedOpponent`.
- Reverted the Phase 5 edits to `Board` and `ClaimCounterIndicators`, so the 1v1 board's code is upstream's again apart from `BoardPrompt`.
- `LeaderBaseCard` marks a base with `data-base-uuid`, for tests.
- Tests: `TwinSunsBoard.{player1,player2,spectator}` were rewritten for the table, and `TwinSunsBoard3p.player1` is new.

### Engine
- New render capture `twinSunsBoard3p` (player1, 3 players).

### Checked live (4 browsers)
- Setup, Blast, Plan, the turn glow and counters moving between strips all work on the table layout.
- Nobody could afford a unit in round 1 of the live run, so units at the table are shown from the captured state.

**Verification**
- Client:
  - lint: no errors;
  - `test:run`: **13 files, 50 tests, all pass**;
  - `build`: passes.
- Engine:
  - eslint: clean;
  - `validate-specs`: pass;
  - `capture-states --check`: 7 captures pass.
- Engine code is unchanged since the full run below.

**Next**
1. **Phase 7a: private playtest server** (`ROADMAP.md` 7a.1–7a.3, `HOSTING.md`; planned 2026-12-02). The user sets up the domain, droplet, DNS, firewall and Docker. Claude builds, in order:
   - 7a.1: the self-hosting config and deploy files;
   - 7a.2: nickname-only identity with no accounts;
   - 7a.3: the lobby-first home page without Karabast branding.
2. **Playtest checkpoint**: 4 people in a private lobby on that server. Gather layout feedback.
3. Table polish (do after the playtest, so feedback can steer it):
   - a deployed leader leaves an empty box where it sat;
   - the ongoing-effects panel overlaps the outer corner of an arena;
   - long names are cut short when a strip has several chips;
   - the last-played card and the action timer aren't shown (the empty 3p quarter could hold them);
   - card sizes on very full arenas;
   - portrait and mobile.
4. Items 4–6 of session 6's Next list below (still open).

---

## 2026-12-01 — Session 6: Phase 5 (the 4-player board)

Engine branch: `claude/jolly-edison-2jsz8g`. Client branch: `claude/jolly-edison-2jsz8g` in `forceteki-client` (not yet merged to its `main`).

### Setup
- The environment setup script failed on a one-off 502 from the card API during `get-cards`. The script now retries `get-cards` 3 times and doesn't block the session if it still fails. It is untested until a fresh container is built.
- Merged upstream `main` into both repos.
  - Engine: upstream now checks `create-lobby` and `enter-queue` against a table of allowed format, card pool and best-of combinations (`MatchConfigurations.ts`). Twin Suns is in the lobby table as Unlimited best of one. That replaces our own best-of-one check and our Twin Suns queue refusal. `MatchConfiguration.spec` lists Twin Suns too.
  - Client: one upstream commit, with no conflicts.

### Engine
- `Game.getState` sends `seatOrder` (player ids in seat order) when there are more than 2 players.
- `Player.getStateSummary` sends `isEliminated: true` once a player is out.
- Both fields are left out of a 1v1 state, so the 1v1 captures don't change.
- With more than 2 players, the action window's waiting prompt names the active player: "Waiting for player4 to take an action or pass". The test helpers (`isWaitingForActionWindow`) accept either wording.
- **Fixed three crashes in live multiplayer games** (from reads of a single `.opponent` in engine core):
  - The live run crashed on the first state sent in a lobby with undo requests on. `confirmationRequiredForRollback` now checks every opponent for revealed information.
  - An undo that needs approval now asks every opponent. TSTODO: until then it is refused with a chat message.
  - A player who runs out of time is eliminated, and the game goes on. This uses the same path as conceding (`eliminatePlayerLeavingGame`).
- New spec `test/scenarios/TwinSuns/MultiplayerUndo.spec.ts`.
- New render capture `twinSunsBoard` (player1, player2, spectator). Four players:
  - player1 has just eliminated player2;
  - player3 has claimed Plan;
  - it is player4's turn.

### Client
- `TwinSunsBoard` replaces the opponent tray and board when there are more than 2 players.
  - The panels and board fill the top 82% of the screen. The player's own tray stays at the bottom, as in 1v1.
- `TwinSunsOpponentPanels`: one panel per opponent, left to right in turn order. Each panel shows:
  - the opponent's base, which can be clicked when it is a legal target;
  - their leaders, as art;
  - the counters they hold;
  - their hand, deck, resource and unit counts;
  - "Their turn" with a red glow, "Eliminated" (greyed out), or "Targets" with a yellow glow when they have a card the player can select now and their arenas aren't on the board.
- Clicking a panel shows that opponent's arenas on the board (`useFocusedOpponent`). When an opponent's turn starts, the board switches to them. An eliminated opponent's arenas are never shown.
- `getOpponents(player)` in the game context returns the other players in turn order, from `seatOrder`.
- `Board`, `UnitsBoard` and `ClaimCounterIndicators` take the opponent to show.
  - Upgrades and captured cards are matched across every player.
  - A counter held by an opponent who isn't on the board appears only on that opponent's panel.
  - The initiative goes to the middle when nobody holds it (CR 11.3.4).
- When the game ends:
  - `EliminatedBanner` tells an eliminated player the game goes on until the end of the phase, and has a "Keep watching" button.
  - The end-of-game title says "Shared victory: A and B" for a Twin Suns tie.
  - "Convert to Best of 3" is hidden.
- Development-only `/BoardPreview` page draws the board from a game state in localStorage. `tools/twin-suns-preview.js` uses it to screenshot the captures.
- New render tests `TwinSunsBoard.{player1,player2,spectator}.test.tsx` (7 tests).

### Checked live (4 browsers, `tools/twin-suns-4p.js`)
- Lobby, setup (choosing initiative from a button per player, mulligans, resources) and the action phase all work.
- Claiming Blast hit all three opponents' bases.
- Claiming Plan moved the turn on.
- The panels, the turn glow and the board switching between opponents all work.
- Screenshots are in `GALLERY.md`.
- **Not yet checked live:**
  - attacking a unit or base of an opponent whose arenas aren't on the board (the panel's base can be clicked; the "Targets" glow is unit-tested only);
  - the choose-an-opponent prompt (a button menu, covered by engine specs);
  - a real elimination (shown from the capture instead).

**Verification**
- Engine:
  - `npx eslint --quiet`: clean.
  - `validate-cards` and `validate-specs`: pass.
  - `npm run test-parallel`: **10,920 specs, 0 failures**.
  - `npm run test-parallel-undo`: **9,399 specs, 0 failures**.
  - `capture-states --check`: pass (6 captures).
  - Non-game group: **1,323 specs, 0 failures**.
- Client:
  - `npm run lint`: no errors.
  - `npm run test:run`: **12 files, 48 tests, all pass**, against these states (`npm run states -- --local ../forceteki`).
  - `npm run build`: passes.

**Next**
1. **Phase 5b: the table layout** (see `ROADMAP.md`). After seeing the session 6 board, the user asked for Petranaki's layout: every player's arenas and leaders visible, the bases in the centre, and Karabast's look. We build it now, before the playtest and Phase 6, so the playtest tests the layout we keep and Phase 6's arrows and announcements are built once.
2. **Playtest checkpoint** (the roadmap's end of Phase 5), on the table layout: 4 people in a private lobby.
3. Phase 5 polish found this session (re-check each on the table layout):
   - a deployed leader leaves an empty box in its panel;
   - the last-played card and the action timer aren't shown in Twin Suns (they lived in the 1v1 opponent tray);
   - chat names spectators' players only as Player 1 and Player 2;
   - rematch and "report opponent" assume a single opponent;
   - the public game list doesn't show more than two players.
4. Engine: an undo that needs approval should ask every opponent (TSTODO in `Game.rollbackToSnapshot`). Check the remaining engine-core `.opponent` reads: `PlayPermission`, `TriggerWindowBase`'s 1v1 order, `PlayerOrCardAbility`, `EnumHelpers`.
5. Phase 3 remainder (unchanged from session 5): the 33 `.opponent` card reads, the 18 "each opponent" cards, "any opponent" constant abilities, the Bounty collector choice, and the per-card multiplayer specs.
6. Merge both `claude/jolly-edison-2jsz8g` branches into the forks' `main` once reviewed.

---

## 2026-12-01 — Session 5: Phase 3 (choose an opponent, Bounty, card migration) and Phase 4 started (lobbies)

Branches: `ts/phase3-opponent-choice` (Phase 3) and, on top of it, the Phase 4 lobby commit.

### Phase 3: choose an opponent
- **Mechanism (CR 11.4.2):**
  - `AbilityContext.chosenOpponent` is carried into copies and sub-steps.
  - `context.getOpponent()` returns the only opponent, or the chosen one, and fails loudly if several remain and none was chosen.
  - Abilities opt in with `chooseOpponent: true` (in `Interfaces.ts`). It is automatic when a target is chosen by `RelativePlayer.Opponent` or when an opponent makes the optional choice.
  - `AbilityResolver` has a new `chooseOpponent` step after the requirement check and before the opponent-pass and targeting prompts. The prompt "Choose an opponent for '<title>'" lists each opponent by name, and there is no prompt with one opponent.
  - Before the choice, legality (`CardAbilityStep.hasAnyLegalEffects`) is "true for some opponent".
  - `PlayEventAction`: with several opponents, an event that needs an opponent chosen picks its targets at resolution rather than early.
  - `GameSystem.generatePropertiesFromContext` only works out a default target when none is given. The old version evaluated it every time, which broke "each opponent" targets.
  - `PlayerTargetSystem.defaultTargets`, `TargetResolver.getChoosingPlayer` and the core and game-system reads of `context.player.opponent` now use `context.getOpponent()`.
- **Bounty (7.5.13g):** `BountyAbility` lets only the opponent responsible (from `defeatSource.player`, or the capturing ability's player) collect. TSTODO: when you defeat your own Bounty unit with several opponents, the next opponent in turn order collects, instead of you choosing.
- **Card migration** (script, kept in the session scratchpad as `opponent-codemod.js`):
  - `context.player.opponent` became `context.getOpponent()` on 267 lines in 208 card files.
  - 174 abilities flagged `chooseOpponent: true`.
  - Not flagged:
    - abilities whose text says "each opponent", "opponents" or "each player" (18), so they fail loudly until fixed by hand;
    - constant abilities (19 files: "an opponent" there means *any* opponent, R1);
    - 6 objects that aren't abilities (cost reductions, lasting or delayed effects, gained abilities);
    - 12 files where the read isn't inside a titled ability.
  - Fixed by hand: Tip the Scale (its title's typo "an opponents hand" dodged the script), and No Bargain, Admiral Ozzel and Dooku's Solar Sailer, which now discard from every opponent.
  - Fixed after the first full run: a target's choosing player given as a function (Qui-Gon Jinn, Syril Karn) depends on another target, so it no longer triggers an opponent prompt.
- **New specs:** `ChooseAnOpponent` (Viper Probe Droid in 4p), `EachOpponent` (No Bargain 3p, Tip the Scale 3p) and `MultiplayerBounty` (4p, by attack and by event).
- **Burn-down:**
  - `.opponent` in cards: 300 → **33 lines in 28 files**.
  - `getOpponent()` in cards: 264.
  - `chooseOpponent: true`: 174.
  - Engine core `.opponent`: 12, mostly game-flow single-opponent spots (timers, undo requests, losing the game).

### Phase 4: lobbies for 3–4 players (server side)
- `Lobby`:
  - `maxPlayers` / `minPlayers` come from the format: Twin Suns seats 4 and starts with at least 3.
  - `isFilled` uses `maxPlayers`, and `startGameAsync` refuses to start with fewer than `minPlayers`.
  - Chat permission checks look at every other user.
  - A player who leaves a Twin Suns game is eliminated (`Game.concede`), and the game goes on.
  - The game preview lists `additionalPlayers`.
  - Karabast stats are skipped for Twin Suns (TSTODO).
- `GameServer`: Twin Suns lobbies are allowed but must be best of one. Queueing for Twin Suns is still refused.
- `Game.concede`: in Twin Suns, conceding eliminates the player. Nobody heals for it, and the game ends at the end of the phase.
- New server spec `test/server/gamenode/lobby/TwinSunsLobby.spec.ts`:
  - 4 seats, with a 5th player refused;
  - a 4-player game starts and every client receives a 4-player state;
  - a 2-player lobby can't start;
  - best of three is refused.

**Verification (all green)**
- `npx eslint --quiet`: clean.
- `validate-cards` and `validate-specs`: pass.
- `npm run test-parallel`: **10,797 specs, 0 failures**.
- `npm run test-parallel-undo`: **9,393 specs, 0 failures**.
- `capture-states --check`: pass.
- Non-game (server) group: **1,210 specs, 0 failures**, including the 4 new `TwinSunsLobby` specs.

### Phase 4: client (`forceteki-client`, merged to its `main`)
- A Twin Suns option in Create Lobby (Unlimited, best of one), with its format description. Twin Suns can't be queued for.
- `getFormatPlayerCount(format)` in `_constants/constants.ts`.
- The lobby Players panel has one row per opponent seat (up to 3), with "Waiting for player..." placeholders. 1v1 is unchanged.
- Ready and start: every other player must be ready and there must be enough players. Twin Suns lobbies say "All players ready".
- The board shows the Initiative/Plan/Blast counter area for Twin Suns.
- Client lint: no new errors. Client tests: 9 files, 41 tests, all pass (`npm run states -- --local ../forceteki`).
- **End to end (Playwright, 4 browsers):** a Twin Suns lobby was created with a test deck, three players joined and loaded test decks, all four readied, the owner started, and all four reached `/GameBoard`. Screenshots are in `GALLERY.md`.
- **Phase 4 is done**, except the public game list showing more than two players (`additionalPlayers` is sent, but the client doesn't show it yet).

**Next**
1. **Phase 5: the 4-player board** (`TwinSunsBoard`). Today every player sees the 1v1 layout with only one opponent (see the gallery).
   - Start from `src/app/GameBoard/page.tsx`, `Game.context.tsx` (`getOpponent` becomes `getOpponents`), `Board.tsx`, `UnitsBoard.tsx`, `ClaimCounterIndicators.tsx` and `BoardLeaders.tsx`.
   - Add a "choose an opponent" prompt. It's a plain button menu, so it should already work, but check it.
   - Add elimination and shared-victory screens.
2. Phase 3 remainder, alongside Phase 5:
   - the 33 remaining `.opponent` card reads and the 18 "each opponent" cards;
   - "any opponent" conditions in constant abilities;
   - a choice of collector when you defeat your own Bounty unit;
   - per-card multiplayer specs from `../twin-suns/card-test-needs/`.

---

## 2026-12-01 — Session 4: Phase 3 started (stopped about a quarter of the way in)

Branch `ts/phase3-choose-opponent`. The session was cut short on purpose to stay inside the user's session window.

**Done**
- "Choose a player" prompts (`PlayerTargetResolver`, cards with `mode: TargetMode.Player` / `MultiplePlayers`) now offer the player and **each opponent**. 1v1 labels are unchanged ("You" / "Opponent", "You discard" / "Opponent discards"). With several opponents each one is named: "Opponent: player3", "Opponent discards: player3".
- Fixed a bug that Phase 1's "enemy = any opponent" change caused in `DiscardCardsFromHandSystem`. When a chosen opponent picks cards to discard, the selector also offered other opponents' hand cards. It now requires the discarding player's own cards.
- New `test/scenarios/TwinSuns/ChooseAPlayer.spec.ts` (3 tests):
  - Mission Briefing in a 4p game: choosing any opponent, or yourself;
  - Pillage in a 3p game: the chosen opponent discards only from their own hand.

**Audit: "You/Opponent" round trips** (a real player turned into Self/Opponent and back)
- `SelectCardSystem`, `ChooseNumberSystem` and `SelectChoiceSystem` use it in `hasTargetsChosenByPlayer`. In multiplayer every opponent matches; this only affects whether "an opponent makes a choice" bookkeeping runs, and it is safe.
- `AllCardsForPlayerLastingEffectSystem` goes through `asConcretePlayer`, which fails loudly with several opponents, so nothing is silently wrong. It gets fixed with the choose-an-opponent work.
- `IndirectDamageToPlayerSystem` decides who assigns the damage. Check it during the card sweep, since indirect damage needs its own multiplayer tests.

**Verification:** lint clean; `test-parallel` **10,792 specs, 0 failures**; `test-parallel-undo` **9,388 specs, 0 failures**.

**Next (the rest of Phase 3)**
1. **Choose an opponent** for "exactly one opponent" effects. Design: when an ability needs a single opponent and there are several, prompt its controller once and store the choice on the ability context (VOCAB-2: in `context`, not as a new callback argument). Then route these through it:
   - `TargetResolver.getChoosingPlayer` (`choosingPlayer: Opponent`);
   - `PlayerTargetSystem.defaultTargets`;
   - `EnumHelpers.asConcretePlayer`;
   - `PlayPermission`;
   - `AbilityResolver`'s `playerChoosingOptional`;
   - `canBeTriggeredBy` in `CardAbilityStep` and `PlayerOrCardAbility`;
   - `OngoingAllCardsForPlayerEffect`.
2. Bounty: the opponent who defeated or captured the unit collects it (7.5.13g).
3. The card sweep, set by set (`../twin-suns/card-test-needs/`).

---

## 2026-12-01 — Session 3: Phase 2 (elimination, game end, trigger order)

Branch `ts/phase2-game-flow`. We received CR v9.0 from the user and checked it (see `RULES.md`); §11–12 are unchanged. We also started a screenshot gallery (`GALLERY.md`); this phase is engine-only, so it adds no new screenshots.

**Engine**
- `core/GameFormats.ts`: new `formatUsesElimination` (Twin Suns). Faux Suns 1v1 keeps the normal win check.
- Elimination (`Game.checkEliminations` / `eliminatePlayer`), CR 11.3:
  - `Player.isEliminated` is snapshotted state.
  - Cards the player owns are moved out of the game directly, with no defeat or leaves-play events (11.3.1a). This covers units and leaders anywhere, their upgrades on others' units, and their resources, including resources in other players' resource zones.
  - Other players' cards in the eliminated player's play area go to their owners' discard piles; tokens are set aside.
  - Captured units held by a removed unit return to their owners, exhausted.
  - The eliminated player's waiting triggers are dropped (`TriggerWindowBase`).
  - Eliminated players are left out of `opponents`, turn order and the pass check. `CardTargetSystem` and `PlayerTargetSystem` refuse them and their base.
  - The base stays in its zone at 0 HP.
- `Card.ts` lets a leader go to "outside the game" only when its owner is eliminated.
- The initiative counter returns to the centre if its holder is eliminated during the action phase (11.3.4).
- Heal 5 (12.6.2): `Damage.lastDamagedBy` records the player behind the latest damage to a card. That player heals 5 after the elimination resolves, unless they eliminated themself or were also eliminated.
- Game end (12.7):
  - `state.gameEndsAtEndOfPhase` is set by the first elimination. `Phase.endPhase` queues `checkTwinSunsGameEndAtEndOfPhase` after the end-of-phase window, so end-of-phase triggers and "this phase" expiries happen first.
  - The remaining player with the most base HP left wins. Ties log "… share the victory" (1v1 still says "draw").
  - The game ends at once if fewer than 2 players remain.
- Trigger order with 3+ players: the active player picks the next player to resolve all their triggers, one at a time, until one player remains. This extends 7.6.10; 1v1 keeps its You/Opponent prompt.

**Deliberately not done**
- Strictly clockwise mulligans (11.2.1). The initiative player decides first, then the others decide at the same time. The only difference is that later players can't see earlier players' choices. Refine if playtesting shows it matters.
- Another player's *leader* upgrade on a unit that leaves through elimination (TSTODO in `eliminatePlayer`). Leaders can't go to a discard pile; this is rare.

**New specs (all pass)**
- `test/scenarios/TwinSuns/Elimination.spec.ts` (6 tests):
  - cards removed or returned to their owners;
  - a borrowed upgrade removed, so the unit's stats revert;
  - heal 5;
  - the eliminated player skipped and no longer attackable;
  - the game ending at the end of the phase, highest HP winning;
  - the initiative returning to the centre;
  - tied players sharing the victory.
- `test/scenarios/TwinSuns/MultiplayerTriggerOrder.spec.ts`: three players' When Defeated triggers resolve in the order the active player picks.

**Verification (all CI gates green)**
- Lint, `validate-cards`, `validate-specs`: pass.
- `npm run test-parallel`: **10,789 specs, 0 failures** (1v1 unchanged, plus 7 new).
- `npm run test-parallel-undo`: the first run had 6 failures. Every one was in the new elimination specs, which set base damage after setup, so the undo replay started from undamaged bases. The damage moved into the setup options, and the Twin Suns scenarios now pass in undo mode (47 runs, 0 failures).
- `npm run capture-states -- --check`: pass.

**Lesson for writing specs:** put every piece of board state in the `setupTestAsync` options, never in a `beforeEach` after setup. Undo mode rewinds to the snapshot taken at the end of setup.

**Next: Phase 3 (choose an opponent, then the card sweep)**
1. CHOICE: a "choose an opponent" prompt, plus helpers for "each opponent" and "an opponent". Use it for:
   - `TargetResolver.getChoosingPlayer` (opponent-chosen targets);
   - `PlayerTargetResolver` (You/Opponent player choices);
   - `PlayerTargetSystem`'s default target;
   - `EnumHelpers.asConcretePlayer`;
   - `PlayPermission`;
   - `canBeTriggeredBy` in `CardAbilityStep` and `PlayerOrCardAbility`.
2. Bounty in multiplayer: the opponent who defeated or captured the unit collects it (7.5.13g).
3. Then the card sweep, set by set, using upstream's `card-test-needs/` lists.

---

## 2026-12-01 — Session 2: Phase 1 (player model, N-player action phase, 4-player tests)

Branch `ts/phase1-player-model`. We followed the upstream multiple-opponents plan (`../twin-suns/multiple-opponents/multiple-opponents-plan.md`) and took its recommended answer to each open decision. Since we're independent, these are our calls:
- **MODEL-1:** eliminated players will stay in `getPlayers()`, and `opponents` and turn order will skip them (Phase 2).
- **MODEL-2:** a real `SwuGameFormat.TwinSuns` (`'twinSuns'`) seats 3–4 players, set in `core/GameFormats.ts` (`getFormatPlayerCount`). Every other format seats 2. Faux Suns and Twin Suns share the counter rules through `formatUsesClaimCounters`. Twin Suns lobbies and queueing are refused by `GameServer` (TSTODO) until Phase 4, so the format is test-only for now.
- **MODEL-3:** `Player.opponent` is now a deprecated getter that **fails loudly** unless there is exactly one opponent. `getSingleOpponent()` is the explicit form.
- **MODEL-4:** `Player.teamId` is fixed at creation, one team per player. `opponents` and `isOpponentOf` derive from it, and spectators are nobody's opponent.

**Engine**
- `Game`: a fixed seat order (the order players are given).
  - `getPlayers()` returns players in seat order.
  - New `getPlayersInTurnOrder(first)` and `getNextPlayerInTurnOrder`.
  - `getPlayersInInitiativeOrder` now follows real turn order.
- `getOtherPlayer` matches by identity and asserts there are at most 2 players.
- `rotateActivePlayer`: hands the turn to the next player clockwise who hasn't passed for the phase.
- Passing: `Game.actionPhasePassStreak` (snapshotted state) replaces the `prevActionPhasePlayerPassed` boolean. The phase ends when every player still in the phase has passed in an unbroken run (11.2.4). Claiming a counter counts as a pass (12.5.3).
- Blast hits every opponent's base (12.5.2a).
- The setup initiative prompt offers each opponent by name when there are several. 1v1 is unchanged.
- Generalized "filter" reads of `.opponent`. Each gives the same 1v1 result:
  - card selection (`BaseCardSelector`: enemy cards from every opponent);
  - the opponent check for `canBeTriggeredBy` (`CardAbility`, `TriggeredAbility`, `OngoingPlayerEffect`);
  - `AbilityResolver`'s "an opponent chooses targets" checks;
  - prompt highlight clearing;
  - `InitiativePlayerFirstPrompt`;
  - hidden-zone checks in `OngoingEffectEngine`;
  - `Card.isHiddenForPlayer`.

**Test harness**
- `setupTestAsync({ player3, player4 })` rebuilds the game with 3–4 seats in the `twinSuns` format. The context gets:
  - `player3` / `player4`, `player3Object`, `p3Base`, `p3Leader`, `p3SecondLeader` (and the same for player 4);
  - `allPlayers` in seat order.
- Default leaders and bases for players 3–4: Iden Versio with Jedha City, and Sabine Wren with Echo Base.
- Cross-player setup can name the owner, e.g. `{ card: 'wampa', owner: 'player3' }` in player1's arena. A captured unit with no owner needs one when there are several opponents.
- `GameFlowWrapper`, `GameStateBuilder` and `DeckBuilder` loop over all players. The unresolved-prompt check and the prompt dumps on test failures cover every player.

**New specs (all pass)**
- `test/scenarios/TwinSuns/MultiplayerTurnOrder.spec.ts` (10 tests):
  - 4p seating and opponents;
  - the loud failure of `.opponent`;
  - clockwise turns;
  - counters with Pass disabled;
  - Blast on 3 bases;
  - claimed players skipped;
  - the last player acting after 3 claims, then passing to end the phase;
  - next round starting with the initiative claimer;
  - 3p seating, and the third counter ending the phase.
- `test/scenarios/TwinSuns/MultiplayerAttack.spec.ts` (2 tests):
  - attacking any opponent's unit or base;
  - Sentinel protecting only its controller (11.4.4);
  - attacking a third player's unit.

**Burn-down (single-opponent reads left)**
- Engine core: 19.
- `gameSystems/`: 21.
- Cards: 300 lines of `.opponent` in 232 files, plus 333 lines of `RelativePlayer.Opponent`.

Every one of these fails loudly in a 3–4 player test. The core ones left are "exactly one player" cases that need a **choose an opponent** prompt:
- `TargetResolver.getChoosingPlayer`, `PlayerTargetResolver`'s You/Opponent choices, `PlayerTargetSystem`'s default target, `EnumHelpers.asConcretePlayer`;
- `PlayPermission`, `canBeTriggeredBy` in `CardAbilityStep` / `PlayerOrCardAbility`;
- `TriggerWindowBase`'s "which player resolves triggers first";
- game-end and timer handling in `Game` (Phase 2).

**Verification (all CI gates green)**
- `npx eslint --quiet`: clean.
- `validate-cards` and `validate-specs`: pass.
- `npm run test-parallel`: **10,782 specs, 0 failures**. That is the baseline 10,770 plus 12 new, so 1v1 is unchanged.
- `npm run test-parallel-undo`: **9,378 specs, 0 failures**, so 4-player games survive snapshot rollback.
- `npm run capture-states -- --check`: pass. The state sent to the client is unchanged.

**Open items**
- ~~Get CR v9.0~~ Done: the user supplied it (dated 10/9/26). §11–12 are unchanged from v8.0. v9.0 adds 7.1.4a (choices by several players about hidden or open information) and 1.5.2e (exchange control); both are in `RULES.md`. The PDF is kept outside the repo, at `/home/user/rules/` in the session container, and isn't committed.

**Next: Phase 2 (Twin Suns game flow)**
- Elimination (11.3), heal 5 (12.6.2), game end and shared wins (12.7).
- Clockwise mulligan (11.2.1).
- Trigger order with several players (`TriggerWindowBase`).
- A "choose an opponent" prompt (the CHOICE workstream), which unblocks most of the card sweep.

---

## 2026-12-01 — Session 1: planning and Phase 0 setup

**Done**
- Researched both simulators.
  - Petranaki's public repo is a 2-player PHP engine with no Twin Suns code. Its live Twin Suns runs on unpublished code, so we use it only as a UX reference.
  - Karabast already has 1v1 "Faux Suns" behind a feature flag, plus upstream plan PR #3226 and research PR #3222.
- The user chose: fork Karabast and run it independently. Priority is 4p, then 3p, then 2v2. The audience is the user and friends.
- Created the cloud environment `swu-twin-suns`. Its allowed hosts are the FFG card API and CDN, starwarsunlimited.com, Karabast's S3 image bucket, and swudb.com.
- Cloned `forceteki` and `forceteki-client`, installed Node 26.12.1, ran `npm install` and `get-cards` (2,560 cards).
- Downloaded CR v8.0. Wrote `RULES.md` from §11–12, which answers the plan's questions Q1–Q5.
- Brought upstream planning docs into branch `ts/phase0-setup`:
  - `long-term-project-docs/twin-suns/` (rulings, the per-set card list of tests needed, open questions)
  - `multiple-opponents/` (the N-opponent engine plan)
- Confirmed these already match CR v8.0: Faux Suns pass and counter rules (12.5.3–12.6.1b), deck validation (12.2), and two leaders (12.3).

**Baseline (upstream main @ clone time)**
- `npm run test-parallel` on Node 26.12.1: **10,770 specs, 0 failures, 67 pending, 83 s**. Any later failure is ours.
- Local stack: engine `npm run dev` (:9500) plus client `npm run dev` (:3000). Two Playwright browser contexts clicked **Queue With Test Deck** and both reached `/GameBoard`, so a 1v1 game starts end to end.
- Saved an environment setup script on `swu-twin-suns` (Node 26, `npm install` for both repos, `get-cards`). It has not yet been tested on a fresh container.

**Repos**
- Forks: `birish03/forceteki` and `birish03/forceteki-client`. The Claude GitHub App is installed, so pushes work.
- In each clone, `origin` is the fork and `upstream` is SWU-Karabast.
- Phase 0 docs are merged into the fork's `main` (fast-forward). Work goes on `ts/<phase>-<topic>` branches that merge into `main`.

**Faux Suns smoke test (passed)**
- With no database (local dev), feature flags default to on, so **Faux Suns** shows in the Create Lobby format list. On karabast.net it is hidden behind the `fauxSunsAccess` flag.
- `tools/faux-suns-smoke.js` drives two anonymous browsers. It creates a Faux Suns lobby with test decks, joins and readies, then plays the initiative choice, mulligan and resourcing.
- In the action phase:
  - Pass is disabled while counters are available (12.6.1a).
  - The Claim menu offers Initiative, Plan and Blast.
  - Claiming Blast dealt 1 damage to the opponent's base, and the log reads "claims the Blast counter and passes" (12.5.2a, 12.5.3).

**Phase 0: complete.**

**Next: Phase 1, step 1.** read `long-term-project-docs/twin-suns/multiple-opponents/multiple-opponents-plan.md` in full and begin its Phase 1 player model (`Player.opponents`, asserting `.opponent` getter, seat order).
