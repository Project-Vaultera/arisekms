# Production deployment

Single-VPS deployment: Docker Compose runs the NestJS API, PostgreSQL, and a
Caddy edge container that serves the built React SPA, reverse-proxies the API,
and obtains/renews TLS certificates automatically.

```text
Internet ──80/443──▶ Caddy
                      ├─ /api ──▶ API
                      └─ everything else ──▶ the built frontend
                         API ──▶ PostgreSQL
```

Only Caddy publishes host ports. PostgreSQL and the API stay on the internal
Compose network.

## Files

| File | Purpose |
| --- | --- |
| `docker-compose.prod.yml` | Production stack: `web` (Caddy), `app`, `pgsqldb` |
| `Dockerfile.prod` | Production API image |
| `docker-entrypoint.sh` | Applies pending migrations, then starts the API |
| `Dockerfile.web` | Builds the SPA, then serves it from Caddy with the API proxy config |
| `deploy/Caddyfile` | TLS, SPA fallback, `/api` proxy, security headers |
| `.env.production.template` | Every variable the stack needs; copy to `.env.production` |
| `deploy/deploy.sh` | Pull + start + wait for health (migrations run at API startup) |
| `deploy/backup.sh` | `pg_dump` with 14-day retention |
| `.github/workflows/deploy.yml` | Build/push images to GHCR, then roll out over SSH |

## Prerequisites

- A Linux VPS with Docker Engine and Docker Compose v2.17+ (needed for
  `up --wait`).
- A **static** public IP. Point DNS at the stable address, not at a
  provider-assigned ephemeral one that survives only until the next reboot.
- DNS: an `A` (and `AAAA` if applicable) record for `DOMAIN` pointing at the VPS.
  Behind Cloudflare, use **DNS only** (grey cloud) so Caddy terminates TLS and
  issues its own certificate.
- Firewall/security group allowing inbound `22`, `80`, `443` (TCP) and `443/UDP`
  (HTTP/3). Do **not** expose `5432` or `3006`.
- The repository checked out on the server, e.g. `/opt/arisekms`.

## Before first boot

- Add the deploy user to the `docker` group, then log in again. Until the group
  applies, `docker compose pull` fails with `permission denied` on
  `/var/run/docker.sock`.
- A small VPS can run out of memory with PostgreSQL, Node, and Caddy together.
  Add swap, and build images in CI rather than on the host.
- Rotate Docker `json-file` logs. Caddy logs every request, and a limit applies
  only to containers created after the change. Recreate the stack after setting
  it: `docker compose ... up -d --force-recreate`.
- After the public address changes, update `SSH_HOST` and regenerate
  `SSH_KNOWN_HOSTS`. The known-hosts secret is keyed by address.

### Swagger and rate limits

Swagger is mounted only when `APP_ENV` is `development` or `test`. Production
and staging return 404 for `/api/v1/swagger`.

Login and register are rate-limited. Set `APP_TRUSTED_PROXY_HOPS` to the number
of proxies in front of the app (`1` when Caddy is the only proxy). Run one
`app` replica.

### Three traps that cost time

- **The DNS record must be DNS only.** A proxied record blocks certificate
  issuance. Turn the proxy off so Caddy can obtain the certificate.
- **Restart `web` after the record resolves.** A failed certificate attempt
  does not always retry on its own.
- **The provider firewall and the host firewall are separate.** A port open in
  `ufw` still times out from the internet until the provider allows it. IPv4 and
  IPv6 rules are often separate too.

### Verify a deploy

```bash
curl -fsS https://<DOMAIN>/api/v1/health   # {"status":"ok"}
curl -sSI https://<DOMAIN> | head -1        # HTTP/2 200
docker compose --env-file .env.production -f docker-compose.prod.yml \
  logs web --tail 20                                          # certificate obtained
```

## One-time server setup

```bash
sudo apt update && sudo apt install -y ca-certificates curl git openssl
# Install Docker Engine + compose plugin from docs.docker.com, then:
sudo usermod -aG docker "$USER"   # log out/in for the group to apply

sudo mkdir -p /opt/arisekms && sudo chown "$USER":"$USER" /opt/arisekms
git clone git@github.com:Project-Vaultera/arisekms.git /opt/arisekms
cd /opt/arisekms

cp .env.production.template .env.production
chmod 600 .env.production
```

