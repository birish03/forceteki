# Brainstorm: beyond the private Twin Suns site

Started 2026-12-08 (session 12). This is where ideas are talked through **before** they become phases in `ROADMAP.md`.
Nothing here is decided until it says "decided (user, date)" and has moved into the roadmap. Each idea has what it is, a
reality check, how it would build on what we already have, a rough size, and open questions.

Who said what is marked: **(user)** for the user's ideas and decisions, **(Claude)** for suggestions still waiting on
the user.

## The ideas as given (user, 2026-12-08)

1. **Bots for single-player play** in the 1v1 formats: Premier, Eternal and so on.
2. **A deck simulator**, for Premier only at first. One bot plays my deck, ideally told how to play it. The other bot
   plays a list of decks in turn, and I see the results.
3. **Draft and sealed**: opening packs and pulling cards from them.
4. **Going public**, with its own name, community, public servers and queues, like Karabast but clearly not a copy of it.
   It could offer the deck simulator, private bot lobbies (Twin Suns, Premier, Eternal), and draft and sealed.
5. **Paying its way legally**, through something like Patreon, since we can't sell access to FFG's product.

---

## A. Bots in the 1v1 formats

**What we have.** The bot reads the same prompt a browser gets (`BotChoices`) and sees the board through `BotBoardView`,
which already works from a *list* of opponents. Two things keep it to Twin Suns:
- the lobby gate: `Lobby.botsAllowed` needs `formatUsesElimination`, which is true only for Twin Suns;
- the self-play runner: `SelfPlay` takes `format` and `playerCount`, but `scripts/bot-selfplay.js` doesn't expose the
  format.

**The work**
- Let bots into private 1v1 lobbies: Premier, Eternal, Open and Limited.
- **Give the bot a real deck.** A random legal pile (`TestDecklistBuilder`) is poor practice. Options:
  - the host pastes the bot's deck link, the same way a player pastes their own;
  - a curated gauntlet of meta decks, loaded from a manifest in `selfhost/` (the same pattern as the cosmetics);
  - random as a fallback.
- **Tune for 1v1** (Claude). The Twin Suns judgement doesn't apply. What matters is initiative timing: taking it means
  passing for the rest of the phase. In 1v1 a person sees every bad move, so the bar is higher than at a four-player
  table.
- **Measure differently.** Rules bot against random bots (98%) says little. Use rules-against-rules mirrors and check
  each seat.

**Size.** About one session for the gate, the decks and two-player self-play. Tuning carries on after that.

---

## B. Deck Lab: simulate my deck against a gauntlet

The most distinctive idea, and most of its engine exists. `SelfPlay` already does these:
- plays whole seeded games headless, each in its own process with a timeout;
- replays any game exactly from its seed;
- rotates seats so every strategy plays every seat;
- reports win rates with a 95% interval, and can write JSON.

### Reality check 1: the bot is half the result (Claude)

A simulated win rate measures **deck plus pilot**, not the deck alone.
- **Easy for a simple bot:** decks that curve out, attack and trade.
- **Hard for a simple bot:** decks that win by holding cards, sequencing and timing, or that lean on complicated leaders
  and control swaps. A control deck will look worse than it is.

Both sides use the same bot, so the bias partly cancels, but not fully: it depends on the deck. The report must say so
plainly. The ways to narrow the gap are the pilot plans below and, later, lookahead (B4).

### Reality check 2: games needed (Claude)

The 95% interval on a roughly even matchup:

| Games per matchup | Interval |
|---|---|
| 50 | ±14 points |
| 100 | ±10 points |
| 400 | ±5 points |
| 1,000 | ±3 points |

"60% after 50 games" can't be told apart from a coin flip. Lots of games are cheap only while the bot is fast, which
keeps lookahead out of big runs.

### Reality check 3: compute (Claude)

- **Unmeasured for 1v1.** A 4-player game took 5–11 s; a 1v1 game is probably faster. A first spike should time it.
- **A guess:** 10 decks × 100 games at about 3 s a game is roughly 25 minutes on the droplet's two cores.
- **Fine for one person; it adds up in public.** Simulations must run in a separate, low-priority worker with a queue
  and per-user limits, so they never slow live games.
- **A bigger option for later:** run the engine in the player's browser (a Web Worker). The server would then pay
  nothing for simulations. It's a real project, since the engine assumes Node in places, but it changes the cost
  picture.

### What a simulation measures well, however good the bot (Claude)

These are "goldfish" numbers. They depend on the deck far more than on the pilot:
- mulligan rate, and what opening hands look like;
- how often you can spend your resources each round (curve hits);
- dead cards, still in hand at the end;
- the round the leader deploys;
- how many rounds an unopposed deck takes to kill (pure goldfish);
- the chance of seeing key card X by round N.

These may be the most trustworthy part of the report.

### Telling the bot how to play: three layers, cheapest first (Claude)

1. **Archetype preset:** Aggro, Midrange, Control or Tempo. Each is a set of weights in `BotEvaluation`: how much base
   damage counts against trades, how readily removal is spent, when the leader deploys. These weights exist already.
