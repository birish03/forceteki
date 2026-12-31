#!/usr/bin/env bash
# The players' profiles on the running server (HOSTING.md, "Profiles and decks"):
#   ./profiles.sh list             every profile, with how many decks and devices it has
#   ./profiles.sh reset <name>     forgets a profile's three cards; the next to open it picks new ones
#   ./profiles.sh delete <name>    deletes a profile and its decks
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
exec docker compose --project-directory "$here" exec -T engine node ./app/server/scripts/profiles.js "$@"