### Generate JWT keys

Either use the repo helper (needs Docker):

```bash
./scripts/generate-jwt-keys
```

or plain OpenSSL:

```bash
openssl genrsa -out /tmp/jwt.key 2048
openssl rsa -in /tmp/jwt.key -pubout -out /tmp/jwt.key.pub
printf 'JWT_PRIVATE_KEY_BASE64=%s\n' "$(base64 -w0 /tmp/jwt.key)"
printf 'JWT_PUBLIC_KEY_BASE64=%s\n' "$(base64 -w0 /tmp/jwt.key.pub)"
rm -f /tmp/jwt.key /tmp/jwt.key.pub
```

Paste both values into `.env.production`, and set `DOMAIN`, `ACME_EMAIL`,
`DB_PASS`, and `DEFAULT_ADMIN_USER_PASSWORD`. Generate secrets with
`openssl rand -hex 32` (hex avoids `$`/`#` parsing problems in env files).

`CORS_ORIGINS` must match the public origin, including `www` if you use it.

### Make the packages pullable

CI pushes to GHCR (`ghcr.io/project-vaultera/arisekms-api|web`). The server must
be able to pull them:

```bash
echo "<PAT with read:packages>" | docker login ghcr.io -u <github-user> --password-stdin
```

The deploy workflow logs in with its own `GITHUB_TOKEN` for the pull. A one-time
login on the server is the safer option; if you use it, delete the `docker login`
line from `.github/workflows/deploy.yml`.

## First deploy

If CI has already pushed images:

```bash
cd /opt/arisekms
./deploy/deploy.sh
```

Before the first CI run, build locally instead:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  up -d --build --remove-orphans --wait --wait-timeout 300
```

The API image entrypoint (`docker-entrypoint.sh`) applies every pending TypeORM
migration before it starts serving. If a migration fails, the container exits
instead of serving against a stale schema.

Create the initial IT admin (idempotent):

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec app npm run cli:prod
```

Log in at `https://<DOMAIN>` as `it-admin` with `DEFAULT_ADMIN_USER_PASSWORD`,
then change the password.

### Seeding a live deployment for testers

Two ways to do this, depending on `APP_ENV`. Both use the compiled `:prod`
scripts.

**`APP_ENV=staging` — one command, every account.** No extra flag or password
variable:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec app npm run seed:all:prod
```

That creates the admin, the role accounts, and the demo content. Passwords fall
back to the development defaults. See
[`docs/specs/production-seeding.md`](specs/production-seeding.md).

**`APP_ENV=production` — the gate still applies.** Two opt-ins, set in
`.env.production` (mode 600), then recreate `app`:

```bash
SEED_ALLOW_PRODUCTION=1
SEED_DEMO_PASSWORD=choose_at_least_12_chars
SEED_ROLES_PASSWORD=choose_at_least_12_chars
```

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  up -d --force-recreate app
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec app npm run seed:all:prod
```

To create fewer accounts, run one seeder and narrow it:

```bash
docker compose ... exec -e SEED_ROLES_ONLY=arisesecretariat \
  -e SEED_ROLES_PASSWORD=choose_at_least_12_chars \
  app npm run seed:roles:prod
```

Policy, contract and rollback: [`docs/specs/production-seeding.md`](specs/production-seeding.md)
and [`docs/adr/0001-staging-environment-and-full-seeding.md`](adr/0001-staging-environment-and-full-seeding.md).

Two behaviours worth knowing before re-running:

- `seed:roles` **resets** the role-account passwords on every run, back to
  `SEED_ROLES_PASSWORD` or the development default.
- `seed:demo` only creates **missing** accounts. Editing `SEED_DEMO_PASSWORD`
  and re-running does not change the password of an existing member.

### Switching a deployment to `staging`

Set it in `.env.production`:

