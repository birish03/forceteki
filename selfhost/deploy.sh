#!/usr/bin/env bash
# Builds and (re)starts the self-hosted server. Run from anywhere; see HOSTING.md.
#   1. pulls both repos (the branch in .env)
#   2. downloads current card data, which the engine image is built with
#   3. builds the images and restarts the stack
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

echo "== Building images"
docker compose --project-directory "$here" build

echo "== Starting"
docker compose --project-directory "$here" up -d --remove-orphans
docker image prune -f >/dev/null

echo "== Done: https://$PLAY_HOST"
docker compose --project-directory "$here" ps
