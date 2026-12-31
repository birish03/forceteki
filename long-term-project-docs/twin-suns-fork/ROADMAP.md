# Twin Suns Simulator — Project Plan

## Context
Two Star Wars: Unlimited simulators exist:
- **Karabast** is polished and accurate, but 2-player only.
- **Petranaki** has a working Twin Suns mode (3–4 players, bots), but it is clunky and often breaks rules.

Goal: a Twin Suns simulator (4p first, then 3p, then 2v2) with Karabast-level rules accuracy and presentation, and actions shown prominently. Audience: the user and friends (private hosting, invite links).

### What research found (2026-12-01)
- **Petranaki public repo** (`SWU-Petranaki/SWUOnline`, GPL-3.0, last commit Oct 2025)
  - PHP 8 with flat-file game state and long-polling, adapted from the Talishar (Flesh and Blood) engine.
  - Card logic lives in giant `switch($cardID)` blocks: `CoreLogic.php` (~9k lines), `AllyAbilities.php`.
  - About 256 hard-coded `$otherPlayer = $p == 1 ? 2 : 1` assumptions and 755 "THEIR" zone references.
  - No Twin Suns code. The live Twin Suns runs on an unpublished engine (`petranaki.net/TCGEngine/...`).
  - **Use it only as a UX reference** (how a 4-seat board, bots and counters look). Copy no code: it is GPL, and we'll be MIT-based.
- **Karabast** (`SWU-Karabast`, MIT, very active)
  - `forceteki` engine: TypeScript, socket.io.
    - One class per card, ~2,145 cards.
    - Jasmine tests: ~2,122 card specs, ~10k test cases, plus an undo-mode test run.
  - `forceteki-client`: Next.js 14, React 18, MUI 7.
  - Already merged: **"Faux Suns"** (1v1 Twin Suns) behind the `fauxSunsAccess` flag. It includes two leaders per player (`getAllDeckLeaders`/`getSingleLeader`), `ClaimCounterSystem` (Initiative/Plan/Blast), Twin Suns deck validation, and `test/scenarios/TwinSuns/`.
  - Open PR #3226: a 1,164-line plan to replace the single `player.opponent` with a list of opponents (`long-term-project-docs/twin-suns/multiple-opponents/`). Its progress doc says "No workstream has started."
  - Open PR #3222: rulings R1–R57 and a list of 545 cards that need multiplayer tests.
  - Hard 2-player assumptions:
    - `Game.ts:556` asserts exactly 2 players.
    - `Player.opponent` (`Player.ts:98,781`) and `Game.getOtherPlayer`.
    - `rotateActivePlayer`, `ActionWindow`, `SetupPhase`.
    - Lobby `users.length === 2` checks.
    - Test harness `player1`/`player2`.
    - Client `getOpponent` plus a top/bottom board layout.
    - About 600 `.opponent` / `RelativePlayer.Opponent` call sites in card files.

**Decision (user): fork Karabast and run it independently.** We keep merging upstream `main` regularly to pick up new cards and fixes. Our changes stay contained (new files and narrow hooks) so those merges remain cheap.

## Open questions (resolve as we go; record answers in `docs/twin-suns/RULES.md`)
1. **Rules text:** we need Comprehensive Rules **v8.0 §11 (Multiplayer) and §12 (Twin Suns)**. The session network blocks `starwarsunlimited.com`, so either the user uploads the PDF, or we allow `cdn.starwarsunlimited.com` in the environment.
2. **Passing:** when can a player pass, how does taking a counter interact with passing, and what ends the action phase with 3–4 players? (Sources conflict; the "Initiating Phase 2" update may have changed this.)
3. **Game end:** does the game end at the end of the phase or the round after the first elimination? Confirm heal 5, most base HP wins, and that ties share the win.
4. **Eliminated player's cards:** what happens to units they control but don't own, captured cards, upgrades on others' units, and lasting effects they created?
5. **Wording:** how "an opponent", "each opponent", "the defending player" and Bounty resolve; which opponent you may attack (any opponent?); Plot and other recent keywords.
6. **Ban list:** Twin Suns suspended cards, if any.
7. **Hosting (Phase 7):** VPS vs. a free tier; domain; sign-in method (next-auth with Discord or Google). *Answered 2026-12-02:* a DigitalOcean droplet with our own domain, and no sign-in at all (nicknames); see Phase 7a.
8. **Upstream:** whether to share our work with Karabast maintainers later. Optional, since we're independent, but cheap if our code mirrors their PR #3226 design.
9. **Petranaki UX reference:** screenshots or recordings of a 4p Petranaki game, so the user can mark what they like and dislike.

