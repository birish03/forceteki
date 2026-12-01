# Twin Suns fork — screenshot gallery

Screenshots of the simulator as it develops, newest first. Each session that changes something visible adds a dated
folder under `screenshots/` and a section here. Screenshots come from automated browser runs (Playwright) against
the local engine and client, at 1440×1000 and saved as JPEG.

Phases 1–4 are engine and server work: they have no new visuals, and their progress shows up in tests (see
`PROGRESS.md`). The 4-player board arrives in Phase 5.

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
