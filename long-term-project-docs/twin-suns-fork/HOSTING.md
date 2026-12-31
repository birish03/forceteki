# Hosting a private playtest server

Plan written 2026-12-02. Goal: the user and 3 friends, none of them local, play Twin Suns on our fork from their own browsers.
This is the minimal version of roadmap Phase 7 (now **Phase 7a**), brought forward so playtests can start. Branding, our own
card-image storage and polish stay in Phase 7.

## The shape of it

One small cloud server (a DigitalOcean droplet) runs everything with Docker Compose:

```
 friends' browsers
        │  https
        ▼
 ┌──────────────────────── droplet ────────────────────────┐
 │  Caddy (ports 80/443, automatic HTTPS certificates)      │
 │    play.<domain> ──► client  (Next.js, port 3000)        │
 │    api.<domain>  ──► engine  (forceteki, port 9500;      │
 │                               HTTP API + socket.io /ws)  │
 │  engine ──► DynamoDB Local (accounts, decks, settings;   │
 │             a disk volume, never exposed to the internet)│
 └──────────────────────────────────────────────────────────┘
 Card images still load from Karabast's public image bucket (see Caveats).
```

- **Two subdomains of one domain.** Both the client and the engine have `/api/...` routes, so they can't share one hostname.
  Using subdomains of the same domain keeps sign-in cookies working across both.
- **Engine in production mode**, not development mode. Development mode loads the test harness, the dev sign-in accounts and
  debug pipeline tracing. Production mode normally wants AWS DynamoDB. Instead it points at **DynamoDB Local** through the
  AWS SDK's `AWS_ENDPOINT_URL_DYNAMODB` override, the same way the repo's own `npm run docker-run` already tests it. No AWS
  account is needed.
- **Code goes onto the server by `git clone`** (both forks are public), and images are built **on the droplet**. A deploy is one
  script: pull, refresh card data, rebuild, restart.

## What has to change in code first (Claude, Phase 7a)

Production mode assumes it is karabast.net in a few places. None of these are large:

| Where | Today | Change |
|---|---|---|
| Engine `GameNodeConfig` | Lobby and spectate links point at `https://karabast.net` | `CLIENT_BASE_URL` env var, so a private lobby's invite link points at `https://play.<domain>` |
| Engine `GameNodeConfig` | Anonymous chat and spectating are dev-only; public games have action timers | Env switches for a private server: allow anonymous chat and spectating, timers off |
| Engine CORS | Allows karabast.net and localhost | Already configurable: `ADDITIONAL_CORS_ORIGINS=https://play.<domain>` (env only) |
| Client `auth.ts` | Sign-in cookies are set for `.karabast.net` | `COOKIE_DOMAIN` env var (`.<domain>`) |
| Client deck import | Several deck sites only allow karabast.net in the browser (CORS); the server-side proxy is dev-only | Turn the proxy on for self-hosting: a plain server-side fetch, limited to the known deck sites, with no pretending to be karabast.net |
| Client | No Docker image | `Dockerfile` (Next.js standalone build; the engine URL is baked in at build time) |
| New deploy files | — | `docker-compose.yml`, `Caddyfile`, `.env` template, a one-off step that creates the database table, `deploy.sh` |
| Identity (7a.2) | Anonymous players are named "anonymous 3dea2c"; account sign-in via next-auth | **No accounts.** Each player types a nickname, remembered in their browser, checked by the engine (length, profanity filter, unique in the lobby). Sign-in is hidden. |
| Home page (7a.3) | Karabast home: logo, quick match, public games, news | Lobby-first page: nickname, Create lobby (Twin Suns, private, deck link), how to join by link. No Karabast branding, apart from a "Built on Karabast (MIT)" credit and a fan-project disclaimer in the footer. |

Also checked:
- Twin Suns lobbies need no feature flag. Faux Suns stays hidden.
- Karabast stats are already skipped for Twin Suns.
- Discord webhooks and the stats-site keys get placeholder values, as the repo's own Docker test does.

