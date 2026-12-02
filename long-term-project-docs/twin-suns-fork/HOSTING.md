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
6. **Sign-in, optional but recommended.**
   - Without it, everyone plays **anonymously** as "anonymous 3dea2c"-style names, which is confusing with four players.
   - With **Discord sign-in**, everyone picks a real username:
     - create an application at discord.com/developers;
     - under OAuth2, add the redirect `https://play.<domain>/api/auth/callback/discord`;
     - keep the **client ID and secret** for the server's `.env`.
   - Never paste secrets into chat. They go only in the `.env` file on the droplet.
7. **Tell Claude the two hostnames** (not secrets), so the templates can be filled in.

## Deploying (once the Phase 7a code is merged)

On the droplet:

```bash
git clone https://github.com/birish03/forceteki.git
```

```bash
git clone https://github.com/birish03/forceteki-client.git
```

Then fill in the `.env` from the template:
- the hostnames;
- `NEXTAUTH_SECRET` and `INTRASERVICE_SECRET`, each from `openssl rand -base64 32` and identical for engine and client;
- the Discord client ID and secret, if used.

Then run `./deploy.sh`. It:
1. pulls both repos;
2. runs `get-cards` so the engine has current card data;
3. builds the images;
4. creates the database table if it is missing;
5. restarts the stack.

`docker compose logs -f engine` shows the server log.

**Deploy between sessions, not during one.** Lobbies and games live in the engine's memory, so a restart ends any game in
progress. Accounts and saved decks are in the database volume and survive restarts.

## How the friends play

1. Everyone opens `https://play.<domain>`. They sign in with Discord, or play anonymously.
2. Each player imports a **Twin Suns deck**: two leaders and the Twin Suns deck rules. A swudb (or other supported deckbuilder)
   link pasted into the deck box works, as on Karabast.
3. One player creates a lobby:
   - Create Lobby → format **Twin Suns** → **Private**;
   - the lobby shows an invite link to copy and share (for example in Discord).
4. The others open the link, load their deck and press Ready. The host starts once 3 or 4 players are in.
5. Voice on Discord alongside works well. In-game chat works too, once anonymous chat is switched on or everyone is signed in.

**What was easy to miss:**
- Nothing needs installing on the friends' side; it is all in the browser.
- The test-deck buttons only exist in development builds, so everyone needs a real deck link before game night.
- A desktop or laptop screen is needed. The Twin Suns table isn't laid out for phones yet.

## Running it

- **Updates:** `./deploy.sh` (a minute or two; most of it is the engine compile).
- **Costs:** the droplet about $24 a month, plus the domain. DigitalOcean bills a droplet even while powered off. To pause
  spending between playtest seasons, take a snapshot and destroy it (snapshots cost cents).
- **Backups:** only the database volume (accounts and saved decks) matters, and losing it is low-stakes. DigitalOcean's weekly
  droplet backups (+20%) cover it if wanted.
- **Security:** keep the droplet patched (enable unattended-upgrades), SSH keys only, and only 80/443/22 open. Don't advertise
  the URL; it is meant for friends.

## Caveats

- **Card images** are still served from Karabast's public S3 bucket. That's fine for a handful of friends, but moving to our
  own image storage is part of Phase 7 before anything wider. A courtesy note to the Karabast maintainers would be good.
- **Branding:** the site still says Karabast and links its Terms page to karabast.net. It's acceptable for a private test; the
  Phase 7 rebrand fixes it before anything public.
- **Undo with approval** isn't supported with several opponents yet (TSTODO). In a lobby with undo requests the request is
  refused with a chat message.
