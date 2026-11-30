# Backlog — developer setup

Open items from the first-run setup review, deliberately left out of
`docs/first-run-setup`. Each entry stands alone: what is wrong, where, the fix,
and how to prove it. None is a blocker; the boot order one (1) is the least
tolerable.

---

## 1. Template values can reach a non-dev boot

**What is wrong.** A production image boots with whatever value of
`DEFAULT_ADMIN_USER_PASSWORD` the deployment supplied, and nothing distinguishes
a real password from the values this repository handed out. The committed one
used to be `Arise@2026`; the template is now empty and `seed:dev` refuses a
blank one, but the seeders still *fall back* to `Arise@2026` outside
production (`seed:roles`) and the config schema only requires the key to be
non-empty, so a staging or first production boot seeded without setup runs on a
known password and no boot-time check notices. Emptying the template only helps
checkouts that run `scripts/setup.sh`.

**Where.** `src/shared/configs/module-options.ts` (`DEFAULT_ADMIN_USER_PASSWORD`
is `Joi.string().required()`), `src/shared/configs/configuration.ts`,
`src/seed-roles.ts` (`DEV_PASSWORD`), `src/seed-demo.ts` (`DEMO_PASSWORD`),
`.env.example`.

**Fix.** Mark the template value, e.g. `DEFAULT_ADMIN_USER_PASSWORD=CHANGE_ME`.
In the config schema, reject `CHANGE_ME` **and** the seeders' fallbacks when
`APP_ENV` is not `development` (staging included — it is publicly reachable);
the existing boot-time validation then fails by name, which is what
`APP_PUBLIC_URL` already does. Development still accepts anything non-empty.
Keep `seed:roles`/`seed:demo`'s in-code fallbacks, since nothing generates those
variables.

**Verify.** Config spec: `APP_ENV=production` (and `staging`) + `CHANGE_ME` or
`Arise@2026` → boot rejects, message names the variable. `APP_ENV=development`
with the same values → accepted. `docker compose up` with `APP_ENV=production`
and an untouched `.env` exits with that message; the same with a generated value
starts.

---

## 2. `dev.sh backend` can let `ts-node` succeed where the compiled app fails

**What is wrong.** Migrations run as `docker compose exec -T app npm run
migration:run`. The app image has dev dependencies, so this executes
`ts-node` with a full entity graph already loaded and imports resolved by
`tsconfig`. A migration that names an entity the compiled build does not know
(copied, hand-renamed, or added without loading its entity) passes under
`ts-node` and then crash-loops `node dist/src/main` with
`CannotDetermineEntityError`. `--wait` on the API surfaces it as a timeout, not
as the migration error.

**Where.** `scripts/dev.sh` (backend branch), `Dockerfile`,
`ormconfig.ts`, `package.json` `migration:*`.

**Fix.** Run the `*:prod` migration scripts against `dist` locally after a
build, or make the dev run build first and migrate through the compiled path
(`node dist/ormconfig.js`). A narrow repair is a `start_period` on the `app`
healthcheck plus running migrations through the compiled data source; the
broader fix is to drop dev dependencies from the runtime image so the dev path
and the prod path are the same code.

**Verify.** Add a migration that references an entity whose import is
tree-shaken out of the build. `scripts/dev.sh backend` must fail loudly instead
of timing out. Repeat with a correct migration to confirm no false alarm.

---

## 3. `.env` is one flat file for every process, and `env_file` widened it

**What is wrong.** `docker-compose.yml` hands the whole `.env` to `app` **and**
`frontend` through `env_file:`. `.env` still documents sections as "read by
`app`" and "read by the `frontend` container" — a boundary that no longer
exists, so the frontend container holds `DB_PASS`, both JWT keys and
`INBOX_PASSWORD`. The API now also reads arbitrary `.env` keys into
`process.env`, where the previous explicit `environment:` list limited it to a
known set.

**Where.** `docker-compose.yml` (`app.env_file`, `frontend.env_file`),
`.env.example` section headers, `AGENTS.md` §4.

**Fix.** Drop the misleading per-section "read by" claim, then either (a) accept
the flat file, say so once, and stop the per-section labels, or (b) go back to
an explicit `environment:` list for `app` and keep `env_file` only for the
frontend's `VITE_*` values. Note the trade-off against finding "`environment:`
lists silently dropped `APP_PUBLIC_URL`" in the README troubleshooting.

**Verify.** `docker compose config` shows the split. `docker compose exec
frontend sh -c 'env | grep -c "^DB_PASS="'` is `1` under (b), `0` under (a).

---

## 4. Migrations are documented as a host concern, but never exercised there

**What is wrong.** `AGENTS.md` calls `npm run migration:generate` a host
command ("needs ts-node"), while every other check runs in the container.
`node_modules` is a Docker named volume for `app`, so the host `node_modules`
the tooling needs may not exist on a fresh checkout. `.tool-versions` pins Node
`16.13.1` while the image runs `node:20.19.6`; the tooling is untested on both.

**Where.** `AGENTS.md` §5, `.tool-versions`, `Dockerfile`,
`docker-compose.yml` (`node_modules:` volume).

**Fix.** Make generation work in one documented place. Either a
`docker compose run --rm app npx ts-node ...` wrapper so it needs no host
toolchain, or a host `npm ci` step plus a `.tool-versions` bump matching the
image. Apply the same resolution to `migration:revert`.

**Verify.** On a checkout with no host `node_modules`: generate a throwaway
migration through the documented path, review the file, revert it. Record the
command and its output in the README.

---

## 5. Documentation nits found in the same pass

- `CONTRIBUTING.md:24` links `../README.md`, which resolves above the repo root.
  Should be `README.md`.
- `CONTRIBUTING.md:11,13,23,27` and `README.md:290` say `master`; the default
  branch is `main`, which `AGENTS.md` §16 also has wrong.
- `scripts/generate-jwt-keys` is tracked `100755` and cached, but since
  `init-env.mjs` writes the keys no document mentions it. Either name it as the
  manual alternative or delete it.