## What the user does (can start now, in parallel)

1. **Domain.** Buy a cheap domain (around $10–15 a year at Cloudflare, Porkbun or Namecheap), or use one you already own.
   - HTTPS is required: sign-in cookies are marked secure in production.
   - Pick two names, for example `play.example.com` and `api.example.com`.
2. **Droplet.** Create it on DigitalOcean:
   - Ubuntu 24.04 LTS, Basic plan, **2 vCPU / 4 GB RAM** (about $24 a month), in a region near most of the players.
   - Add your **SSH key** when creating it (no password logins).
   - It can be resized later.
3. **DNS.** Add two **A records**, `play` and `api`, pointing at the droplet's IP address.
4. **Firewall.** Use a DigitalOcean Cloud Firewall on the droplet that allows inbound **22 (SSH), 80 and 443** only.
   - Caddy needs 80 to obtain certificates.
   - The engine, client and database ports stay closed to the internet.
5. **Install Docker** on the droplet, logged in over SSH:
   ```bash
   curl -fsSL https://get.docker.com | sh
   ```
   Then add a 4 GB swap file, so compiling the engine image doesn't run out of memory. Follow DigitalOcean's "How To Add Swap
   Space on Ubuntu" guide.
6. **No sign-in setup.** By decision (roadmap 7a.2) there are no accounts. Players pick a nickname, so no Discord or Google app is needed.
7. **Tell Claude the two hostnames** (not secrets), so the templates can be filled in. Secrets (`NEXTAUTH_SECRET`, `INTRASERVICE_SECRET`) are generated on the droplet and go only in its `.env` file, never into chat.

## Deploying

The deploy files are in `selfhost/` in the engine repo:
- `docker-compose.yml`
- `Caddyfile`
- `.env.example`
- `deploy.sh`

Deploy from `main` (the default in `.env.example`). A server set up before the merge has `BRANCH=claude/jolly-edison-2jsz8g` in its `.env`, and one that played the bots before they were merged has `BRANCH=ts/bots`: change either to `main`.

On the droplet, logged in over SSH, put both repos side by side in your home folder:

```bash
git clone https://github.com/birish03/forceteki.git
```

```bash
git clone https://github.com/birish03/forceteki-client.git
```

```bash
cp forceteki/selfhost/.env.example forceteki/selfhost/.env
```

```bash
openssl rand -base64 32
```

Run that last command twice, for two different secrets. Then edit `forceteki/selfhost/.env` (for example with `nano`):
- `PLAY_HOST` and `API_HOST`: the two hostnames;
- `COOKIE_DOMAIN`: the parent domain with a leading dot, for example `.example.com`;
- `NEXTAUTH_SECRET` and `INTRASERVICE_SECRET`: the two secrets;
- `BOTS_ENABLED` (optional, `false` unless set): `true` lets the host of a private Twin Suns lobby fill its empty seats
  with bots (Track B, `TRACK-B-BOTS.md`).

Caddy (in the stack) serves HTTPS and gets its own Let's Encrypt certificates, so the droplet must not run another web
server on ports 80 and 443. If nginx or apache is installed (for example from a certbot tutorial), stop it first:

```bash
systemctl disable --now nginx
```

Both hostnames (`PLAY_HOST` and `API_HOST`) need DNS records pointing at the droplet.

Then build and start everything:

```bash
forceteki/selfhost/deploy.sh
```

`deploy.sh`:
1. pulls both repos (the branch in `.env`);
2. downloads the card data in a Node container, so the droplet needs no Node install;
3. converts the card backs and table backgrounds in `selfhost/cosmetics/` (see its README), also in a Node container;
4. fetches the alternate card art (Hyperspace, Showcase, Prestige, promos) from the official image server and converts
   it, also in a Node container (`selfhost/card-art-tool/`). The first deploy fetches all of it, about 3,900 images in a
   few minutes; later deploys fetch only new printings. It keeps about 1 GB in `selfhost/card-art-build/`: the
   converted images and the downloaded originals, and `catalogue.json`, the list of arts the engine picks from. A failure
   here only warns: the server keeps the art it has;