## What the user needs to provide
- GitHub: forks of `SWU-Karabast/forceteki` and `SWU-Karabast/forceteki-client` under the user's account, added to future sessions with push access.
- The CR v8.0 PDF (upload) or permission to allow its host.
- Feedback at playtest checkpoints (end of Phases 2, 5 and 6), ideally 4 people.
- A hosting account and domain (Phase 7a, in progress on the user's side): droplet, DNS, firewall, Docker. See `HOSTING.md`.

## Working across sessions
Containers are ephemeral, so **all project memory lives in the engine fork**:
- `docs/twin-suns/ROADMAP.md`: this plan, with checkboxes per phase.
- `docs/twin-suns/PROGRESS.md`: a dated log with what's done, the next task, blockers and decisions.
- `docs/twin-suns/RULES.md`: our rules spec with CR citations and the answers to the open questions. Every engine change cites a rule ID here.

Each session:
1. Read `PROGRESS.md`.
2. Pick the next unchecked item.
3. Work on branch `ts/<phase>-<topic>`.
4. Run tests.
5. Commit and push.
6. Update `PROGRESS.md`.

Early on, save a setup script on the cloud environment (Node 26 for the engine, Node 22 for the client, `npm install`, `npm run get-cards`) so every session starts ready. Merge upstream `main` at the start of each phase.

## Phases

### Phase 0 — Setup and rules baseline (session 1)
- Fork both repos, clone, run engine plus client locally, and run the full `npm test` to get a green baseline.
- Pull in upstream PRs #3226 (plan) and #3222 (rulings and card list) as our starting design docs.
- Write `RULES.md` from CR §11–12 and answer Q1–Q6.
- Add the three tracking docs and the environment setup script.

### Phase 1 — Engine player model (N players)
Follow PR #3226's design:
- `Player.opponents: Player[]`.
- The `.opponent` getter asserts there is exactly one opponent, and `getSingleOpponent()` is the explicit replacement. Every hidden 2-player assumption then fails loudly in tests instead of silently picking the wrong player.
- Seat order (clockwise) on `Game`.
- `getPlayersInInitiativeOrder` uses seat order.
- Remove the `assertArraySize(players, 2)` assert in `Game.ts`.
- `teamId` on `Player` for 2v2 later.
- Generic "choose a player" prompts, and `RelativePlayer` options for each opponent / an opponent.
- Test harness: `player1..player4` in `test/helpers/IntegrationHelper.js` plus `setupTestAsync({ player3, player4 })`.
- **Exit:** all existing ~10k tests are still green, and a 4-player game can be set up in tests.

### Phase 2 — Twin Suns game flow (engine)
Reuse the Faux Suns code (`ClaimCounterSystem`, `SwuGameFormat.FauxSuns`, Twin Suns deck validation) and add:
- Clockwise mulligan and setup.
- Action-phase rotation by seat, skipping eliminated players.
- Passing and counter rules per `RULES.md`.
- Blast hits each opponent's base.
- Regroup for N players.
- Attack-target choice among opponents.
- Elimination: leaving play, initiative returning to the pool, lasting effects persisting, control and capture cleanup.
- Game end: heal 5, end at the end of the phase, highest base HP wins, ties share the win.
- New format `SwuGameFormat.TwinSuns`.
- Tests in `test/scenarios/TwinSuns/` for every rule in `RULES.md`.
- **Exit:** a full 4-player game runs end-to-end in tests and with a minimal client hack.

### Phase 3 — Card sweep (the bulk of the work; several sessions)
- Use PR #3222's 545-card list. Group cards by pattern: "an opponent" (choose), "each opponent", defender-relative, Bounty, hidden information (look at hand), control change, capture, "the player with the most…" comparisons.
- Make mechanical changes with codemods; fix the rest by hand.
- For each card: a 3–4 player spec next to the existing spec.
- Track progress per set in `PROGRESS.md`.
- **Exit:** every card on the list has a multiplayer spec and passes.

### Phase 4 — Server and lobby
- `Lobby.ts`: 3–4 seats, private invite link, ready-up, seat order, reconnect.
- Spectators.
- Twin Suns deck import (swudb links and JSON, as Karabast does now).
- Replace the "the opponent" lookups in chat, reports and stats.
- Remove matchmaking for Twin Suns (private games only).

### Phase 5 — Client board for 4 players
- New `TwinSunsBoard` layout instead of editing the 1v1 `GameBoard/page.tsx`:
  - Your board full-size at the bottom.
  - Three opponents in compact panels (left, top, right) showing base HP, leaders, counters, hand and deck counts, and arena summaries.
  - Click a panel to expand that opponent's full arenas.
- Generalise `getOpponent` (`Game.context.tsx:577`) into `getOpponents`.
- Reuse the existing pieces: `UnitsBoard`, `BoardLeaders`, `ClaimCounterIndicators`, `PlayerHand`, `Resources`.
- Clear UI for choosing which player to target or attack.
- Turn indicator by seat; elimination and game-over screens.
- **Status:** built in session 6 as opponent panels plus one focused opponent. The table layout below replaces it (user decision, 2026-12-01).
- **Status, 2026-12-02:** done apart from the playtest, which waits for the Phase 7a server.
  - The table layout (5b) is built.
  - Attacks across the table and the choose-an-opponent prompt have control tests.
  - No card or engine path reads a single opponent outside 1v1-only code.

### Phase 5b — Table layout (decided 2026-12-01, before the playtest and Phase 6) — built in session 6
Change from the sketch below, by user request: your hand gets a full-width tray at the bottom of the screen. The bottom-right opponent's strip moves to the bottom edge of their own quarter.

The user wants Petranaki's 4-player *layout*, with Karabast's look: every player's arenas visible at once, both of each player's leaders with their text, and the four bases together in the centre. Nothing is hidden behind a click.

```
+----------------------------------+----------------------------------+
| P2 strip: name, counters, R, hand, deck, discard | P3 strip (mirrored)   |
| [ P2 space ]      [ P2 ground ]  | [ P3 space ]      [ P3 ground ]  |
| [leader][leader]  [  P2 base  ]  | [  P3 base  ]  [leader][leader]  |
|------------------------------ prompt ------------------------------|
| [leader][leader]  [  P1 base  ]  | [  P4 base  ]  [leader][leader]  |
| [ P1 space ]      [ P1 ground ]  | [ P4 space ]      [ P4 ground ]  |
| P1 tray: hand, resources, actions | P4 strip: name, counters, R, ... |
+----------------------------------+----------------------------------+
```
- Seats go clockwise from you: you bottom-left, then top-left, top-right, bottom-right, so turns move around the table.
- Each quadrant faces the centre: its bases and leaders sit next to the middle line, and its arenas toward the outer edge. Every player has space on the left and ground on the right, the same as 1v1.
- Your hand, resources and action buttons fill your half of the bottom row. The opponent bottom-right has a slim strip there.
- Reuse what we have: `getOpponents`/`seatOrder`, `UnitsBoard` (one player's arena), `BoardLeaders` (full leaders), `LeaderBaseCard`, the claim-counter logic for each player, `EliminatedBanner`, the shared-victory title, `/BoardPreview` and both browser scripts.
- Drop `TwinSunsOpponentPanels` and `useFocusedOpponent`: the "Targets" glow and the auto-switching are no longer needed.
- Risks to settle while building:
  - **Space:** a quadrant is about 580×480 px at 1440×1000 with chat open, so cards in play must be smaller than 1v1's, and a crowded arena needs to shrink or overlap its cards.
  - **Leader text:** two landscape leaders per player in the middle rows is tight, and the text will be small (hover still previews the full card).
- Later polish (Phase 6 or 8), not 5b: three players (the empty quadrant could hold the last-played card), portrait and mobile, card-size tuning for big boards.
- **Exit:** the `twinSunsBoard` render tests and the 4-browser run pass on the table layout, and screenshots are in `GALLERY.md`. Then comes the Phase 5 playtest.

### Phase 6 — Clarity and animations — slow mode in beta (2026-12-12)
Back on the table once Hard bots arrived: their combos (a leader, two attacks and their triggers) happen in about a second.
Built on 2026-12-12 as a beta (`PROGRESS.md`, session 18; pictures in `GALLERY.md`):
- **Slow mode, a lobby setting** of a private Twin Suns lobby: only the host changes it, in the lobby or during a game. While
  on, the bots wait before each click (1 s by default) and longer after one that dealt damage (0.75 s more), and every
  player's board shows its parts, each on its own switch for the beta:
  - **Bot's clicks:** each card a bot clicks, lit in its seat's colour and tagged Using, Attacker, Defender or Target.
  - **Numbers & marks:** the damage dealt floats up, "Defeated" too, and a dashed outline marks what the last action changed.
  - **In order:** what resolved in separate steps is shown a step at a time (600 ms apart); a defeated unit keeps its place
    until its step.
- **Arrows, each player's own choice** in the new Accessibility tab of the settings: an attack's arrow, and a dashed one from
  a card whose ability dealt damage to what it damaged.
- Left out, at the user's choice: a spotlight on the card being used (hovering already shows it), a banner describing the
  action, a recap, and holding the bots until a player clicks on.
- **Next:** the group plays with it and tunes the waits; then the parts that stay become one Slow mode switch.

The rest of Phase 6 below is still on the back burner (user, 2026-12-04): the group is happy with the table as it is.
- Action announcements ("P2 attacks P4's base with X").
- Attack arrows between panels.
- Trigger and resolution banner; highlighted cards changed by the last action.
- Readable game log with player colours.
- Build on upstream's `feat/animation-system` branches if they have landed, otherwise our own CSS/Framer layer.
- **Fully reversible (user decision, 2026-12-02).** If a feature turns out to be too much, it must come out cleanly:
  - **Additive only.** Each feature is its own component, in its own folder (`Gameboard/TwinSunsBoard/clarity/`). The existing board, log and prompts are not rewritten. They gain at most one mount point per feature.
  - **Engine changes are additive too.** A feature that needs data from the engine (for example a "last actions" feed) gets new, optional fields in the game state. Nothing existing changes shape, so the client works with or without them.
  - **A switch per feature,** in the client's preferences: announcements, attack arrows, highlights and the coloured log. Each player can turn one off for themselves. One server-wide switch (`NEXT_PUBLIC_TWIN_SUNS_CLARITY=off`) hides them all at the next deploy.
  - **One feature per commit series,** never mixed with other work, so `git revert` of that series removes it entirely.
  - Spectators and captures: render captures are taken with the features off, so turning one off never changes the captured boards. Features needing new state get their own capture.

### Phase 6b — Quality of life: sleeves, table backgrounds, alt arts (added 2026-12-02, user wishes)
Not rules work, so it can go alongside Phase 6, after the playtests settle what's most needed.

**1. Card backs ("sleeves") and table backgrounds — done 2026-12-03** (see `PROGRESS.md` for what was built). Karabast has both as "cosmetics":
- How Karabast does it:
  - the catalogue is a list in the database (`CosmeticsService`), each entry with a title and a type (`cardback`, `background`, `playmat`);
  - the images sit in Karabast's own storage bucket;
  - only signed-in players can pick one, and the choice is saved with the account;
  - the repo's local test list has about 22 card backs, 16 backgrounds and 9 playmats. Playmats are switched off in the client.
- What we need, since we have no accounts:
  - **Catalogue:** load a list into our DynamoDB Local at deploy, from a manifest file in `selfhost/`.
  - **Choosing:** unlock the client's existing cosmetics tab for self-hosted players. The choice is kept in the browser and sent with the nickname. The engine checks it against the catalogue, as it does for the nickname.
  - **Images:** two options:
    - **a. Karabast's:** point at Karabast's public URLs. That's quick, but it hotlinks their bucket. Many of their card backs are sponsor or community designs (stores, podcasts), so ask the Karabast maintainers first.
    - **b. Our own — chosen by the user (2026-12-02).** The user uploads PNGs to `selfhost/cosmetics/cardbacks/` and `selfhost/cosmetics/backgrounds/` in the engine repo. The file name is the title, and the sizes are in the folder's README: card backs 718 × 1000, backgrounds 2880 × 1800, the same as Karabast's defaults. The deploy converts them to WebP, Caddy serves them, and the manifest is built from the folder. Karabast's default card back and background stay available.
- Size: small, about a session. It mostly reuses Karabast's own cosmetics code.
- As built:
  - `deploy.sh` converts the folder with `selfhost/cosmetics-tool/` and writes the catalogue, which the stack's database step loads.
  - A player chooses from the home page or from the game's Preferences, and a change made during a game reaches the whole table at once (the `setCosmetics` lobby command).
  - Twin Suns opponents' strips show their card back on the hand and deck counts, because the 4-player board has no face-down hand across the table as 1v1 has.
- **Your own image — done 2026-12-03.** On a self-hosted server, a player can upload their own card back and background. The browser resizes the image and keeps it; it's never sent to the server, and only that player sees it. The others see the default card back. The user ruled out hosting uploads.

**1b. House rules — done 2026-12-03** (user wishes from the first playtest). The host of a private lobby can add extra HP to every base, and in Twin Suns and Faux Suns the Credit and Restore counters (each on its own). Rules in `RULES.md`, "House rules".

**2. Alt arts (Hyperspace, Showcase, Prestige, Serialized, …).** You play with your fancy versions, like at the table:
- What exists today:
  - the official card data has every variant, each pointing at its original card, with its own art;
  - but Karabast's card download (`scripts/fetchdata.js`, "just filter out variants for now") and its image pipeline (`images-scripts/process_cards.py`) both skip variants;
  - so Karabast's image bucket only has the original printings.
- Plan:
  1. **Variant map.** A script of our own (kept apart from `fetchdata.js`, for cheap upstream merges) writes, for each original card, its variants: the variant type, set, number and art link.
     - **Done 2026-12-04:** `selfhost/card-art-tool/build-variant-map.js`, spec `test/server/scripts/CardArtVariantMap.spec.ts`. Findings are in `PROGRESS.md`. In short: 3,546 alt arts (plus 357 back sides) for 2,448 cards; about 190 MB once converted.
  2. **Our own card-image storage, for the alt arts only.** The standard art stays on Karabast's public `karabast-data` bucket, which is what we use today; mirroring that too remains a Phase 7 item. This brings Phase 7's "own card-image storage" forward. Run the image pipeline over the variants: full card plus the cropped in-play image, in our sizes. Full-art variants may need their own crop for the in-play view.
     - **Hosted on the droplet, served by Caddy** (user decision, 2026-12-04), as the card backs are, rather than in DigitalOcean Spaces. The droplet has 50 GB; the converted images take about 190 MB, plus about 650 MB if the downloaded originals are kept so a size change needs no new download.
     - **Done 2026-12-04:** `selfhost/card-art-tool/build-card-art.js` (with `card-art-layout.js`, spec `test/server/scripts/CardArtLayout.spec.ts`), run by `deploy.sh`; Caddy serves `/card-art/v1/`. Karabast's names and sizes, so the client builds links the same way. 3,903 images from 3,546 arts: 227 MB, plus 634 MB of originals. Details are in `PROGRESS.md`.
     - **Source:** the official image server, with the links the card API gives (`cdn.starwarsunlimited.com`, already allowed in the environment). Karabast takes English images from swudb.com, which has sharper scans, but swudb numbers promo sets its own way. The official images are at least 300×419, about the 400 px Karabast's large images use.
  3. **Choosing art.** A player setting: Standard, Best available or Random alt. The art is picked once, when the deck loads, so a card doesn't change art mid-game. ~~If a swudb deck already names a variant printing, we use that one.~~ Moot: a swudb deck names only standard printings (its export gives each card's id and count, and its set codes are the standard ones). Decided by the user (2026-12-02):
     - **Done 2026-12-04:** `server/utils/cardArt/CardArtCatalogue.ts`; each card's art is picked in `Player.prepareDecksAsync`, each token's in `Game.generateToken`. Default Best available, bots included. Details are in `PROGRESS.md`.
     - **No foils:** a foil looks the same as its non-foil art on screen.
     - **Leaders:** the Showcase art, which is in practice a leader's only alt art; otherwise Standard.
     - **Other cards, Best available:** Prestige > Hyperspace > Standard. It always takes Prestige when a card has one.
     - **Random alt:** picks at random among the card's alt arts, Weekly Play (OP promo) art included, and may also pick Standard. Weekly Play art is only used by Random, never by Best available.
     - **Other organised-play promos** (prize walls, event packs, judge promos, tournament prizes; about 500 arts) are treated like Weekly Play: only Random picks them (user, 2026-12-04).
     - The card data (2026-12-04): 178 leaders have an alt art, and 170 of them have both a Hyperspace and a Showcase art. So Best available finds a Showcase for nearly every leader, and Random may also pick a leader's Hyperspace art.
  4. **Engine → client.** Each card gets an art field in the game state. It's purely cosmetic and never read by the rules. The client builds image links from it, falling back to the standard art. Everyone sees the owner's art, as at a real table. This changes `getState`, so the captured states are regenerated.
     - **Done 2026-12-04:** `art: { root, id }` on each visible card, in displayed prompts, ongoing-effect sources and the last played card; the client's `s3CardImageURL` links to `<root>/<format>/<id><side>.webp`. The setting is in Preferences → Cosmetics on a self-hosted server. The render board captures player1 in Best available.
- Notes:
  - the variant images are FFG's art, fine for a private group but not for public distribution;
  - ~~check how swudb deck exports name variant printings~~ they don't (checked 2026-12-04);
  - the card API and its image server are separate hosts: `admin.starwarsunlimited.com` (data) and `cdn.starwarsunlimited.com` (images).
- Size: a few sessions, mostly the image pipeline and hosting.

### Phase 7a — Private playtest server (brought forward 2026-12-02) — code done 2026-12-02; waiting on the user's droplet
The site the user and friends actually play on. The user is building the droplet, domain and Docker host meanwhile (`HOSTING.md`, "What the user does"). Three parts, in this order:

**7a.1 Self-hosting config and deploy files.** See `HOSTING.md` for details.
- One droplet runs Caddy, the client, the engine (production mode) and DynamoDB Local in Docker Compose.
- Env switches for a self-hosted server:
  - the base URL for lobby links;
  - anonymous chat and spectating;
  - no timers;
  - a deck-import proxy.
- A client Dockerfile and `deploy.sh`.

**7a.2 No accounts: join by link, pick a nickname** (user decision 2026-12-02). Nobody signs in.
- Flow: a player opens an invite link, types a **nickname**, pastes a **swudb link**, and is in.
- Nickname:
  - Asked once and remembered in the browser (localStorage, next to the existing anonymous id), with a way to change it.
  - Sent to the engine with the anonymous identity. It replaces "anonymous 3dea2c" everywhere the name shows: lobby, board, chat, game log, end screen.
  - The engine checks it:
    - length;
    - the existing profanity filter;
    - **unique within the lobby** — a clash is refused with a clear message. Winners are recorded by name, so two players with the same name would be ambiguous.
  - The client's own copy of the anonymous name format (`User.usernameForId`) must change in step with the engine's.
- Decks: anonymous decks already live in the browser's localStorage, so pasting a swudb link once is enough per browser.
- Hide sign-in everywhere (`NEXT_PUBLIC_HIDE_LOGIN` already exists), and with it everything account-only: saved server decks, preferences sync, cosmetics, reports, mod tools.
- Same browser = same player: refreshing or reconnecting keeps your seat. A different browser or device is a new player. That's fine for friends.

**7a.3 A lobby-first home page, without Karabast branding** (user decision 2026-12-02).
- The home page exists to start a game. It has:
  - your nickname;
  - a **Create lobby** card: format **Twin Suns** by default, private, with a deck link box;
  - "Join with a link" help text.
- Removed: Karabast logo and name, quick match, public game list, news and announcements, the decks page, cosmetics and login. The other formats stay in the format dropdown, for 2-player testing.
- Name and title: a neutral placeholder (for example "Twin Suns") until the user picks a name and logo.
- Keep:
  - a small footer, "Unofficial fan project, not affiliated with Disney, Lucasfilm or Fantasy Flight Games. Built on Karabast (MIT).";
  - the MIT license notices in both repos.
  - Drop the Terms page links to karabast.net.
- **Keep upstream merges cheap:** gate the changes behind one self-hosted switch or a `branding` config, plus a separate home page component. Avoid deleting or rewriting upstream components in place, so `git merge upstream/main` keeps working.

**Exit:** four people on four networks:
- open `https://play.<domain>`;
- pick nicknames;
- paste swudb Twin Suns decks;
- join one private lobby by link;
- play a game to the end.

### Phase 7 — If it grows
Only if more people than the friend group use it:
- Real accounts (next-auth with Discord, which we already inherit), with saved decks and preferences.
- Our own card-image storage, so we don't hotlink Karabast's S3. Their `images-scripts/process_cards.py` can generate the images. (Brought forward if Phase 6b's alt arts are done; it starts with the variant images.)
- A real name and logo.
- Public lobbies.
- Reports and moderation.

### Phase 8 — Extras
- **8a. 2v2 Twin Suns: started 2026-12-04 (user); playable from the lobby 2026-12-05; card sweep, the defeated-base rule and bots on teams 2026-12-06; a playtest (three people and a bot) next.** The plan is below.
- 8b. Always Two (Doubles), the official 2v2 format: later. It plays differently: shared team turns and initiative, and bases that aren't eliminated. Upstream's research in `long-term-project-docs/twin-suns/` (rulings R1–R57, `card-notes.json`) is written for it.
- 3-player polish (layout and balance edge cases).
- Bots: moved to their own track, see **Track B — Bots** below.
- A dev "hot-seat" mode where one browser controls all seats.

#### 8a. 2v2 Twin Suns (unofficial; rules decided by the user, 2026-12-04)
Four players with ordinary Twin Suns decks (two leaders each) in two teams of two. The rules are in `RULES.md`, "2v2 Twin Suns". In short:
- **Teams and turns:** the host of a private Twin Suns lobby turns on Teams and puts each player or bot on Team 1 or Team 2. Teammates sit across from each other, so turns alternate teams: A, B, A, B. Counters, passing and elimination work as in Twin Suns.
- **Friendly means the team:** a teammate's cards are friendly, so "give an Experience token to any number of friendly units" can pick the teammate's units.
  - Only your own: attacking with a unit (Mon Mothma's "attack with any number of friendly units" uses only yours), playing cards, paying costs from your resources, deploying leaders, Exploit, and anything that says "you", "your" or "you control".
  - The teammate is never an opponent or an enemy: you can't attack them, and "each opponent" means the two enemies.
- **Sentinel** protects only its own controller, as in Twin Suns.
- **Winning** (changed by the user 2026-12-06): a player whose base is defeated plays on; the base stays defeated, and the enemy who defeated it heals 5. A team is out once both its bases are defeated, and the other team wins at once.
- **Teammates see each other's hands,** and have a team-only chat.

The work, in order:
1. **Engine, teams** (done 2026-12-04): teams in the game configuration; seats alternate teams; `Player.teammates`, `isFriendlyTo`; the test harness seats 4 players in two teams.
2. **Engine, friendly means the team** (done 2026-12-05): card selection and conditions that mean "friendly" include the teammate's cards. Attacks, playing, paying, deploying, Exploit and Coordinate stay your own. Scenario specs under `test/scenarios/TwinSuns/Teams/`.
3. **Engine, the end and what each player sees** (done 2026-12-05; the end changed 2026-12-06 to a team losing both bases, RULES.md T9 and T10): the team-HP win, a team's shared victory, a card's win or loss for the whole team, and the teammate's hand in each game state. Team chat moved to step 5, since it needs the lobby.
4. **Card sweep** (done 2026-12-06): the cards whose code checked "friendly" or "enemy" against the player alone, found by a scan of every card's text and code (about 230 cards), now use team helpers (`getFriendlyArenaUnits`, `isFriendlyCard`, `isOpponentOf`, the watchers' friendly queries, `playersInTurnOrder`). Cards that target "a friendly unit" through a target resolver were already team-wide since step 2. Spec: `FriendlyCards.spec`; what stays your own on purpose is listed under the RULES table.
5. **Server and client** (done 2026-12-05, before step 4, so 2v2 can be played sooner): the Teams switch and team picker in the lobby, bots on teams, team chat (a game command, and each player's team messages in their state), the board showing who is your teammate, the teammate's hand, the team chat panel and a team victory screen. Then captures, screenshots and a playtest.
6. **Bots on teams** (done 2026-12-06): a bot treats its teammate's cards as its own side, goes after the enemy base closest to falling, and plays 2v2 in self-play (`--teams`). Details in `TRACK-B-BOTS.md`.
- Size: several sessions, mostly the card sweep.

## Track B — Bots (added 2026-12-02; built in parallel, merged into `main` 2026-12-04)
Bots fill empty seats and give solo practice. Neither we nor Karabast have any yet. They are built **alongside** the main phases, on their own branch, and merged into `main` once the playtests with friends are done. The user's decision: start early while there's time, ship later.

**How a bot plays.** A seat with no browser, driven inside the engine. It reads the same prompt a player gets (which cards are selectable, which buttons) and answers with the same commands a client sends. So it can only make legal moves, and it needs no rules of its own.

**How it is kept separate**
- Branch `ts/bots`, started from `main` once the current work is merged there. `main` is merged into it regularly, so it never falls far behind.
- New code only, in its own folder (`server/game/bots/`, plus specs under `test/scenarios/Bots/`). Existing files gain only small, marked hooks:
  - a lobby seat that isn't tied to a socket;
  - an "Add bot" button in the lobby.
- Behind a switch (`BOTS_ENABLED`), so even after merging, bots stay off until they're wanted.
- It can run in a separate Claude session from the playtest and Phase 6 work. They touch different files, and conflicts would only be in the lobby hooks.

**Milestones**
- **B1. Bot driver and self-play.** A bot that answers every prompt type with a random legal choice:
  - multi-select, damage distribution, number and dropdown choices, trigger order, deck searches;
  - plus a headless harness that plays whole 3–4 bot games with real decks.
  - Bonus: that harness is also a **crash fuzzer** for the card sweep. Thousands of random 4-player games will find crashes before the friends do. Useful even before the bots are smart. About 1–2 sessions.
- **B2. Rules of thumb.** About 2–4 sessions:
  - play the best affordable card;
  - make favourable trades;
  - claim counters sensibly;
  - pick targets by value;
  - Twin Suns judgement: finish a low player (heal 5, the game's end begins), avoid having the lowest base near the end, go after whoever is winning.
  Roughly Petranaki's level or a little better.
- **B3. In the lobby.** Done 2026-12-03 (`TRACK-B-BOTS.md`).
  - "Add bot" fills a seat, with a difficulty choice. Bots show by a bot name in chat and on the table.
  - A game with bots is never sent to stats.
  - About 1 session.
- **B3.5. What the 2v2 playtest showed** (planned and done 2026-12-07; `TRACK-B-BOTS.md`). The group's verdict on Normal: attacks decently, but hardly ever plays a card (on turn one it claimed a counter with a card in hand), and resources units it could have played. About 1–2 sessions. Measured (`TRACK-B-BOTS.md`, 2026-12-07):
  - The cause is mostly the bot's deck, not its play. A bot in a lobby gets random leaders, base and cards with no regard to aspects: 58% of its cards carry an aspect penalty (+1.4 cost on average), and only 32% cost 3 or less after it. Its teammate sees the printed cost; the bot pays the penalty.
  - Normal itself plays what it can afford. In self-play it claimed a counter with an affordable card in hand in 12 of 680 turns. Each time it had tried the card, found no target worth it (Shoot Down with nothing to shoot) and backed out, or the card was an upgrade with no unit to go on. It answers almost every prompt by its rules (0.3% of decisions fall back to random).
  - The work (all done):
    1. **Bot decks that fit their aspects:** cards from the leaders' and base's aspects (and neutral ones), with a cost curve: plenty of 1–3 cost units, a few dear cards. A bot plays a ready-made deck instead when one is legal in the lobby: the four 2026 Twin Suns precons (`TwinSunsPrecons.ts`), a different one per bot.
    2. **The host may give a bot a deck** (a deck link, as a player imports one), so the group can hand it a real deck.
    3. **Resourcing by how players choose** (the user's rundown, `TRACK-B-BOTS.md` "How a player resources"), with specs.
    4. Specs for what the group saw: a spec per stage of the rundown. Playing an affordable card rather than claim was already covered ("plays the dearest card it can afford").
  - Result: with its new decks and resourcing, a Normal bot plays 1.33 cards a round rather than 1.18 (1.45 with the precons), and a card in 86% of its first rounds rather than 78% (89% with the precons). Early on it resources a unit it could play next round 3% of the time rather than 7%.
- **B4. Hard bots: lookahead** (scoped 2026-12-07, after B3.5; the handoff was `B4-HARD-BOTS-HANDOFF.md`). **Done 2026-12-07** (`TRACK-B-BOTS.md`), apart from the playtest. A new level, Hard, beside Easy and Normal. About 5–8 sessions. At the start of each of its actions the bot tries every legal action, plays it out with Normal answering its follow-up prompts, scores the board, and rolls back with the engine's undo machinery. Up to about 4 seconds of thinking per action is fine (the user, 2026-12-07).
  - Measured (`TRACK-B-BOTS.md`): on mid-game 2v2 boards the bot had 8–11 actions to choose from. Playing one out took 7–90 ms and rolling back 15–50 ms, so 0.3–0.8 s for all of them. The board comes back exactly. That leaves room to try the best few targets of each card too.
  - Rollback restarts the engine's pipeline at the start of an action, so the bot branches at its own turn, not in the middle of resolving a card.
  - Steps:
    1. **Measure first** (½–1): the group's examples as test positions with a known right answer; a benchmark of Hard against Normal in 2v2, 3 and 4 players; a look at the seat-1 advantage seen in B2.
    2. **Engine sandbox** (1–2): a quiet "try this and undo it" for bots, apart from undo. Today a rollback writes an undo line to the chat and a log entry, needs the lobby's undo on, and counts in the players' undo history. The sandbox does none of that, sends no states and runs no timers. It gives a simulation fresh randomness, so the bot can't foresee a random outcome, and gives up safely if something throws. Specs check the board comes back exactly. Also fixes the rollback log, which can't capture a 4-player game's state ("invalid number of players: 4").
    3. **Board score** (1–2): how good a board is for the bot's team. It counts the base race (in 2v2 the weakest standing base), units, upgrades, ready resources, hand size (only the count, so a simulated draw teaches the bot nothing), and the threats to its bases.
    4. **The Hard bot** (1–2): plays out every action and the best few targets of each, scores them and picks the best, within a time cap. It yields between tries, so the other games on the server aren't held up while it thinks.
    5. **Tune and ship** (1): self-play until Hard clearly beats Normal; "Hard" in the lobby's bot choice (client); a playtest with the group.
  - It only simulates what it is allowed to know: no peeking at hands or deck order.
  - Not in B4: looking several turns ahead (with four players each further reply multiplies the cost by ten or more), and coordinating with a human teammate beyond treating their cards as its own side.
  - Result (`TRACK-B-BOTS.md`, 2026-12-07): in 2v2, Hard and Normal beat two Normals in 95 of 120 self-play games (79%, ±7), with the precons. Hard gets all 11 test positions right (Normal 7). It takes 0.8 s per action on average, capped at 3 s in a lobby, and thinks in slices so the server isn't held up. In free for all it is no clear gain yet (40 four-player games, 20% against a fair 25%; 30 three-player games, 43% against 33%): the board score still weighs every opponent's base damage alike there, though only standing against the best rival wins (since fixed, B4.5; 40 games was too few to tell).
  - Still to do: the playtest with the group.
- **B4.5. Watching bots, and a stronger Hard** (2026-12-07, after B4, the user's choice; `TRACK-B-BOTS.md` "B4 continued"). **Done.**
  - **Watching a game of bots** (development): the Test tab's Watch Bots starts a game of three or four bots with the
    dev user as its spectator, who sees every hand and resource and can pause, step, and change the bots' wait, Hard's
    thinking time, tries and look-ahead as they play.
  - **Free-for-all standing score:** Hard weighs each rival's base by how they stand (a softmax over their base HP).
    Over 200 four-player games Hard won 38.6% against three Normals (a fair share is 25%; 33.6% before).
  - **Looking further ahead:** Hard can play its best actions on through everyone else's next action before it
    chooses, against hands dealt again from what it can't see. **On by default** (3; a slider when watching): seated
    fairly, over 1,800 games, it won 10.9 points more often (±3.0) than Hard not looking ahead, for a quarter more
    thinking time. Its first three benchmarks had sat plain Hard in the better seat (below).
  - **Tuning the weights by self-play:** `npm run bot-tune`. A night's run on the user's desktop (7,600 games, 2026-12-08)
    found the weights on a plateau: raised or lowered by a fifth to a half, none made a difference its rounds could
    see. The two changes it kept (`rivalBaseDamage` 1.5, `readyAttack` 0.75) won 3.8 more (±3.0) in b11, and 5.4 more
    (±3.1) looking ahead in b12, and are the defaults now; two test positions that preferred a free trade to a rival's
    base in free for all became two-player. The next gains are in what the score counts (units valued by their text,
    not only their stats), not in its weights.
  - **Who sits after whom:** self-play kept a lineup's order round the table, and the seat right after a Hard bot is
    a poor one (an identical Hard won 11 to 13 points more from the seat after the Normal). Every Hard-against-Hard
    comparison was tilted; self-play now seats each deal in another order, and the tuner needs a gain to beat chance.
  - **Learned unit values:** tried and left off. From 1,500 games the values are mostly noise (two halves of the games
    agree on them by 0.3); about four times the games would be needed, and they would still be Normal's.
- **B4.6. Credits last** (the user's request). **Done 2026-12-13.** Every bot but Easy pays with resources first, and uses Credits only for
  what those can't cover, so that they pay for a second card or carry over to the next round. In 120 games with the Credit
  counter, the bots that save won 30.0% and the old ones 20.0% (a difference of 10.0 ± 8.3 points).
  - Why they didn't: asked "Use 1 Credit" or "Pay costs without Credit tokens", Normal takes the first button. Hard picks the same:
    its board score gives a ready resource 0.3 points and a Credit token nothing, so spending the Credit looks like a gain.
  - The fix: a rule for that prompt (no Credits when resources are enough, else the fewest that pay), and one point for a Credit
    token in Hard's score. Track L's bots have it too, as they play by Hard.
- **B4.7. The leader's action before the counter** (from the user's play test). **Done 2026-12-14.** Hard claimed a counter rather than use its
  leader's action first. It now counts what it can still claim afterwards, and weighs a rival's units by how much of a rival they are. Count
  Dooku's action went from 16% to 38% of the rounds it could be used in. In 960 games the new Hard won 26.3% and the old one 24.0%
  (+2.3 ± 4.2): no weaker, and not proven stronger (`TRACK-B-BOTS.md`, 2026-12-13).
- **B6. Reading the cards: any deck played well** (the user's direction, 2026-12-14; started that day). The user's priority now,
  ahead of Track L's voices and personas: a bot that knows what its cards do and plays any decklist decently. What to
  resource, what to keep for later, which small unit is worth killing for its ability (Rancor Keeper) and which is better
  left alive (K-2SO, Cassian's Counterpart). Some more thinking time is fine. Plan and log in `TRACK-B-BOTS.md`, "B6".
  1. **Card profiles.** The model on the user's PC reads every card once, ahead of time, and fills in a short profile: what its ability
     is worth beyond its stats, its role, how much it is worth keeping in hand rather than as a resource, and a line on why. The
     profiles are saved in the repo, so the droplet's bots use them without the PC, and people can read and correct them.
     **Done** (2026-12-14): 2,113 cards read by gemma4:12b (`cardSense/CardProfileData.ts`, corrections in `CardProfileCorrections.ts`).
     Read again the same night where the reading was wrong: the 32 Pilots with their Pilot text, and a narrower "avoid" (264 cards).
  2. **The note button** (play test): the user writes why they make a move, or what a bot should have done. Each note saves the
     board, the choices and the move, and becomes a test position. How often the bot agrees with the user measures understanding,
     not only wins. **Built** (2026-12-14): the Note box on the play test, notes in `play-test/notes/` on the user's PC (`MoveNotes.ts`);
     `NotePositions.spec.ts` sets each note's board up for Hard and writes how often it agrees (`agreement.md`, beside the notes).
  3. **Hard uses the profiles:** units valued by their abilities too, on both sides; cards in hand by what they are worth keeping.
     **Built, off by default** (2026-12-14): weights `cardThreat` and `cardKeep`, option `cardProfiles`; measured in `TRACK-B-BOTS.md`, "B6".
     **Measured** (2026-12-15, 3,360 self-play games): no version is stronger beyond the noise; valuing units by their threat
     leans weaker (about −2.5 points), so all stay off. Next: far smaller threat points, or the user's notes to judge by.
  4. **Resources, holding and the mulligan** by the profiles. **Built, off by default** (2026-12-14): resources and holding with
     step 3 (`cardProfiles`, `cardKeep`); the mulligan counts only the cards to play early (`profileMulligan`). **Measured**
     (2026-12-15): no change beyond the noise; off.
  5. **A plan for any decklist**, from its cards' profiles, as the precons' guides give one by hand. **Trial** (2026-12-14): the local
     model's plans read plausibly but get details wrong, so Hard doesn't read them. **Claude's plans for the seven decks** the bots play
     (`cardSense/DeckPlanData.ts`, the user's idea, a draft for the group to correct): Hard's option `deckPlans` resources and keeps its
     opening hand by them, measured in `TRACK-B-BOTS.md`, "B6". They are also the yardstick for the model's plans
     (`llm-bakeoff/b6/grade-plans.js`): it picked 29% to 62% of the same cards, so its plans need to get better before a
     random decklist can have one; better instructions brought it to 42% to 52%. **Measured** (2026-12-15): resourcing and the
     mulligan by the plans change nothing beyond the noise; off until the user has corrected the plans.
  6. **A "move now" button** for a bot that thinks too long, and more thinking time. **Built** (2026-12-14): the lobby state names
     the bot thinking, and a player's `hurryBot` has it play the best it has found at its next slice (the client's Move now).
     More thinking time: 100 tries against 40, measured in `TRACK-B-BOTS.md`, "B6": **measured** (2026-12-15, three runs): no
     more wins (+0.7 ± 2.5), for a quarter more time; the default stays at 40.
  - Measured by: agreement with the user's notes; self-play with the precons, the user's three decks (`PlayerDecks.ts`) and decks built
    around random leaders; and wins against Hard as it was, so that it never gets weaker.
- **B5 became Track L** (below): rather than an LLM choosing every move, a local model advises Hard and does the table
  talk.

**Limits to expect.** Weak at long plans and table politics. Unusual cards (control swaps, rotations, Vermillion) are played poorly unless given hints.

**Merging into `main`.** Done 2026-12-04, after the group's games against bots on the droplet (`PROGRESS.md`). After the friend playtests, when the main track is quiet:
1. merge `main` into `ts/bots` one last time;
2. run the full suites, the bot self-play run, and a live game with a bot;
3. then merge to `main`. The code keeps `BOTS_ENABLED` off by default; the group's droplet turns it on in its `.env`.

## Track L — LLM bots, "Diplomats" (decided 2026-12-13; plan and log in `TRACK-L-LLM-BOTS.md`)
A fourth level after Hard, for Twin Suns. It talks in the table chat, makes and keeps deals (or breaks them, as its
persona allows), and reads the card text. A model on the user's RTX 4070 advises from the background while Hard's
search makes every move, so no move waits on the model. The host picks a persona as they would a difficulty: K-2SO keeps
every deal, IG-88 breaks one for a win or a big gain, and L3-37 rallies the table against the leader. Table chat only,
and with people only (bots don't negotiate with each other).
- **L1. Foundations** (cloud). **Done 2026-12-13.** The model client, the table as text, personas, precon dossiers, and
  the bake-off prompt set.
- **L2. Model bake-off** (desktop). **Done 2026-12-13:** Gemma 4 12B with thinking off, about 4.4 s a plan and 3.1 s a reply.
- **L3. Silent strategist** (desktop). **Done 2026-12-13:** the model's plan biases Hard. Level with Hard in 600 games of
  self-play (31.4% to 31.0%), and no move waits on the model. The plans don't make it stronger than Hard yet.
- **L4. Table talk** (desktop). **Built 2026-12-13:** the Diplomats answer the chat, make deals and offers, hold grudges, and
  the engine keeps them to their word as each persona would. The user's first
  play test found it offering deals the other side can't keep, and making up dangers; both are fixed. Their second found a promised gift
  that never came, lines that didn't match their terms, and the user called by their leader's rank; those are fixed too. Still to
  play: a live game with people.
- **L4b. One bot, one running conversation** (desktop). **Built 2026-12-13.** The user's direction: one Diplomat with the
  model to itself, told what changes instead of sent the whole table each time, and adjusting its plan while the others
  play. An update of its plan takes 2.3 s instead of 7, and a reply 2 s, as long as the conversation has room: that needs a context
  of 16k in Ollama. It keeps track of the board better than by rereading it. It plays level with Hard (28.7% to 32.0% of 412 games), as in L3.
- **L5. Lobby and deploy.** The level in the lobby while the PC answers (over Tailscale) and no other table has the Diplomat,
  and Hard when it doesn't. **Built 2026-12-15.** The switch is Tailscale's Connect and Disconnect on the PC (the user's
  choice): the server offers a Diplomat only while the model answers, and a gate on the PC lets the droplet use the model and
  nothing else. The user sets up Tailscale (`HOSTING.md`, "The Diplomats").
- **L6. Playtest and tune.**

## Beyond the private site — under discussion (started 2026-12-08)
The user's next ideas are being talked through in `BRAINSTORM.md`, with reality checks and open questions. Nothing there is decided. An idea moves here as a phase or track once the user decides it. The ideas are:
- **A.** Bots in the 1v1 formats (Premier, Eternal).
- **B.** Deck Lab: simulate a deck against a gauntlet of decks, with a plan telling the bot how to play it.
- **C.** Limited: sealed and draft, with packs to open and bots in the empty draft seats. **Built 2026-12-29:** Sealed, and Draft with seven bots (`PROGRESS.md`, session 28). **With friends since 2026-12-30:** up to eight people at a table, bots in the other seats (session 29). The host chooses the number of players, bots or none, and free play, Swiss or a bracket (session 30).
- **D.** Going public: our own name, accounts, image storage, legal pages, donations (no paid gameplay), and community.

The suggested order is in `BRAINSTORM.md`.

## Critical files (Karabast fork)
- **Engine:**
  - `server/game/core/Game.ts`, `core/Player.ts`, `core/Constants.ts`.
  - `core/gameSteps/{SetupPhase,ActionPhase,RegroupPhase,ActionWindow}.ts`.
  - `gameSystems/` (player-targeting systems, `ClaimCounterSystem`).
  - `server/gamenode/Lobby.ts`.
  - `test/helpers/IntegrationHelper.js`.
  - `server/game/cards/**`.
- **Client:**
  - `src/app/GameBoard/page.tsx`, `src/app/_contexts/Game.context.tsx`.
  - `src/app/_components/Gameboard/{Board,_subcomponents,PlayerTray,OpponentTray}`.

## Verification
- **Every phase:** full engine `npm test` plus `npm run test-undo`, so 1v1 stays exactly as accurate as Karabast. Add new `TwinSuns` scenario and card specs for each rule and card change.
- **Phases 2 and 5:** a Playwright script drives 4 browser contexts through a full game against the local engine and client, with screenshots for review.
- **Playtests** with real players at Phases 2, 5 and 6. Log bugs as rule IDs in `RULES.md` and a test before each fix.
