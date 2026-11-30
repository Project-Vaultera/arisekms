#!/usr/bin/env bash
# Daily run. Requires scripts/setup.sh to have run once.
#
#   scripts/dev.sh            both sides
#   scripts/dev.sh backend    database, migrations, API + inbox
#   scripts/dev.sh frontend   frontend only
#
# Extra arguments go to docker compose, e.g. `scripts/dev.sh backend --build`.
#
# Extra arguments go to docker compose, e.g. `scripts/dev.sh backend --build`.
set -euo pipefail

cd "$(dirname "$0")/.."

usage() {
  echo 'usage: scripts/dev.sh [backend|frontend|all]' >&2
  exit "$1"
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
  -h | --help)
    usage 0
    ;;
  *)
    echo "dev: unknown side: $1" >&2
    usage 2
    ;;
esac
shift || true

command -v docker >/dev/null 2>&1 ||
  { echo 'dev: docker is not installed or not on PATH.' >&2; exit 1; }
docker info >/dev/null 2>&1 ||
  { echo 'dev: cannot reach the Docker daemon. Start Docker Desktop and re-run.' >&2; exit 1; }

[ -f .env ] || {
  echo 'dev: no .env. Run scripts/setup.sh first.' >&2
  exit 1
}

# Migrations are a back-end step, so a backend run brings the schema up to
# date first.
#
# The database is started on its own and waited for by health, then the schema
# is migrated, and only then is the API started. That way `exec` runs in a
# permanent container rather than one whose allocator is still booting, and a
# migration runs against a database that is up.
if [ "$side" = backend ]; then
  docker compose up -d --wait pgsqldb
  if docker compose exec -T app npm run migration:run; then
    docker compose up -d --wait app
  else
    # Leave the API up so its log is readable, then report the migration.
    docker compose up -d --wait app || true
    exit 1
  fi
fi

# `frontend` alone uses --no-deps: otherwise Compose brings up the API it
# depends on and the flag means nothing.
extra=()
 [ "$side" = frontend ] && extra+=(--no-deps)

exec docker compose up --wait "${services[@]}" "${extra[@]}" "$@"