```bash
APP_ENV=staging
```

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  up -d --force-recreate app
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec app sh -c 'echo "$APP_ENV"'
```

The last line must print `staging`. Seeding no longer needs the production
gate. `/api/v1/swagger` stays `404`.

## CI/CD

`.github/workflows/deploy.yml` runs on every push to `main` (and manually via
**Actions → deploy → Run workflow**):

1. Builds and pushes `ghcr.io/project-vaultera/arisekms-api:{latest,<sha>}`.
2. Builds and pushes `ghcr.io/project-vaultera/arisekms-web:{latest,<sha>}`.
3. SSHs to the VPS, pulls, restarts the stack (migrations run at API startup),
   and waits for health.

Configure these repository/environment secrets:

| Secret | Required | Notes |
| --- | --- | --- |
| `SSH_HOST` | yes | VPS hostname or IP |
| `SSH_USER` | yes | User allowed to run `docker` |
| `SSH_PRIVATE_KEY` | yes | Private key for that user |
| `SSH_KNOWN_HOSTS` | yes | Output of `ssh-keyscan -H <host>` (pins the host key) |
| `SSH_PORT` | no | Defaults to `22` |
| `DEPLOY_PATH` | no | Defaults to `/opt/arisekms` |

The job uses the `production` GitHub Environment, so you can add required
reviewers or a wait timer under **Settings → Environments**.

Because deploy runs on every push to `main`, protect `main` with branch
protection requiring the `build` and `tests` workflows to pass, so only tested
commits ship.

The remote step updates the checkout to `origin/main` before pulling images, so
compose, Caddy, and script changes reach the server. `.env.production` is left
in place. For a manual deploy, run `git pull --ff-only` yourself first.

## Operations

```bash
cd /opt/arisekms
C="docker compose --env-file .env.production -f docker-compose.prod.yml"

$C ps
$C logs -f app          # API logs (stdout)
$C logs -f web          # Caddy / TLS logs
$C logs app             # includes the migration run at startup
curl -fsS https://<DOMAIN>/api/v1/health   # {"status":"ok"}
```

### Run migrations manually

```bash
$C exec app npm run migration:run:prod
```

Running migrations again skips ones that already applied.

### Backups

```bash
./deploy/backup.sh
```

Schedule it (daily 03:15 UTC):

```cron
15 3 * * * /opt/arisekms/deploy/backup.sh >> /var/log/arisekms-backup.log 2>&1
```

Copy dumps off the VPS (object storage or `rsync` to another host). A dump on the
same disk does not survive a lost server.

Restore (destructive — stop the API first):

```bash
set -a; . ./.env.production; set +a
$C stop app
$C exec -T pgsqldb pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists \
  < backups/arisekms-YYYYMMDDTHHMMSSZ.dump
$C start app
```

### Rollback

Images are tagged with the commit SHA. Pin the previous pair in
`.env.production` and redeploy:

```dotenv
API_IMAGE=ghcr.io/project-vaultera/arisekms-api:<previous-sha>
WEB_IMAGE=ghcr.io/project-vaultera/arisekms-web:<previous-sha>
```

```bash
./deploy/deploy.sh
```

If the new release added a migration, reverting the image does **not** revert
the schema. Review the migration before running `npm run migration:revert:prod`,
or restore a dump.

## Security checklist

- [ ] `.env.production` is `chmod 600`, owned by the deploy user, never committed.
- [ ] `DB_PASS`, `DEFAULT_ADMIN_USER_PASSWORD`, and both JWT keys are freshly generated.
- [ ] Firewall exposes only `22`, `80`, `443` (TCP) and `443/UDP`.
- [ ] DNS resolves to this VPS before the first start (Caddy needs it for ACME).
- [ ] HTTPS redirect works; `http://` requests return `308` to `https://`.
- [ ] Swagger stays off (`APP_ENV` is not `development` or `test`).
- [ ] Backups run on a schedule and copies leave the VPS.
- [ ] Review access control before real member data lands.

Uploads stay on a local Docker volume. Copy them off the VPS with the database
dumps.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Caddy cannot get a certificate | DNS points at the VPS; ports 80/443 open; `docker compose logs web` |
| `502` from Caddy | `docker compose logs app`; `curl` the health endpoint inside the network |
| Stack will not start | `docker compose logs app`; a failed startup migration exits the container by design |
| `env file .env.production not found` | Run commands from `/opt/arisekms` with `--env-file .env.production` |
| `npm ci` fails in a build | `package.json` and `package-lock.json` are out of sync |
| Uploads fail with `EACCES` | The uploads volume is not writable by the app user |
