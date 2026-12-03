# Contribution guide

## Project tools

- Github for code and issues management

### Branch rules:

1. Following branches should be used for primary code management

   1. `main` there can be only this branch. This hold all the latest already released code.

   - in case we are doing tag based release, `main` can be used as stable bleeding edge releasable code.

2. `{type}/{GithubIssueNo}-issue-one-liner` should be the format for branch naming
   1. See [Type](#__type) section for branch `{type}`.
   2. Find `{GithubIssueNo}` in Github.

### Pull requests

Pull requests are the only way to propose a value you want to add. Following is a general workflow for submitting any requests.

1. Clone the repo and create your branch from `main`.
2. If you've added code that should be tested
3. Ensure that your code doesn't fail to build
4. Make pull request to `main` branch
5. Assign respective developers to review and merge pull request

### Commit Message Guidelines

We have very precise rules over how our git commit messages can be formatted. This leads to **more
readable messages** that are easy to follow when looking through the **project history**. But also,
we use the git commit messages to **generate the changelog**.

#### Commit message format

Each commit message consists of a **header**, a **body** and a **footer**. The header has a special
format that includes a **type**, a **scope** and a **subject**:

```
<type>(<scope>): <subject>
<BLANK LINE>
<body>
<BLANK LINE>
<footer>
```

The **header** is mandatory and the **scope** of the header is optional.

Any line of the commit message cannot be longer 74 characters! This allows the message to be easier
to read on GitHub as well as in various git tools.

<a name="__type"></a>

#### Type

Must be one of the following:

- **feat**: A new feature
- **fix**: A bug fix
- **docs**: Documentation only changes
- **style**: Changes that do not affect the meaning of the code (white-space, formatting, missing
  semi-colons, etc)
- **refactor**: A code change that neither fixes a bug nor adds a feature
- **perf**: A code change that improves performance
- **test**: Adding missing tests or correcting existing tests
- **build**: Changes that affect the build system, CI configuration or external dependencies (example scopes: gulp, broccoli, npm)
- **ci**: Any changes to our CI configuration files and scripts (Travis, Circle CI, BrowserStack, SauceLabs, AWS CodeBuild)
- **chore**: Other changes that don't modify `src` or `test` files

#### Scope

The scope could be any module name of the commit change. For example `Compiler`, `ElementInjector`, etc.

#### Subject

The subject contains succinct description of the change:

- use the imperative, present tense: "change" not "changed" nor "changes"
- don't capitalize first letter
- no dot (.) at the end

#### Body

Just as in the **subject**, use the imperative, present tense.

- The body should include the motivation for the change and contrast this with previous behavior.
- The body can include multiple line starting with `-`

#### Footer

The footer should contain any information about **Breaking Changes** and is also the place to
reference Github issues that this commit **Closes**.

**Breaking Changes** should start with the word `BREAKING CHANGE:` with a space or two newlines. The rest of the commit message is then used for this.

### Opening Issues

Before opening any issues, it is prefered to ensure that the issue is not already reported by searching [here](https://github.com/Project-Vaultera/arisekms/issues).

## Prerequisites

Git, and Docker with Compose v2 (`docker compose`). The Compose images supply Node and PostgreSQL 16.3.

```bash
git --version
docker --version
docker compose version
docker info
```

## Local services

Host ports offset to run beside a sibling stack on `3000/5173/5432/8080`:

| Service | Compose name | Host address |
| --- | --- | --- |
| Frontend | `frontend` | <http://localhost:5176> |
| API server | `app` | <http://localhost:3006> |
| API base (global prefix) | `app` | <http://localhost:3006/api/v1> |
| Swagger (development only) | `app` | <http://localhost:3006/api/v1/swagger> |
| Adminer | `adminer` | <http://localhost:8086> |
| Mailpit inbox (dev mail catcher) | `mailpit` | <http://localhost:8025> |
| Postgres (host) | `pgsqldb` | `localhost:5436` |
| Postgres (in Compose) | `pgsqldb` | `pgsqldb:5432` |

All host ports overridable via `.env` (`APP_PORT`, `FRONTEND_PORT`, `PGSQL_HOST_PORT`, `ADMINER_PORT`, `MAILPIT_UI_PORT`, `MAILPIT_SMTP_PORT`).

CORS in `src/main.ts` allows the dev frontend origins (`http://localhost:5176` and `http://127.0.0.1:5176`) plus `CORS_ORIGINS`.

All frontend calls go through `arisekms-fe/src/api/client.js` (baseURL from `VITE_API_URL`, Bearer interceptor, single-flight 401 → `POST /auth/refresh-token`). Never scatter `fetch`/`axios` in pages.

In Adminer, system is `PostgreSQL` and server is `pgsqldb`, with credentials from `.env`. Inside Compose use `pgsqldb`, not `localhost`.

Password reset and invite mail never leaves the machine in development:
`MAIL_TRANSPORT=smtp` points at `mailpit`, and every message appears at
<http://localhost:8025> with its links clickable. Set `MAIL_TRANSPORT=log` to
get the links in the API log instead. See `docs/specs/email-reset-and-invite.md`.

## First-run setup

```bash
git clone https://github.com/Project-Vaultera/arisekms.git ~/arisekms
cd ~/arisekms
```

### 1. Backend env

```bash
cp .env.template .env
./scripts/generate-jwt-keys   # paste both BASE64 values into .env
nano .env
```

Minimum to change: `DB_PASS`, `DEFAULT_ADMIN_USER_PASSWORD`, both `JWT_*_BASE64`. Defaults already point at `3006/5176/5436/8086` and `DB_HOST=pgsqldb`. Never commit `.env`.

### 2. Frontend env

```bash
cp arisekms-fe/.env.example arisekms-fe/.env
```

Contents: `VITE_API_URL=http://localhost:3006/api/v1`. Browser-only URL — never `http://app:3006`. Restart the frontend container after any change (`docker compose restart frontend`).

### 3. Start + migrate + seed admin

```bash
docker compose up --build -d
docker compose exec app npm run migration:run
docker compose exec app npm run cli:dev   # creates it-admin if missing
```

`cli:dev` runs `src/cli.ts` and is idempotent. Default login: `it-admin` / value of `DEFAULT_ADMIN_USER_PASSWORD` (`Arise@2026` unless changed).

### 4. Roles + POV check accounts (dev only)

```bash
docker compose exec app npm run seed:roles   # idempotent, resets password and role
```

| Username | Role | Password |
|---|---|---|
| `ariseitadmin` | Arise IT Admin | `Arise@2026` |
| `arisesecretariat` | Arise Secretariat | `Arise@2026` |
| `arisemember` | Arise Member | `Arise@2026` |
| `ariseanalyst` | Arise Data Analyst | `Arise@2026` |

Production seeding: [`docs/specs/production-seeding.md`](docs/specs/production-seeding.md).

### 5. Seed demo dashboard data (optional)

```bash
docker compose exec app npm run seed:demo
```

Fills the dashboard with demo members, companies, reports, certificates, and knowledge docs. To wipe (orphan files under `./uploads` are harmless in dev):

```sql
DELETE FROM users WHERE username LIKE 'demo.member.%';  -- cascades their reports + certificates
DELETE FROM knowledge_documents WHERE title LIKE 'Demo:%';
```

### 6. Verify

`GET /api/v1/health` returns `{"status":"ok"}` (also used by the production image healthcheck). Verify with:

```bash
curl -i http://localhost:3006/api/v1          # hello from AppController
curl -i http://localhost:3006/api/v1/health   # {"status":"ok"}
curl -i http://localhost:3006/api/v1/swagger   # development only, open in browser
curl -i -X POST http://localhost:3006/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"it-admin","password":"<from .env>"}'
curl -i http://localhost:5176
```

Open <http://localhost:3006/api/v1/swagger> and <http://localhost:5176> in a browser. If a route 404s, inspect source instead of guessing:

```bash
rg "setGlobalPrefix|SwaggerModule.setup|Controller\(" src
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `GET /api/v1/health` 404 | Not expected. `AppController` returns `{"status":"ok"}`. Check `APP_PORT` and that `app` is this build. A 200 means the process is up, not that migrations have run |
| `Cannot GET /` | Expected — global prefix is `/api/v1`; `/` is outside the app |
| React can't reach API | Check `VITE_API_URL`, CORS `5176`, port `3006`, `docker compose restart frontend` |
| PG connect fail | Inside Compose use `DB_HOST=pgsqldb`; compare `DB_*` in `.env` vs compose |
| `relation does not exist` | You switched branches — run `migration:run` |
| Compose YAML error | `docker compose config`; spaces only, no tabs |
| Files owned by root | Recreate with `-u "$(id -u):$(id -g)"`; fix only the affected path |
| Port in use | `ss -ltnp \| grep -E '3006\|5176\|5436\|8086'`; override that var in `.env` |
| Hot reload dead | Repo must be under `/home/...`, not `/mnt/c/...` |

```bash
docker compose logs --tail=200 app
docker compose exec pgsqldb pg_isready -U "$DB_USER" -d "$DB_NAME"
```

## Local workflow

### Returning contributors

```bash
git pull --ff-only
docker compose up -d
docker compose exec app npm run migration:run
docker compose exec app npm run cli:dev   # safe to re-run after pulls
```

After changing `arisekms-fe/.env`: `docker compose restart frontend`.

### Branch switching and resets

```bash
# new work
git checkout main && git pull --ff-only
git checkout -b {feat,fix,docs,style,refactor,perf,test,build,ci,chore}/<issue>-one-liner
docker compose exec app npm run migration:run

# schema changed on this branch?
npm run migration:generate --name=AddFoo   # review file, then commit it
docker compose exec app npm run migration:run
docker compose exec app npm run migration:revert   # undo last, dev only

# nuke everything (deletes PG data + node_modules volumes)
docker compose down -v
```

Never edit an applied/shared migration — add a new one. Never run `down -v` without a backup.

### Daily commands

| Task | Command |
| --- | --- |
| Config check | `docker compose config` |
| Start / rebuild | `docker compose up -d` / `docker compose up --build -d` |
| Status / logs | `docker compose ps` / `docker compose logs -f app frontend` |
| Shell in API | `docker compose exec app sh` |
| Migrate / revert | `docker compose exec app npm run migration:run` / `... migration:revert` |
| Test / lint / build (BE) | `docker compose exec app npm test` / `npm run lint` / `npm run build` |
| Build (FE) | `docker compose exec frontend npm run build` |
| Audit (BE) | `docker compose exec app npm audit --omit=dev --audit-level=moderate` |
| Stop (keep data) | `docker compose down` |
