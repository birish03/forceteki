# Twin Suns fork — screenshot gallery

Screenshots of the simulator as it develops, newest first. Each session that changes something visible adds a dated
folder under `screenshots/` and a section here. Screenshots come from automated browser runs (Playwright) against
the local engine and client, at 1440×1000 and saved as JPEG.

Phases 1–4 are engine and server work: they have no new visuals, and their progress shows up in tests (see
`PROGRESS.md`). The 4-player board arrives in Phase 5.

---

## 2026-12-31 — A new home page, profiles, and the drawer

Folder: [`screenshots/2026-12-31-home-and-profiles/`](screenshots/2026-12-31-home-and-profiles/)

On the branch `deck-builder-fixes` in both repos, with made-up decks. **Create Game With Test Deck** is only in development.

| | |
|---|---|
| ![Home](screenshots/2026-12-31-home-and-profiles/00-home.jpg) | **1. The home page:** ways to play, the player's decks, and what's new. |
| ![The lock](screenshots/2026-12-31-home-and-profiles/01-lock.jpg) | **2. Making a profile:** a name, and three cards in order instead of a password. |
| ![On a phone](screenshots/2026-12-31-home-and-profiles/02-phone.jpg) | **3. The home page on a phone.** |
| ![The drawer](screenshots/2026-12-31-home-and-profiles/03-drawer.jpg) | **4. The drawer,** open beside the cut cards. The cloud by the deck's name says whether it is saved to a profile. |

---

## 2026-12-31 — The deck builder

Folder: [`screenshots/2026-12-31-deck-builder/`](screenshots/2026-12-31-deck-builder/)

`/DeckBuilder`, opened with **Build a deck** on the home page. Taken with stand-in card data
(from SWU-DB), with a 34-card deck.

| | |
|---|---|
| ![The table](screenshots/2026-12-31-deck-builder/00-table.jpg) | **1. The table and the search.** Pulled cards on the left, tidied into piles by cost; one is highlighted as a reminder (yellow). Leaders, base, count and cost curve above, the Cut tray below. |
| ![Card menu](screenshots/2026-12-31-deck-builder/01-menu.jpg) | **2. Right-click (or hold) a card:** its arts, highlight, cut. |
| ![Binder](screenshots/2026-12-31-deck-builder/02-binder.jpg) | **3. The binder,** a page halfway through its turn, with the table minimized to a rail. |
| ![List](screenshots/2026-12-31-deck-builder/03-list.jpg) | **4. Search as a list,** with the card shown beside it on hover. |

---

## 2026-12-30 — Table size, Swiss and bracket, and special pulls

Folder: [`screenshots/2026-12-30-tournaments-and-pulls/`](screenshots/2026-12-30-tournaments-and-pulls/)

On the branch `draft-with-friends` in both repos. Source: `tools/limited-friends.js`, run with `swiss`, `bracket` and
`sealed`. The gold and purple cards are stand-ins: the real alternate arts are only on the deployed server.

| | |
|---|---|
| ![The start page](screenshots/2026-12-30-tournaments-and-pulls/00-start.jpg) | **1. Before anything:** the set, how many play, and how they are matched up. |
| ![A table](screenshots/2026-12-30-tournaments-and-pulls/01-table.jpg) | **2. Three friends without bots.** The host can change the table until the start. |
| ![A Showcase leader](screenshots/2026-12-30-tournaments-and-pulls/02-pull.jpg) | **3. A pack with a Showcase leader.** |
| ![Swiss](screenshots/2026-12-30-tournaments-and-pulls/03-swiss.jpg) | **4. Swiss, round 2:** the match to play, the rounds and the standings. |
| ![Bracket](screenshots/2026-12-30-tournaments-and-pulls/04-bracket.jpg) | **5. The bracket is won.** |

---

## 2026-12-30 — Sealed and Draft with friends, and packs that tear open

Folder: [`screenshots/2026-12-30-sealed-and-draft-with-friends/`](screenshots/2026-12-30-sealed-and-draft-with-friends/)

On the branch `draft-with-friends` in both repos. Source: `tools/limited-friends.js`, run with `sealed` and with `draft`.

| | |
|---|---|
| ![Waiting for friends](screenshots/2026-12-30-sealed-and-draft-with-friends/00-waiting.jpg) | **1. A table before it starts.** Friends come by the invite link, and bots take the seats that are left. |
| ![A pack](screenshots/2026-12-30-sealed-and-draft-with-friends/01-pack.jpg) | **2. A pack to tear open.** Each set's packs have a colour of their own. |
| ![Cards being dealt](screenshots/2026-12-30-sealed-and-draft-with-friends/02-dealing.jpg) | **3. The cards are dealt face down** and turned over, the rare last. |
| ![An open pack](screenshots/2026-12-30-sealed-and-draft-with-friends/03-opened.jpg) | **4. The pack.** The rare glows, and the foil shines and says so. |
| ![A friend asks for a game](screenshots/2026-12-30-sealed-and-draft-with-friends/04-asked.jpg) | **5. A friend asks for a game,** while the deck can still be changed. |
| ![After the game](screenshots/2026-12-30-sealed-and-draft-with-friends/05-back.jpg) | **6. Back at the deck after the game,** with the record so far. |
| ![A friend is away](screenshots/2026-12-30-sealed-and-draft-with-friends/06-draft-away.jpg) | **7. A draft that waits for someone who has gone:** a bot can pick for them until they are back. |

