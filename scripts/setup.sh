#!/usr/bin/env bash
# One-time local setup. Safe to re-run.
#
#   scripts/setup.sh
#
# Prepares .env and nothing else: copies .env.example, generates the secrets a
# template cannot carry, and points APP_PUBLIC_URL at the frontend port. Starting,
# migrating and seeding stay explicit so each is visible:
#
#   docker compose up -d --wait
#   docker compose exec app npm run migration:run
#   docker compose exec app npm run seed:dev
#
# Daily work after the first run is scripts/dev.sh.
#
# Nothing here is destructive: an existing .env is kept, and its DB_PASS only
# changes when it is empty (a Postgres volume keeps the password it was created
# with, so rotating it later would lock the API out).
set -euo pipefail

cd "$(dirname "$0")/.."

fail() {
  printf '\nsetup: %s\n' "$1" >&2
  exit 1
}

# Password for the account the seeders create. 24 alphanumeric characters:
# enough class variety for the 6-100 / symbol rule, and no character any layer
# between here and Postgres could mangle.
new_password() {
  node -e '
    const c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    const pick = () => {
      const limit = 256 - (256 % c.length);
      let b;
      do {
        b = require("node:crypto").randomBytes(1)[0];
      } while (b >= limit);
      return c[b % c.length];
    };
    process.stdout.write(Array.from({ length: 24 }, pick).join(""));
  '
}

[ -f .env.example ] || fail '.env.example is missing from the checkout.'

if [ -f .env ]; then
  echo 'setup: .env already exists, keeping it.'
else
  cp .env.example .env
  echo 'setup: created .env from .env.example.'
fi

# Generated, never chosen by hand, and keeps anything already set.
node scripts/init-env.mjs .env

# The template carries no admin password, so a checkout has no shared default.
# Fill it only while empty: the seeders create an account with whatever is
# here, and re-running must not change a password that is already in use.
if grep -qE '^DEFAULT_ADMIN_USER_PASSWORD=$' .env; then
  sed -i.bak "s|^DEFAULT_ADMIN_USER_PASSWORD=.*$|DEFAULT_ADMIN_USER_PASSWORD=$(new_password)|" .env
  rm -f .env.bak
  echo 'setup: DEFAULT_ADMIN_USER_PASSWORD generated.'
fi

# APP_PUBLIC_URL must be the origin the browser opens. Keep it in step with a
# non-default frontend port rather than trusting the template's default.
port="$(sed -n 's/^FRONTEND_PORT=//p' .env | tail -1)"
[ -n "$port" ] || port=5176
origin="http://localhost:$port"
if ! grep -qE "^APP_PUBLIC_URL=$origin\$" .env; then
  sed -i.bak "s|^APP_PUBLIC_URL=.*$|APP_PUBLIC_URL=$origin|" .env
  rm -f .env.bak
  echo "setup: APP_PUBLIC_URL set to $origin"
fi

cat <<EOF

setup: .env is ready. Next, with Docker running:

  docker compose up -d --wait
  docker compose exec app npm run migration:run
  docker compose exec app npm run seed:dev

  app        http://localhost:$port/login
  sign in    dev.secretariat, password is DEFAULT_ADMIN_USER_PASSWORD in .env
             (`grep ^DEFAULT_ADMIN_USER_PASSWORD= .env`)

Then scripts/dev.sh for daily work. Details in the README.

EOF