5. packs the players' profiles and decks (`selfhost/profiles/`) into `selfhost/profile-backups/`, if there are any (see
   "Profiles and decks");
6. builds the engine image, then the client image, one at a time so they don't compete for memory. Neither build
   type-checks: the engine uses `npm run build-transpile`, which emits exactly the JavaScript a full `tsc` does (checked
   file by file) in seconds and with little memory, and the client skips Next's type check. The code is type-checked in
   CI and on development machines instead. A full `tsc` needs about 2.5 GB on its own, which is what failed on the
   droplet. The client build still needs about 2 GB, so keep the swap file; `deploy.sh` warns when memory plus swap is
   under 3 GB;
7. starts Caddy, the client, the engine and DynamoDB Local.

On first start the engine's table is created, and Caddy obtains the HTTPS certificates. DNS must already point at the droplet.
On every start the database step loads the list of card backs and backgrounds, and Caddy serves their images from the play
site under `/cosmetics/`. A deploy that changes that list also restarts the engine, which would otherwise keep the old list
for up to an hour, and Caddy. Caddy also serves the alternate card art from the play site under `/card-art/`. The engine
reads the catalogue of arts at startup (`CARD_ART_CATALOGUE`, mounted read-only from `selfhost/card-art-build/`), so a
deploy that changes it restarts the engine too. Each player picks Best available, Random alt or Standard in Preferences →
Cosmetics → Card Art (kept in their browser, Best available until they choose); it applies from their next game.

`deploy.sh` updates itself when it pulls, then carries on with the new copy, so a deploy always runs the steps of the code
it deploys.

To see what's running and read the logs:

```bash
docker compose --project-directory forceteki/selfhost ps
```

```bash
docker compose --project-directory forceteki/selfhost logs -f engine
```

**Checked before handing over (2026-12-02):** the whole stack was built and run in Claude's container with stand-in hostnames (`play.localhost` and `api.localhost`, with Caddy's local certificates). What worked:
- HTTPS for both hostnames;
- the engine's health check;
- the client page loading and talking to the engine;
- the development-only routes (test decks) being absent.

**Deploy between sessions, not during one.** Lobbies and games live in the engine's memory, so a restart ends any game in
progress. Nicknames are in each player's browser, and decks there and in the profiles (below), so a restart doesn't lose
them. The database holds only server
settings and the list of card backs and backgrounds: production mode reads them at startup, and that is why DynamoDB Local
stays in the stack even without accounts. Each player's chosen card back and background are kept in their browser too.

## How the friends play

1. The host opens `https://play.<domain>` and types a nickname the first time.
2. The host creates a lobby:
   - **Create lobby**: Twin Suns and private are the defaults;
   - chooses a deck they built in the deck builder, or pastes their **swudb deck link** (a Twin Suns deck: two leaders, Twin
     Suns deck rules);
   - copies the lobby's invite link into the group chat.
3. Each friend opens the link, types a nickname the first time, pastes their swudb link, and presses Ready.
4. The host starts once 3 or 4 players are in.
5. In-game chat works with nicknames. Voice on Discord alongside works well too.

The friend flow, the nickname and the home page were checked end to end with four browsers against the production build (`tools/twin-suns-selfhost.js`; screenshots in `GALLERY.md`).

**Sealed and Draft** (`tools/limited-friends.js`):
1. The host clicks **Open packs** on the home page, picks a set, and then **With friends** under Sealed or Draft.
2. The host sends the invite link, and chooses the number of players (2 to 8), whether bots take the empty seats, and free
   play, Swiss or a bracket. Then they start once everyone is there.
3. Everyone builds a deck, and plays the others at the table: **Play it**, then a friend (who has to accept) or a bot. In a
   tournament, the match to play is on top.