---

## 2026-12-29 — Sealed and Draft against bots

Folder: [`screenshots/2026-12-29-sealed-and-draft/`](screenshots/2026-12-29-sealed-and-draft/)

Reached from **Open packs** on the home page. Taken in the in-app browser at 1024×768, and the last at phone size.

| | |
|---|---|
| ![Open a pack](screenshots/2026-12-29-sealed-and-draft/00-open-a-pack.jpg) | **1. Opening a Sealed pack.** The leader and base on top, then the rare first. The outlined card is the foil. |
| ![Build a deck](screenshots/2026-12-29-sealed-and-draft/01-build-a-deck.jpg) | **2. Building the deck,** here the one suggested. Pointing at a card enlarges it. |
| ![Draft a card](screenshots/2026-12-29-sealed-and-draft/02-draft-a-card.jpg) | **3. Drafting:** choose a card, take it, and pass the rest on. |
| ![Play the table](screenshots/2026-12-29-sealed-and-draft/03-play-the-table.jpg) | **4. Playing the table.** Each bot plays the deck it drafted; its three leaders are above its name. A red number is what a card costs extra. |
| ![The bot plays](screenshots/2026-12-29-sealed-and-draft/04-the-bot-plays.jpg) | **5. The game,** against a Hard bot with its own Sealed deck. |
| ![On a phone](screenshots/2026-12-29-sealed-and-draft/05-on-a-phone.jpg) | **6. The deck builder on a phone.** The button in a card's corner enlarges it. |

---

## 2026-12-14 — Move now, while a bot thinks

Folder: [`screenshots/2026-12-14-move-now/`](screenshots/2026-12-14-move-now/)

Track B, B6: while a bot thinks about its action (Hard plays its options out first, for up to 3 seconds), the players
see which bot it is, with a button that has it move now, with the best it has found so far (`hurryBot`). Taken in the
in-app browser at 1024×768, on the play test, against two Hard bots, with the local test deck.

| | |
|---|---|
| ![Move now](screenshots/2026-12-14-move-now/00-move-now.jpg) | **1. "4-LOM (bot) is thinking… Move now",** top centre, at the bot's first action. Once clicked, the button says **Moving…** until the bot has moved. It is gone when no bot is thinking. |

---

## 2026-12-14 — The Note box (play test)

Folder: [`screenshots/2026-12-14-note-box/`](screenshots/2026-12-14-note-box/)

Track B, B6: on the play test (a server with `BOT_NOTES_DIR`), a player writes notes on moves for the bots to learn
from. Each note is saved on the server's PC with the board from the player's seat, their choices and the game log
(`server/game/bots/MoveNotes.ts`). Taken in the in-app browser at 1280×800, against three Easy bots, with the deck of
"Luke and Leia, Battle of Endor" (`PlayerDecks.ts`).

| | |
|---|---|
| ![The Note button](screenshots/2026-12-14-note-box/00-note-button.jpg) | **1. The Note button,** top left, on a server that keeps notes. Elsewhere it isn't there. |
| ![The Note box open](screenshots/2026-12-14-note-box/01-note-box-open.jpg) | **2. The box open,** with a note being written while choosing resources. **My move** saves it now and adds the moves the player makes next; **Bad bot move** saves it with the bots' last six moves, each with the board before it. |

---

## 2026-12-13 — Another player's Credit tokens, and choosing 2 players by name

Folder: [`screenshots/2026-12-13-player-prompts/`](screenshots/2026-12-13-player-prompts/)

Two bugs the group found, fixed. Drawn by the client's development-only /BoardPreview page from the engine's control
captures (`twin-suns-defeat-credit`, `twin-suns-choose-players`). Source: `tools/twin-suns-prompts-preview.js`. Details
are in `PROGRESS.md`, session 19.