2. **Card notes for the deck:**
   - mulligan keepers;
   - resource priority: resource these first, never resource these. In SWU, what you resource matters a lot;
   - hold-for rules: keep this removal for a unit costing 5 or more;
   - don't play before round N;
   - cards that go together.
3. **A plan in plain English:** an LLM turns it into layers 1 and 2, **once per deck**. The fast bot then plays every
   game. This is B5 recast: the LLM writes the plan instead of making every move. It costs pennies a deck, not a
   game.

### The report (Claude)

- **Matchup table:** win rate with interval, played and drawing first.
- **Goldfish numbers**, as above.
- **Per card:** the round it is usually played, and the win rate when drawn against when not. The second is marked as
  a correlation, not a cause.
- **"Watch game 37":** seeds already replay exactly, so a step-through viewer in the client is possible later.

### Stages (Claude)

| Stage | What | Notes |
|---|---|---|
| D1 | CLI: my decklist against decklists, 1v1 Premier | Useful at once for the user's own testing; needs A's self-play changes |
| D2 | Pilot plans: presets, then card notes | Measure: does a plan move results the way a good player would expect? |
| D3 | Goldfish numbers and an HTML report | |
| D4 | Web page and a simulation job queue | Needed before anyone but the user can use it |
| D5 | Plain-English plan to pilot plan, via an LLM | Optional |
| D6 | Twin Suns simulations: my deck against three from the gauntlet | Optional |

---

## C. Limited: sealed and draft

**What we have**
- The **Limited** format and its deck rules are upstream (`SwuGameFormat.Limited`, `DeckValidator`, a best-of-one match
  configuration).
- **Missing:** rarity in our card data. `fetchdata.js` keeps no rarity, and it drops variants. Our own script, like
  `selfhost/card-art-tool/build-variant-map.js`, can read rarity for each printing from the card API, kept apart from
  `fetchdata.js` so upstream merges stay cheap.

**The pieces**
1. **Pack generator.** Each set's booster layout: a leader, a base, commons, uncommons, a rare or legendary, and a
   foil, with Hyperspace replacements in later sets. FFG doesn't publish the exact odds, so ours are community
   estimates and the site must say "approximate". Seeded, so it can be tested.
2. **Sealed.** Open six packs into a pool, then build a deck from it in the client:
   - pool view, filter by aspect and cost;
   - choose a leader and a base;
   - 30 cards or more.

   Then play a bot or a friend in a Limited lobby. A bot needs to build its own sealed deck: pick the aspect pair with
   the most playable cards, then fill the curve.
3. **Draft.** A pod of up to 8: 3 packs, pick and pass, a timer, bots in the empty seats.
   - A bot picks by card rating and by the aspects it has committed to.
   - Ratings start from a simple rule. Later they could come **from Deck Lab simulations**, ratings no one else has.
4. **Opening packs.** The reveal: rarity, foil shimmer, the moment of the pull.

**Reality checks (Claude)**
- **Most of the work is client UI:** the pool deck builder and the draft table. The engine side is small.
- **A live draft needs 8 people at once,** which means a community. So start with **solo draft**: you and 7 bots, then
  play your deck against the bots' decks. That needs nobody else.
- **Legal: packs must never be monetized or made valuable.**
  - No paid packs, no extra packs for supporters, no collection that carries over, no trading.
  - Packs exist only for one sealed or draft event.
  - A persistent collection would be a digital version of FFG's actual product, and paid random packs fall under
    loot-box laws in some countries.
  - Frame it as **practice for prereleases and sealed events.**
- **Images:** pack opening needs every card's image, foils included, so our own image storage (Phase 7) comes first.

---

## D. Going public

### Being different from Karabast (Claude)

**Don't compete with Karabast for 1v1 ranked queues.** Karabast has the players; a queue's worth is who's in it, and
an empty queue kills a new site. Instead, be the **lab and the table**, for practice and for groups:
- **Alone:** bots in every format; sealed and draft against bots.
- **Deck Lab:** nobody else has it.
- **With friends:**
  - Twin Suns for 3–4, and 2v2;
  - house rules;
  - private tables by invite link, playable without an account.
- **Public queues later,** once there's a community to fill them.

Note: Karabast's PR #3226 plans N-player games upstream, so Twin Suns alone won't set us apart forever. Deck Lab and
Limited with bots would.

**Our relationship with Karabast.**
- MIT allows the fork. We keep their license notice and never use their name or logo; the 7a.3 work already removed
  them.
- **Goodwill still matters.** Tell the maintainers before launch.
- **Send engine fixes upstream.** The multiplayer crash fixes from bot fuzzing are an example. That's good citizenship,
  and it keeps our merges cheap.
- We could present ourselves as a companion: "Karabast for ladder, us for practice and groups."

### Legal: where we stand (Claude; not legal advice, so see a lawyer for an hour before launch)

- **Who owns what.** Lucasfilm (Disney) owns Star Wars. FFG (Asmodee) publishes Star Wars: Unlimited under license. No
  published license gives fans rights to Star Wars material.
