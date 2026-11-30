#!/usr/bin/env bash
# Daily run. Requires scripts/setup.sh to have run once.
#
#   scripts/dev.sh            both sides
#   scripts/dev.sh backend    API + database + inbox
#   scripts/dev.sh frontend   frontend only
#
# Extra arguments go to docker compose, e.g. `scripts/dev.sh backend --build`.
set -euo pipefail

cd "$(dirname "$0")/.."

usage() {
  echo 'usage: scripts/dev.sh [backend|frontend]' >&2
  exit 2
}

case "${1:-all}" in
  all)
    services=()
    side=all
    ;;
  backend)
    services=(app pgsqldb mailpit)
    side=backend
    ;;
  frontend)
    services=(frontend)
    side=frontend
    ;;
  -h | --help) usage ;;
  *) usage ;;
esac
shift || true

[ -f .env ] || {
  echo 'dev: no .env. Run scripts/setup.sh first.' >&2
  exit 1
}

# Seeding and migrations are back-end steps, so a backend run brings the schema
# up to date first. The API waits for a healthy database on its own, so it is
# started before migrating rather than after.
if [ "$side" = backend ]; then
  docker compose up -d --wait app
  docker compose exec -T app npm run migration:run
fi

# `frontend` alone uses --no-deps: otherwise Compose brings up the API it
# depends on and the flag means nothing.
extra=()
 [ "$side" = frontend ] && extra+=(--no-deps)

exec docker compose up --wait "${services[@]}" "${extra[@]}" "$@"