# Twin Suns fork — screenshot gallery

Screenshots of the simulator as it develops, newest first. Each session that changes something visible adds a dated
folder under `screenshots/` and a section here. Screenshots come from automated browser runs (Playwright) against
the local engine and client, at 1440×1000 and saved as JPEG.

Phases 1–4 are engine and server work: they have no new visuals, and their progress shows up in tests (see
`PROGRESS.md`). The 4-player board arrives in Phase 5.

---

## 2026-12-01 — Phase 5: the 4-player board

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