4. After a game, **Back to my deck** goes back to the same cards.

Showcase leaders and Prestige cards are in the packs only on a server with the art catalogue, which the droplet has.

A deploy restarts the server, and that ends every table. Don't deploy in the middle of a draft.

**What was easy to miss:**
- Nothing needs installing on the friends' side; it is all in the browser.
- The test-deck buttons only exist in development builds, so everyone needs a real deck link before game night.
- A desktop or laptop screen is needed. The Twin Suns table isn't laid out for phones yet.

## Running it

- **Updates:** `./deploy.sh` (a few minutes; most of it is installing the client's packages and building it).
- **Costs:** the droplet about $24 a month, plus the domain. DigitalOcean bills a droplet even while powered off. To pause
  spending between playtest seasons, take a snapshot and destroy it (snapshots cost cents).
- **New card backs or backgrounds:** add the images to `selfhost/cosmetics/` on GitHub, then `./deploy.sh`. These are the
  shared ones everyone at the table sees. A player can also upload their own in Preferences → Cosmetics; it stays in their
  browser, only they see it, and nothing is stored on the server.
- **Backups:** the players' profiles and decks are the only thing on the server worth keeping (see "Profiles and decks").
  Nicknames and cosmetics choices live in the players' own browsers, and the code is on GitHub. Rebuilding the droplet from
  scratch is the deploy steps again, and then putting the profiles back.
- **Security:** keep the droplet patched (enable unattended-upgrades), SSH keys only, and only 80/443/22 open. Don't advertise
  the URL; it is meant for friends.

## Profiles and decks

A player can make a profile (their name at the top right of the home page) to have their deck builder decks on any device.
It opens with three cards picked in order from twelve, once per device. It is a light lock for deck lists among friends,
not an account: after six wrong tries it stays shut for 15 minutes, and everyone with a profile can see and copy the
others' decks. Who sits where in a game doesn't depend on it.

The server keeps them as plain files in `selfhost/profiles/`. A deck is also kept in the browsers it was opened in.

On the droplet:

```bash
forceteki/selfhost/profiles.sh list
```

```bash
forceteki/selfhost/profiles.sh reset "Luke"
```

```bash
forceteki/selfhost/profiles.sh delete "Luke"
```

`reset` is for a friend who forgot their cards: whoever opens that profile next picks new ones, so tell them to do it
soon. `delete` removes the profile and its decks from the server for good.

**Backups:** each deploy first saves a copy as `selfhost/profile-backups/profiles-<date>-<time>.tgz`. Nothing removes old
ones; they are small. They are on the same droplet, so copy one to the PC now and then (in PowerShell, with the droplet's
address):

```powershell
scp -r root@<droplet>:forceteki/selfhost/profile-backups .
```

To put a backup back, on the droplet, with nobody building a deck. The current folder is set aside, not deleted:

```bash
cd ~/forceteki/selfhost && docker compose stop engine && mv profiles profiles-before
```

```bash
tar -xzf profile-backups/profiles-<date>-<time>.tgz && docker compose start engine
```

## The Diplomats: the model on the PC, over Tailscale (Track L, L5)

The Diplomats (K-2SO, IG-88, L3-37: bots that talk at the table) need a language model, and the droplet is far too small to
run one. The model stays on the user's PC, and the droplet reaches it over Tailscale, a private network between the two:

```
 droplet: engine ── Tailscale ──► PC: port 11435 ──► model gate (127.0.0.1:11435) ──► Ollama (127.0.0.1:11434), Gemma
```

- **The switch is Tailscale's, on the PC:** Connect and Disconnect in its tray menu. The engine checks every 10 seconds that
  the model answers, and the Add bot menu offers the Diplomats only while it does: within about 15 seconds of Connect they
  are offered, and of Disconnect (or the PC asleep or off) they are not. A Diplomat already at a table when the model goes
  stays, says nothing more and plays on as Hard.
- **The droplet can use the model and nothing else on the PC.** Tailscale's rules let it reach one port of the PC, the
  gate's, which passes on only the two things a Diplomat asks: the list of models (the engine's check) and questions for
  Gemma, two at a time at most. Ollama's other requests (downloading, deleting or making models) are refused, and Ollama
  itself, port 11434, can't be reached from the droplet. If someone took over the droplet, the most they could do to the PC
  is ask Gemma questions.
