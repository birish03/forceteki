#!/usr/bin/env bash
# Builds and (re)starts the self-hosted server. Run from anywhere; see HOSTING.md.
#   1. pulls both repos (the branch in .env)
#   2. downloads current card data, which the engine image is built with
#   3. converts the card backs and backgrounds in cosmetics/ into what the server serves (cosmetics/README.md)
#   4. downloads any alternate card art the server lacks, and writes the catalogue of arts the engine picks from
#   5. builds the images and restarts the stack
# Restarting ends any game in progress, so deploy between sessions.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
engine="$(cd "$here/.." && pwd)"
client="$(cd "$engine/../forceteki-client" && pwd)"

if [ ! -f "$here/.env" ]; then
    echo "No $here/.env: copy .env.example to .env and fill it in." >&2
    exit 1
fi
set -a; source "$here/.env"; set +a

# What the server needs before anything else: Docker with its compose plugin, and ports 80 and 443 free for Caddy
if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
    echo "Docker (with its compose plugin) isn't installed. Install it with:  curl -fsSL https://get.docker.com | sh" >&2
    exit 1
fi
# On a redeploy this stack's own Caddy already has the ports. Each command's output is read whole before it is searched:
# under pipefail, `command | grep -q` fails when grep stops reading before the command has finished writing, which made
# a running Caddy look stopped and its own ports look taken.
running_services="$(docker compose --project-directory "$here" ps --status running 2>/dev/null || true)"
if ! grep -q caddy <<<"$running_services" && command -v ss >/dev/null 2>&1; then
    for port in 80 443; do
        listeners="$(ss -ltnpH "sport = :$port" 2>/dev/null || true)"
        if [ -n "$listeners" ]; then
            holder="$(grep -o -m 1 'users:(("[^"]*"' <<<"$listeners" | cut -d '"' -f 2 || true)"
            echo "Port $port is already in use${holder:+ by $holder}. Caddy in this stack serves HTTPS itself and needs ports" >&2
            echo "80 and 443: stop whatever holds them first (see HOSTING.md, 'Deploying'). To see what it is:" >&2
            echo "    ss -ltnp 'sport = :$port'    and, for docker-proxy (a container),    docker ps" >&2
            exit 1
        fi
    done
fi
# Building the client needs about 2 GB; less memory plus swap than ~3 GB makes the build crawl or get killed
memory_mb=$(awk '/^(MemTotal|SwapTotal):/ { total += $2 } END { print int(total / 1024) }' /proc/meminfo)
if [ "$memory_mb" -lt 3000 ]; then
    echo "Warning: this server has ${memory_mb} MB of memory plus swap. Add a swap file (HOSTING.md, step 5) or the build" >&2
    echo "may run out of memory." >&2
fi
for name in PLAY_HOST API_HOST COOKIE_DOMAIN NEXTAUTH_SECRET INTRASERVICE_SECRET; do
    if [ -z "${!name:-}" ]; then
        echo "$name is empty in $here/.env" >&2
        exit 1
    fi
done

if [ "${SKIP_PULL:-}" != "true" ]; then
    for repo in "$engine" "$client"; do
        echo "== Updating $repo ($BRANCH)"
        git -C "$repo" fetch origin "$BRANCH"
        git -C "$repo" checkout "$BRANCH"
        git -C "$repo" merge --ff-only "origin/$BRANCH"
    done
    # The pull may have changed this script, but bash would carry on with the copy it started reading, so a new deploy
    # step would be skipped until the next deploy. Finish with the script just pulled instead.
    exec env SKIP_PULL=true bash "$here/deploy.sh" "$@"
fi

# The card data comes from the official card site through the engine's own script, run in a Node container so the
# server needs no Node install. The site sometimes fails for a moment, so it is tried a few times.
echo "== Downloading card data"
node_version="$(sed -n 's/^nodejs[[:space:]]*//p' "$engine/.tool-versions" | tr -d '[:space:]')"
for attempt in 1 2 3; do
    if docker run --rm -v "$engine":/app -w /app "node:${node_version}-slim" \
        sh -c "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && npm run get-cards"; then
        break
    fi
    if [ "$attempt" = 3 ]; then
        echo "Could not download the card data." >&2
        exit 1
    fi
    echo "Card download failed, retrying in 20 seconds"
    sleep 20
done

# The card backs and backgrounds: WebP images for Caddy and a catalogue the database step loads. Also in a Node container.
echo "== Preparing card backs and backgrounds"
docker run --rm -v "$engine":/app -w /app/selfhost/cosmetics-tool "node:${node_version}-slim" \
    sh -c "npm ci --ignore-scripts --no-audit --no-fund >/dev/null && node build-cosmetics.js ../cosmetics ../cosmetics-build"
# A new catalogue restarts the engine and Caddy and reloads the database's list; an unchanged one leaves them running
COSMETICS_VERSION="$(sha256sum "$here/cosmetics-build/catalogue.json" | cut -c1-16)"
export COSMETICS_VERSION

# The alternate card art: a map of each card's other printings from the card API, then the images Caddy serves and the
# catalogue the engine reads, also in a Node container. Only arts the server doesn't have yet are downloaded (the first
# deploy fetches them all: about 3,900 images, a few minutes). Art is cosmetic, so a failure here doesn't stop the
# deploy: the server keeps the art it already has, and the next deploy tries again.
echo "== Preparing alternate card art"
mkdir -p "$here/card-art-build/images"
if ! docker run --rm -v "$engine":/app -w /app/selfhost/card-art-tool "node:${node_version}-slim" \
    sh -c "npm ci --ignore-scripts --no-audit --no-fund >/dev/null \
        && node build-variant-map.js ../card-art-build/variant-map.json --cards ../../test/json/_cardMap.json \
        && node build-card-art.js ../card-art-build/variant-map.json ../card-art-build"; then
    echo "Could not update the alternate card art; the server keeps the art it already has." >&2
fi
# A new catalogue restarts the engine, which reads it at startup; an unchanged one leaves it running
if [ -f "$here/card-art-build/catalogue.json" ]; then
    CARD_ART_VERSION="$(sha256sum "$here/card-art-build/catalogue.json" | cut -c1-16)"
else
    CARD_ART_VERSION=none
fi
export CARD_ART_VERSION

# One image at a time: both builds at once can run a small droplet out of memory
echo "== Building images"
docker compose --project-directory "$here" build engine
docker compose --project-directory "$here" build client

echo "== Starting"
docker compose --project-directory "$here" up -d --remove-orphans
docker image prune -f >/dev/null

echo "== Done: https://$PLAY_HOST"
docker compose --project-directory "$here" ps
