# Twin Suns fork — progress log

**Start here every session:**
1. Read the newest entry below.
2. Do its "Next" item.
3. Add a new dated entry before you finish.

Plan: `ROADMAP.md`. Rules and status: `RULES.md`.

## Session start checklist
- Use Node 26 (`.tool-versions`). If the environment setup script didn't install it: download `node-v26.12.1-linux-x64.tar.xz` from nodejs.org into `~/.local` and add it to `PATH`.
- `npm install`
- `npm run check-card-data`. If it fails, run `npm run get-cards`; this needs host `admin.starwarsunlimited.com`, which the `swu-twin-suns` cloud environment allows.
- Merge upstream `main` at the start of each phase (`git fetch upstream main && git merge upstream/main`).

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