- **What goes to the PC:** what the players say to a Diplomat in chat, and what is on the table, as the Diplomat sees it.

### What the user does (once)

1. **A Tailscale account** (free): https://login.tailscale.com/start, with any sign-in.
2. **On the PC:** install Tailscale for Windows from https://tailscale.com/download/windows (the installer downloads about
   165 MB) and sign in. Its address on the tailnet, `100.x.y.z`, is in its tray menu and in the admin console's Machines page.
3. **Tailscale's rules** (admin console, Access controls): add the droplet's tag and the PC's address, and replace the rule that
   lets every device reach every other with these two:

   ```jsonc
   "tagOwners": { "tag:game-server": ["autogroup:admin"] },
   "hosts": { "model-pc": "100.x.y.z" },   // the PC's address
   "grants": [
       // the user's own devices reach each other, and the droplet
       { "src": ["autogroup:member"], "dst": ["*"], "ip": ["*"] },
       // the droplet reaches the model gate on the PC, and nothing else
       { "src": ["tag:game-server"], "dst": ["model-pc"], "ip": ["tcp:11435"] },
   ],
   ```

   (An older tailnet has `"acls"` rather than `"grants"`: replace its `{"action": "accept", "src": ["*"], "dst": ["*:*"]}`.)
4. **On the PC, once:** have Tailscale forward the gate's port to the gate. It keeps this through restarts (if it asks to
   turn on Serve for the tailnet, follow its link):

   ```powershell
   tailscale serve --bg --tcp 11435 tcp://127.0.0.1:11435
   ```
5. **On the PC, while the Diplomats may play:** the gate, from the engine's folder with its build, and Ollama with Gemma:

   ```powershell
   node scripts/model-gate.js --model gemma4:12b
   ```

   It listens on the PC only, so it may as well run whenever the PC is on (a shortcut in the Startup folder), and Tailscale stays
   the one switch.
6. **On the droplet:** install Tailscale (about 40 MB) and join the tailnet as the game server, keeping the droplet's own DNS:

   ```bash
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up --advertise-tags=tag:game-server --accept-dns=false
   ```

   It prints a link: open it and sign in. A tagged device stays signed in (no key expiry).
7. **The droplet's `.env`:** `BOTS_ENABLED=true`, and `LLM_BOT_ENDPOINT=http://100.x.y.z:11435/v1` with the PC's address
   (`.env.example` has the rest). Then `./deploy.sh`.
8. **Check it, from the droplet,** with the PC connected and the gate running:

   ```bash
   curl -s http://100.x.y.z:11435/v1/models                     # the PC's models: the gate answers
   curl -s -m 5 http://100.x.y.z:11434/ || echo "no answer"     # Ollama itself: no answer, as the rules say
   docker compose --project-directory ~/forceteki/selfhost logs engine | grep "language model"
   ```

   The engine's log says "the language model answers, so Diplomat bots are offered" (its container reaches the tailnet
   through the droplet). Disconnect on the PC, and within 15 seconds it says they are not.

## Caveats

- **Card images** are still served from Karabast's public S3 bucket. That's fine for a handful of friends, but moving to our
  own image storage is part of Phase 7 before anything wider. A courtesy note to the Karabast maintainers would be good.
- **Branding:** until 7a.3 lands, the site still says Karabast and links its Terms page to karabast.net. After 7a.3 only the
  "Built on Karabast (MIT)" credit remains.
- **Undo** with three or four players, and in 2v2, happens at once and needs nobody's approval, whatever undo mode the lobby
  has (`MultiplayerUndo.spec.ts`). Two-player games keep the approval.