| | |
|---|---|
| ![Credits in a seat](screenshots/2026-12-13-player-prompts/01-credits-selectable-in-a-seat.jpg) | **1. Another player's Credit tokens.** player1 played Arvel Skeen ("defeat a Credit token"). player3's seat had shown its credits only as a count, with nothing to click; it is now a Credits button, lit red while one of those tokens can be chosen. |
| ![The credits opened](screenshots/2026-12-13-player-prompts/02-credits-opened.jpg) | **2. The button opens that player's Credit tokens,** and the one clicked is defeated. |
| ![Choose 2 players](screenshots/2026-12-13-player-prompts/03-choose-2-players.jpg) | **3. Choosing 2 players** (Count Dooku, Offering Aid's leader ability; Chio Fain the same) lists "You" and each player by name, in place of one button per pair (six of them with four players). Done stays disabled until exactly 2 are selected. |
| ![Two selected](screenshots/2026-12-13-player-prompts/04-choose-2-players-selected.jpg) | **4. Each click selects or deselects a player,** marked with a check. With You and player3 selected, Done confirms them. |

---

## 2026-12-12 — Slow mode (beta): following what the bots do

Folder: [`screenshots/2026-12-12-slow-mode/`](screenshots/2026-12-12-slow-mode/)

Phase 6, against the engine with bots and the self-hosted client: Han hosts three Hard bots with the slow mode on at its
defaults. Source: `tools/twin-suns-slow-mode.js`. Details are in `PROGRESS.md`, session 18.

| | |
|---|---|
| ![The lobby's slow mode](screenshots/2026-12-12-slow-mode/01-lobby.jpg) | **1. Slow Mode in a private Twin Suns lobby,** under the house rules. Only the host changes it, at any time (the same controls are in the in-game settings, picture 6). On, it shows its three parts and its two waits: 1 s before each bot click, 0.75 s more after one that dealt damage. |
| ![A bot's attack, picked](screenshots/2026-12-12-slow-mode/02-attack-picks.jpg) | **2. The bot's clicks.** IG-88's bot used its Padmé Amidala leader to attack (Using), with Chio Fain (Attacker), and chose R5-D4's B1 Security Team (Defender), each lit in IG-88's colour. Han turned on his own arrows, so the attack is drawn too. |
| ![The attack's damage](screenshots/2026-12-12-slow-mode/03-attack-damage.jpg) | **3. Numbers, in order.** The combat damage floats up from both units (−3, −1), then, one step later, "Defeated" under the −1. The defeated unit keeps its place until its "Defeated" is over, then the unit beside it closes up. The picks stay for a moment into the next player's turn. |
| ![Blast](screenshots/2026-12-12-slow-mode/04-blast-marks.jpg) | **4. Marks.** IG-88 claimed the Blast counter: a dashed outline in IG-88's colour marks each base it damaged, with the damage floating up. The marks stay until the next action changes something. |
| ![An ability's arrow](screenshots/2026-12-12-slow-mode/05-ability-arrow.jpg) | **5. An ability's arrow** (Han's own choice): R5-D4's bot used Maul (Using) on Bo-Katan Kryze (Target). The dashed arrow goes from the card whose ability dealt the damage to the card it damaged. |
| ![In-game settings](screenshots/2026-12-12-slow-mode/06-in-game-settings.jpg) | **6. The slow mode in the in-game settings,** Current Game tab, for the host to change during a game. Everyone else at the table sees it greyed out. |
| ![Accessibility](screenshots/2026-12-12-slow-mode/07-accessibility.jpg) | **7. The Accessibility tab,** new in the settings: the arrows are each player's own choice, kept on their device and off until they turn them on. |

---

## 2026-12-09 — Token stacks at the Twin Suns table

Folder: [`screenshots/2026-12-09-token-stacks/`](screenshots/2026-12-09-token-stacks/)

Karabast's token stacks (#863, merged from their `main` this session), which the fork extends from the two-player board
to the Twin Suns table. A game of bots watched as the dev user Order66, against the local engine and client, at
1600×900. Details are in `PROGRESS.md`, Session 17.

| | |
|---|---|
| ![The table](screenshots/2026-12-09-token-stacks/01-board.jpg) | **1. Round 4 of a four-player game of bots, paused.** Player 2 (top left) has two Battle Droids, drawn as one stack. Player 3's Battle Droid (top right) is another player's, so it stands on its own, as does Player 4's Clone Trooper. |
| ![The stack](screenshots/2026-12-09-token-stacks/02-stack.jpg) | **2. The stack, closer:** one card with a second peeking out behind it, and the ×2 count. A token that differs (damaged, exhausted, upgraded, chosen alone) splits off, and the stack takes the room of one unit, so the units around it stay larger. |

---

## 2026-12-07 — Watching a game of bots (development only)

Folder: [`screenshots/2026-12-07-watch-bots/`](screenshots/2026-12-07-watch-bots/)

Track B, after B4, against the local engine and client as the dev user Order66, at 1600×900. Details are in
`TRACK-B-BOTS.md`, 2026-12-07 "B4 continued".

| | |
|---|---|
| ![Watch Bots in the Test tab](screenshots/2026-12-07-watch-bots/01-test-tab.jpg) | **1. Watch Bots, in the Test tab** a dev user sees in development: three or four bots, Easy, Normal or Hard each, and 2v2 with four. Watch starts the game and opens the board as its spectator. |
| ![Paused](screenshots/2026-12-07-watch-bots/02-paused.jpg) | **2. Paused in round 1's regroup phase.** The panel on the left holds the next move, has the next bot make it (Step), and sets the wait before each move and Hard's thinking time and tries. Below, each seat's hand and resources, face up, which no other spectator sees. The log names all four seats. |
| ![Playing](screenshots/2026-12-07-watch-bots/03-playing.jpg) | **3. Playing on** in round 2. The panel collapses with the button at its top right. |
| ![Look-ahead](screenshots/2026-12-07-watch-bots/04-look-ahead.jpg) | **4. Hard's look-ahead**, added later that day: how many of its best moves Hard plays on through everyone else's next move before it chooses: 3 by default since 2026-12-09, when 1,800 fairly seated self-play games showed it winning 11 points more often than Hard not looking ahead; here at 2, set from the board, which applies from Hard's next move. |

---

## 2026-12-05 — 2v2 Twin Suns: teams in the lobby, the teammate at the table, team chat

Folder: [`screenshots/2026-12-05-2v2/`](screenshots/2026-12-05-2v2/)

Phase 8a, step 5, against the engine with bots and the self-hosted client. Source: `tools/twin-suns-2v2.js`. Details are in `PROGRESS.md`, the rules in `RULES.md` ("2v2 Twin Suns").

| | |
|---|---|
| ![Teams in the lobby](screenshots/2026-12-05-2v2/01-lobby-teams.jpg) | **1. A private Twin Suns lobby with 2v2 Teams on,** the Players panel scrolled down. Leia joined on Team 2, the smaller team, and Han moved her to Team 1. The two bots then joined Team 2. Each player has a Team 1 / Team 2 picker under their name, which only the host can change. The chat records each change. |
| ![Han's table](screenshots/2026-12-05-2v2/02-han-table.jpg) | **2. The table as Han sees it.** Teammates sit across from each other, so Leia is top right and the turns go Han, IG-88, Leia, 4-LOM. Leia's seat has the teammate marker, in Han's blue, and her hand count is a button. The log shows Han and Leia in blue and the bots in red. The Table / Team switch is at the top of the chat. |
| ![Leia's hand](screenshots/2026-12-05-2v2/03-teammate-hand.jpg) | **3. Leia's hand, opened from her seat.** The server sends a teammate's hand face up. The enemies' hands are still only counts and card backs. |
| ![Team chat](screenshots/2026-12-05-2v2/04-leia-team-chat.jpg) | **4. The team chat as Leia sees it,** after Han writes to the team. It is Han's turn, so his seat, across from her, glows blue: her side. The bots never receive the team's messages. |

---

## 2026-12-04 — Alt arts: each player's cards in the art they chose

Folder: [`screenshots/2026-12-04-card-art/`](screenshots/2026-12-04-card-art/)

Phase 6b.2, steps 3 and 4, against the engine with the alternate art catalogue and bots and the self-hosted client, serving the images made in step 2. Source: `tools/twin-suns-card-art.js`. Details are in `PROGRESS.md`.

| | |
|---|---|
| ![The Card Art setting](screenshots/2026-12-04-card-art/01-card-art-setting.jpg) | **1. Preferences → Cosmetics → Card Art,** under the card sleeves and backgrounds. Leia picks Standard. Best available is the default, so Han, who never opens it, gets that, as do the bots. |
| ![Han's view](screenshots/2026-12-04-card-art/02-han-best-available.jpg) | **2. The table as Han sees it,** after the bots' first turns, in a Twin Suns game with two bots. Han's hand is in Hyperspace art, and his leaders and the bots' leaders are in their Showcase art. Leia's leaders, top left, are standard. 15 card images on the board are alternate arts, none of them broken. |
| ![Leia's view](screenshots/2026-12-04-card-art/03-leia-standard.jpg) | **3. The same moment as Leia sees it.** Her own hand and leaders are standard. Han's cards (right) and the bots' are still in their owners' art, because everyone sees the owner's choice, as at a real table. |
| ![The same leaders in two arts](screenshots/2026-12-04-card-art/04-same-leaders-two-arts.jpg) | **4. A close-up of the leader row in Leia's view.** Both test decks happened to have The Armorer and Fennec Shand: Leia's (bottom left) in the standard art, Han's (bottom right) in Showcase. |

---

## 2026-12-03 — Track B, B3: bots in the lobby

Folder: [`screenshots/2026-12-03-bots/`](screenshots/2026-12-03-bots/)

On branch `ts/bots` in both repos, with `BOTS_ENABLED=true` on the engine. Source: `tools/twin-suns-bots-lobby.js`, run against the engine and the self-hosted client. Details are in `TRACK-B-BOTS.md`.

| | |
|---|---|
| ![Bots in the lobby](screenshots/2026-12-03-bots/01-bots-in-the-lobby.jpg) | **1. Bots in a private Twin Suns lobby,** with the Players panel scrolled down. Han, the host, has seated IG-88 on Normal and 4-LOM on Easy. Each shows "Bot · Normal" or "Bot · Easy" under its name, with a Remove button that only the host sees. The empty fourth seat offers the Easy / Normal choice and Add bot. The chat says when a bot joins. Bots are always ready, so their names are green. |
| ![Mulligan](screenshots/2026-12-03-bots/02-bots-mulligan-and-resources.jpg) | **2. The game starts.** The bots answer their own prompts a moment apart: the chat shows them choosing whether to mulligan, while Han chooses two cards to resource. |
| ![First turns](screenshots/2026-12-03-bots/03-bots-first-turns.jpg) | **3. The first turns.** Once Han has resourced, the bots resource too. IG-88 plays Tibidee Mate, 4-LOM claims the initiative and passes, and it's Han's turn. |

---

## 2026-12-03 — House rules, and more room for units

Folder: [`screenshots/2026-12-03-layout-house-rules/`](screenshots/2026-12-03-layout-house-rules/)

The user's annotated screenshot asked for each player's details to move into the empty space between their leaders and base, and for the middle of the table to shrink. Sources:
- **Boards:** `tools/twin-suns-layout-preview.js`, which draws the captured `twinSunsBoard`, `twinSunsBoard3p` and new `twinSunsHouseRules` states through `/BoardPreview`.
- **Lobby:** `tools/twin-suns-house-rules-lobby.js`, run against the engine and the self-hosted client.

| | |
|---|---|
| ![Before](screenshots/2026-12-03-layout-house-rules/01-four-players-before.jpg) | **1. Before.** Each seat had a strip along its outer edge with the name, counters, resources, hand, deck and discard. A band across the middle held the prompt and the unclaimed counters. |
| ![After](screenshots/2026-12-03-layout-house-rules/02-four-players-after.jpg) | **2. After.** Each player's details sit between their leaders and their base. The strips and the middle band are gone, so the arenas are taller. The prompt sits on the line between the halves, over the edges of the bases. The unclaimed counters moved to the bottom right, in your tray. |
| ![Three players](screenshots/2026-12-03-layout-house-rules/03-three-players-after.jpg) | **3. Three players,** with your seat across the bottom. |
| ![Lobby](screenshots/2026-12-03-layout-house-rules/04-house-rules-lobby.jpg) | **4. House Rules in a lobby.** They sit under Game Settings in the left panel; scroll the panel down to reach them. Han, the host, gives every base 10 extra HP and adds the Credit counter but not Restore (each has its own box), and the chat tells everyone. The other players see the settings greyed out. |
| ![Your turn](screenshots/2026-12-03-layout-house-rules/05-house-rules-your-turn.jpg) | **5. A game with house rules, on your turn.** Every base is tagged "+5 HP". player1 claimed the Credit counter and has 1 Credit. Plan, Blast and Restore wait above your Pass and Claim buttons; Pass is greyed out while there's a counter you can claim. |
| ![Smaller window](screenshots/2026-12-03-layout-house-rules/06-four-players-1280x720.jpg) | **6. A 1280×720 window,** four players. |
| ![Smaller window, house rules](screenshots/2026-12-03-layout-house-rules/07-house-rules-1280x720.jpg) | **7. 1280×720 with house rules.** When the tray is narrow, the "Unclaimed" label drops away and the counters stay. |

---

## 2026-12-03 — Your own card back and background

Folder: [`screenshots/2026-12-03-own-images/`](screenshots/2026-12-03-own-images/)

Chromium against the client in self-hosted mode, with a stand-in catalogue of two card backs. The uploads are made-up images: a 1200×800 "MINE" and a 2400×1350 "MY TABLE".

| | |
|---|---|
| ![Upload tile](screenshots/2026-12-03-own-images/01-upload-tile.jpg) | **1. Preferences → Cosmetics on a self-hosted server.** Next to the catalogue's card backs is a "Your Image" tile for uploading your own. The note says who sees what. |
| ![Own card back](screenshots/2026-12-03-own-images/02-own-card-back.jpg) | **2. After the upload,** your image is chosen, cut to the shape of a card. Replace and Remove sit under it. |
| ![Own background](screenshots/2026-12-03-own-images/03-own-background.jpg) | **3. The table background works the same way.** It is kept whole, scaled down to fit. |
| ![At the table](screenshots/2026-12-03-own-images/04-board-with-own-images.jpg) | **4. At the table,** your deck (bottom left) is in your own sleeve, over your own background. The other players see your deck in the default card back, over their own backgrounds. |

---

## 2026-12-03 — Playtest fixes: the three-player table and the distribution buttons

Folder: [`screenshots/2026-12-03-playtest-fixes/`](screenshots/2026-12-03-playtest-fixes/)

From the first playtest's notes. A busy three-player board drawn through `/BoardPreview` (`tools/twin-suns-distribute-preview.js`: the captured `twinSunsBoard3p` state with copies of its units, and for the distribution shots a "distribute 3 damage" prompt in place of player1's action window), at 1440×1000 unless noted.

| | |
|---|---|
| ![Before](screenshots/2026-12-03-playtest-fixes/01-three-players-before.jpg) | **1. Before.** With three players, your seat was the bottom left quarter and the bottom right stood empty. |
| ![After](screenshots/2026-12-03-playtest-fixes/02-three-players-after.jpg) | **2. After.** Your seat spans the bottom, with your leaders and base side by side in the middle. |
| ![Buttons before](screenshots/2026-12-03-playtest-fixes/03-distribute-buttons-before.jpg) | **3. Before: distributing damage among the opponents' units.** The -1 / +1 buttons under each unit were cut off by the arena (bottom row), or covered the cards below them (top row). |
| ![Buttons after](screenshots/2026-12-03-playtest-fixes/04-distribute-buttons-after.jpg) | **4. After.** While a distribution is under way, the arenas keep room below each row for the buttons, and the units shrink to fit. |
| ![Indirect damage](screenshots/2026-12-03-playtest-fixes/05-indirect-damage-own-units.jpg) | **5. Taking indirect damage** across your own units and base. |
| ![Smaller window](screenshots/2026-12-03-playtest-fixes/06-distribute-buttons-1280x720.jpg) | **6. A 1280×720 window.** The buttons are small, but every one is there. |

---

## 2026-12-03 — Phase 6b.1: card backs and table backgrounds

Folder: [`screenshots/2026-12-03-phase6b-cosmetics/`](screenshots/2026-12-03-phase6b-cosmetics/)

The self-hosted stack, with the four card backs and three backgrounds the user put in `selfhost/cosmetics/`. Four automated browsers (`tools/twin-suns-selfhost.js`): Han chooses before creating the lobby, Leia changes hers during the game, and Chewie and Lando keep the defaults.

| | |
|---|---|
| ![Home page](screenshots/2026-12-03-phase6b-cosmetics/01-home-choose-button.jpg) | **1. The home page** has a new row under your nickname: "Your card back and table background", with a Choose button. |
| ![Card backs](screenshots/2026-12-03-phase6b-cosmetics/02-choose-card-back.jpg) | **2. Choosing a card back.** Each title is the image's file name. Karabast's own card back stays as "Default". |
| ![Backgrounds](screenshots/2026-12-03-phase6b-cosmetics/03-choose-background.jpg) | **3. Choosing a table background.** The choice is kept in the browser, with the nickname. |
| ![In-game picker](screenshots/2026-12-03-phase6b-cosmetics/04-in-game-picker.jpg) | **4. During a game,** the menu's Preferences has a Cosmetics tab. Leia picks the Wicket sleeves. |
| ![Han's board](screenshots/2026-12-03-phase6b-cosmetics/05-host-board.jpg) | **5. Han's table** has his Sabine Wren background. Each opponent's deck count shows their card back: Leia's new Wicket sleeves, the default for Chewie and Lando. Han's own deck, bottom left, is in his Vader sleeves. Once cards are drawn, a small fan of up to three card backs shows each opponent's hand count too. |
| ![Leia's board](screenshots/2026-12-03-phase6b-cosmetics/06-leia-board-after-change.jpg) | **6. Leia's table, straight after her change:** her Lost And Forgotten background, her deck in the Wicket sleeves, and Han's deck in his Vader sleeves. Nobody had to reload. |

---

## 2026-12-02 — Phase 6 start: a smaller table

Folder: [`screenshots/2026-12-02-phase6-table-scale/`](screenshots/2026-12-02-phase6-table-scale/)

After the first playtest the user asked for everything to be smaller, so a full arena fits without scrolling. A busy board drawn through `/BoardPreview` (the captured `twinSunsBoard` state with extra units and a full hand), at 1440×820 and 1280×680.

| | |
|---|---|
| ![Before](screenshots/2026-12-02-phase6-table-scale/01-before.jpg) | **1. Before.** Leaders and bases take a third of each seat, so the arenas are short. The power and HP numbers are sized to the window, so on small units they swamp the card. |
| ![After](screenshots/2026-12-02-phase6-table-scale/02-after.jpg) | **2. After.** Leaders and bases are drawn small (hover for the whole card), and the arenas get the room. Each arena picks the number of columns that lets its units be largest. The numbers, tokens and base damage are sized to the card. The hand tray is lower. |
| ![Smaller window](screenshots/2026-12-02-phase6-table-scale/03-after-smaller-window.jpg) | **3. A smaller window** (1280×680). Every unit is still in view. |
| ![Hovered hand card](screenshots/2026-12-02-phase6-table-scale/04-hand-card-hovered.jpg) | **4. Hovering a hand card** grows it out over the table. The full-size preview still appears beside it. A hand of twelve fits by overlapping more. |

---

## 2026-12-02 — Phase 7a: the self-hosted server

Folder: [`screenshots/2026-12-02-phase7a-self-hosted/`](screenshots/2026-12-02-phase7a-self-hosted/)

The production build, run as `selfhost/docker-compose.yml` runs it: Caddy over HTTPS, the client, the engine in production mode, and DynamoDB Local. It used stand-in hostnames (`play.localhost`, `api.localhost`). Four automated browsers (`tools/twin-suns-selfhost.js`) played it the way friends will.

| | |
|---|---|
| ![Pick a nickname](screenshots/2026-12-02-phase7a-self-hosted/01-pick-a-nickname.jpg) | **1. First visit:** pick a nickname. Nothing else loads until you do, including when you arrive by an invite link. |
| ![Home page](screenshots/2026-12-02-phase7a-self-hosted/02-home-page.jpg) | **2. The home page** exists to start a game. It has your nickname (with a Change button) and the create-lobby form, defaulting to Twin Suns and private. There's no Karabast logo, news, public games, quick match or sign-in. Paste a deck link, or the deck's JSON. |
| ![Lobby](screenshots/2026-12-02-phase7a-self-hosted/03-lobby-with-nicknames.jpg) | **3. The lobby**, after the host shared the invite link and three friends opened it. Everyone appears under their nickname, and the lobby title is the site's placeholder name. |
| ![Game started](screenshots/2026-12-02-phase7a-self-hosted/04-game-started.jpg) | **4. The game started** for all four, each seat named by nickname. |

---

## 2026-12-01 — Phase 5b: the table layout

Folder: [`screenshots/2026-12-01-phase5b-table-layout/`](screenshots/2026-12-01-phase5b-table-layout/)

This replaces the panel board below. Every player has a quarter of the table, with you bottom left and the others clockwise in turn order. All arenas, both leaders of each player (with their text) and all four bases are in view at once. The bases sit together in the middle, around the prompt. Your hand fills a full-width tray at the bottom. Opponents show only their card counts.

Shots 1–3 come from a live game (`tools/twin-suns-4p.js`, four browsers). Shots 4–8 draw the engine's captured states through `/BoardPreview` (`tools/twin-suns-preview.js`).

| | |
|---|---|
| ![Action phase](screenshots/2026-12-01-phase5b-table-layout/01-action-phase-start.jpg) | **1. First action of the game.** The top-left player has the initiative, glows red and is marked "Their turn". The prompt names them. Each opponent's strip shows resources, hand, deck and a Discard button that opens their discard pile. Unclaimed counters wait in the middle. |
| ![After Blast](screenshots/2026-12-01-phase5b-table-layout/02-after-blast-their-turn.jpg) | **2. After claiming Blast.** The three other bases took 1 damage. The player who claimed it now holds Initiative and Blast (blue chips, since it's you), and the turn has moved on clockwise. |
| ![Your turn](screenshots/2026-12-01-phase5b-table-layout/03-your-turn.jpg) | **3. Your turn.** Your seat glows blue with "Your turn", and your leader with a usable action is highlighted. Opponents' counters are red chips in their strips. |
| ![Units and an elimination](screenshots/2026-12-01-phase5b-table-layout/04-units-and-an-elimination.jpg) | **4. Units at the table** (captured state). Each player's space and ground units are in their own arenas, with upgrades and shields. The units shrink as an arena fills. The eliminated player top left is greyed out. |
| ![Eliminated](screenshots/2026-12-01-phase5b-table-layout/05-eliminated-player.jpg) | **5. The eliminated player's view.** They are now bottom left, with the banner. |
| ![Spectator](screenshots/2026-12-01-phase5b-table-layout/06-spectator.jpg) | **6. A spectator** sees every player by seat, from seat 1. |
| ![Shared victory](screenshots/2026-12-01-phase5b-table-layout/07-shared-victory.jpg) | **7. A shared victory** (two winners filled in). |
| ![Three players](screenshots/2026-12-01-phase5b-table-layout/08-three-players.jpg) | **8. Three players.** The bottom-right quarter is left empty. |

---

## 2026-12-01 — Phase 5: the 4-player board (replaced by Phase 5b)

Folder: [`screenshots/2026-12-01-phase5-twin-suns-board/`](screenshots/2026-12-01-phase5-twin-suns-board/)

Shots 1–5 come from a live game: four automated browsers (`tools/twin-suns-4p.js`) create and join a Twin Suns lobby with
test decks and play setup and the first actions. Shots 6–9 draw the engine's captured `twinSunsBoard` state through the
client's development-only `/BoardPreview` page (`tools/twin-suns-preview.js`), for situations a short live game doesn't
reach. The cards there come from the capture, so the names are `player1`–`player4`.

| | |
|---|---|
| ![Choosing who starts](screenshots/2026-12-01-phase5-twin-suns-board/01-setup-choose-initiative.jpg) | **1. Setup.** Each opponent has a panel along the top, in turn order. The player who won the flip picks who starts with the initiative from a button per player. |
| ![Action phase](screenshots/2026-12-01-phase5-twin-suns-board/02-action-phase-start.jpg) | **2. First action of the game.** Each panel shows the opponent's base and damage, their two leaders, and their hand, deck, resource and unit counts. The board below shows your arenas against those of the outlined opponent. |
| ![After Blast](screenshots/2026-12-01-phase5-twin-suns-board/03-after-blast-their-turn.jpg) | **3. After claiming Blast.** All three opponents' bases took 1 damage. The next player's panel glows red with "Their turn", the board switches to them, and the prompt names them: "Waiting for … to take an action or pass". |
| ![Next player's turn](screenshots/2026-12-01-phase5-twin-suns-board/04-next-players-turn.jpg) | **4. The next player's view.** The opponent who claimed Blast shows Initiative and Blast chips. Counters held by the opponent on the board also sit on the board's edge. |
| ![Another opponent shown](screenshots/2026-12-01-phase5-twin-suns-board/05-looking-at-another-opponent.jpg) | **5. Looking at another opponent.** Clicking a panel shows that opponent's arenas on the board. |
| ![After an elimination](screenshots/2026-12-01-phase5-twin-suns-board/06-after-an-elimination.jpg) | **6. After an elimination** (captured state). player2 is greyed out and marked Eliminated. player3 holds Plan, and it is player4's turn. player1's units and upgrades are on the board, and player1 holds the initiative. |
| ![Eliminated](screenshots/2026-12-01-phase5-twin-suns-board/07-eliminated-player.jpg) | **7. The eliminated player's view.** A banner explains that the game ends at the end of the phase. "Keep watching" closes it. |
| ![Spectator](screenshots/2026-12-01-phase5-twin-suns-board/08-spectator.jpg) | **8. A spectator.** The spectator watches from seat 1, with every player named by seat. |
| ![Shared victory](screenshots/2026-12-01-phase5-twin-suns-board/09-shared-victory.jpg) | **9. A shared victory** (the captured state with two winners filled in). The end screen reads "Shared victory: player1 and player4" (CR 12.7), with no best-of-three conversion. |

---

## 2026-12-01 — Phase 4: a 4-player Twin Suns lobby

Folder: [`screenshots/2026-12-01-phase4-twin-suns-lobby/`](screenshots/2026-12-01-phase4-twin-suns-lobby/)

Four automated browsers: one creates a Twin Suns lobby with a test deck, and three join and load test decks. All four ready up and the owner starts the game.

| | |
|---|---|
| ![Twin Suns format option](screenshots/2026-12-01-phase4-twin-suns-lobby/01-twin-suns-format-option.jpg) | **1. Twin Suns in Create Lobby.** Best of one, Unlimited card pool. |
| ![Four-player lobby](screenshots/2026-12-01-phase4-twin-suns-lobby/02-four-player-lobby-all-ready.jpg) | **2. Four players in one lobby, all ready.** The Players column lists every opponent (scroll for the fourth), each with two leaders and an 80-card deck. The owner sees "All players ready" and can start. |
| ![Four-player game on the 1v1 board](screenshots/2026-12-01-phase4-twin-suns-lobby/03-four-player-game-on-1v1-board.jpg) | **3. The game starts for all four players.** The engine runs a real 4-player game, but the board is still the 1v1 layout, so each player sees one opponent. The 4-player board is Phase 5. |

---

## 2026-12-01 — Phase 0: the stack runs, 1v1 Twin Suns ("Faux Suns") works

Folder: [`screenshots/2026-12-01-phase0-faux-suns/`](screenshots/2026-12-01-phase0-faux-suns/)

| | |
|---|---|
| ![Karabast home page](screenshots/2026-12-01-phase0-faux-suns/01-karabast-home.jpg) | **1. Home page.** Our local copy of the Karabast client, talking to our local engine. |
| ![1v1 Premier board](screenshots/2026-12-01-phase0-faux-suns/02-1v1-premier-board.jpg) | **2. A normal 1v1 Premier game.** Two test players queued with test decks and reached the board: proof the whole stack works. |
| ![Faux Suns format option](screenshots/2026-12-01-phase0-faux-suns/03-faux-suns-format-option.jpg) | **3. Faux Suns in the format list.** Hidden on karabast.net behind a tester-only flag; available locally. |
| ![Initiative flip](screenshots/2026-12-01-phase0-faux-suns/04-faux-suns-initiative-flip.jpg) | **4. The flip for initiative.** Both players have two leaders side by side, 80-card decks, and the Plan and Blast counters on the right. |
| ![Two leaders and resourcing](screenshots/2026-12-01-phase0-faux-suns/05-faux-suns-two-leaders-resourcing.jpg) | **5. Choosing two cards to resource.** |
| ![Action phase, Pass disabled](screenshots/2026-12-01-phase0-faux-suns/06-faux-suns-action-phase-pass-disabled.jpg) | **6. First action of the round.** Pass is greyed out because counters are still available (CR 12.6.1a). |
| ![Claim menu](screenshots/2026-12-01-phase0-faux-suns/07-faux-suns-claim-menu.jpg) | **7. The Claim menu:** Initiative, Plan and Blast. |
| ![After Blast](screenshots/2026-12-01-phase0-faux-suns/08-faux-suns-after-blast.jpg) | **8. After claiming Blast.** The opponent's base took 1 damage, and the log reads "claims the Blast counter and passes". |