- **Fan simulators exist because they're tolerated,** and that tolerance rests on being free and non-commercial.
  - Karabast's Terms page calls it "a free, non-commercial, open-source fan project designed for online playtesting".
  - Z-Man Games, another Asmodee studio, publishes an IP policy saying fan creations must be for personal use or
    freely shared, never sold.
- **FFG's own policy.** FFG publishes "Guidelines for Community Use of Our Intellectual Property" (PDF, August 2024).
  Its host was blocked from this session, so **read it before deciding anything public.** Search results say it covers
  online versions of FFG games and asks that fan creations be free and labelled unofficial. They don't say whether it
  covers licensed lines like Star Wars.
- **Take-down ready.** Assume FFG or Disney may ask us to stop at any time. A switch to turn the site off, and no
  promises to supporters that depend on it staying up.

### Paying its way (Claude)

**A donation isn't a sale.** The line to hold: **nobody pays for gameplay.**
1. Every mode, feature and simulation limit is the same for everyone. No paywalled modes, no "supporters get more
   simulations".
2. Supporter perks are **social, plus cosmetics we own**:
   - card backs and backgrounds in original art that isn't Star Wars;
   - a name badge or colour;
   - a Discord role and credits;
   - a vote on what to build next.
3. **Never sold:** packs, cards, alt arts, or anything that looks like the product.
4. **No ads.** Ads make it commercial.
5. **Show the costs.** Patreon, Ko-fi or GitHub Sponsors, with a public page of server costs.
6. **Once money comes in,** a small LLC (limited liability, taxes) is worth asking a lawyer or accountant about.

### Alt arts in public (Claude)

The alt arts are FFG's art, served by us. For friends that's the same exposure as the standard art; in public it's
more. **Decide whether alt arts stay on private servers only.**

### Name and brand (Claude)

- Fully original. Nothing with "Star Wars", "Unlimited", "Jedi", "Sith" or other Lucasfilm terms. (Even "Karabast" is a
  Star Wars Rebels word.)
- Check the US trademark database and the domain before choosing.
- An "unofficial fan project" disclaimer on every page, as now.

### What a public site needs that ours doesn't have (Claude)

| Need | Notes |
|---|---|
| Accounts again | Phase 7: Discord or Google sign-in (inherited from Karabast). Keep nickname-only play for private tables? |
| Database | AWS DynamoDB on demand (cheap at small scale), or DynamoDB Local on the droplet with backups. Accounts mean data we must not lose. |
| Card images | Our own storage behind a CDN such as Cloudflare. Stop loading from Karabast's bucket. |
| Terms and privacy policy | Sign-in means personal data, so GDPR and CCPA apply. A minimum age of 13 (COPPA): Star Wars has young fans. |
| Moderation | Karabast's chat filter, reports and mod tools come with the fork. Someone has to answer the reports. |
| Capacity | Measure how many games a droplet holds. Simulations go on their own worker. Rough start: $50–100 a month plus the domain. |
| Community | A Discord server, a changelog, a feedback channel. |

---

## A suggested order (Claude, for the user to change)

1. **A: bots in 1v1.** Small, opens solo Premier and Eternal, and is the base for Deck Lab.
2. **Deck Lab D1–D3, as a command-line tool.** Useful to the user right away, and it shows early whether the pilot
   problem makes the results misleading.
3. **No code, in parallel:**
   - read FFG's policy;
   - shortlist names and check them;
   - talk to the Karabast maintainers;
   - maybe ask FFG directly.
4. **Sealed against bots:** the pack generator plus the pool deck builder.
5. **Public beta:**
   - accounts and our own images;
   - legal pages;
   - Patreon;
   - the Deck Lab web page and job queue (D4).
6. **Draft pods and public queues,** as the community grows.

## Open questions for the user

1. **Who is it for, and when?** The friend group plus Deck Lab for now, or a public launch within months? This decides
   how soon accounts, legal pages and costs matter.
2. **Deck Lab**
   - Premier 1v1 only at first?
   - How would you like to tell the bot your plan: presets, card notes, plain English?
   - What do you want from a result: the win-rate table, or the goldfish numbers too?
3. **Gauntlet decks:** your own pasted lists, or a curated meta list we maintain?
4. **Limited:** sealed first, or draft first? Solo draft against bots acceptable as the first draft?
5. **Public**
   - Comfortable with "nobody pays for gameplay", supporters get cosmetics and credit?
   - Willing to talk to the Karabast maintainers, and maybe FFG, before launch?
6. **Alt arts:** keep them on private servers only once there's a public site?
7. **Name:** any ideas yet? Any themes to avoid?

## Sources (2026-12-08)

- Karabast's Terms page: `forceteki-client/src/app/Terms/page.tsx`.
- FFG, [Guidelines for Community Use of Our Intellectual Property (PDF, 2024)](https://images-cdn.fantasyflightgames.com/filer_public/51/c8/51c8035b-240e-4a12-8ab6-a7b34b97c819/ip_policy_2024_aug20.pdf). Not read: the host is blocked from this session.
- [Z-Man Games IP policy](https://www.zmangames.com/en/more/ip-policy/), another Asmodee studio: fan creations are free, never sold.
- [FFG terms of use](https://www.fantasyflightgames.com/terms-of-use/).
