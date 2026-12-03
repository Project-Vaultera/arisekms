# Arise KMS

> Open-source knowledge management system (placeholder scope).

NestJS REST API + React/Vite + PostgreSQL in Docker Compose. AI agents must read `AGENTS.md` before editing.

## Product scope

Sign in, then a member submits a report or knowledge document, staff approve it, and the member sees it in the library. Tenancy is still single-tenant; cross-tenant 404 hiding is TBD (`SECURITY.md` H6). Role powers and the knowledge, profile, and audit rules are in `AGENTS.md`.

## Technology stack

| Layer | Technology |
| --- | --- |
| Backend API | NestJS REST API ([starter](https://github.com/monstar-lab-oss/nestjs-starter-rest-api)) |
| Frontend | React 19 + Vite 8 + Tailwind v4 + shadcn `dashboard-01` block + Bklit charts + HugeIcons (`arisekms-fe/`) |
| Database | PostgreSQL 16.3 via TypeORM migrations |
| Auth | Local JWT (RS256 access + refresh rotation) |
| Docs | Swagger/OpenAPI |
| Local orchestration | Docker Compose + Adminer |

## Repository structure

```text
arisekms/
├── src/                 # NestJS app (modules, shared/, main.ts, cli.ts)
├── test/                # Backend e2e
├── migrations/          # TypeORM migrations (only way to change schema)
├── scripts/             # generate-jwt-keys, npm
├── arisekms-fe/         # React placeholder (api/client.js, App.jsx)
├── deploy/              # Caddyfile, deploy.sh, backup.sh (production)
├── docs/
├── docker-compose.yml          # local dev stack
├── docker-compose.prod.yml     # production stack (Caddy + API + Postgres)
├── Dockerfile.prod             # production API image
├── Dockerfile.web              # SPA build + Caddy edge image
├── .env.template
├── .env.production.template
├── AGENTS.md
└── README.md
```

## Installation & Contributing

Local installation and contribution guide: [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Application configuration

CORS in `src/main.ts` allows the dev frontend origins (`http://localhost:5176` and `http://127.0.0.1:5176`) plus `CORS_ORIGINS`.

All frontend calls go through `arisekms-fe/src/api/client.js` (baseURL from `VITE_API_URL`, Bearer interceptor, single-flight 401 → `POST /auth/refresh-token`). Never scatter `fetch`/`axios` in pages.

Adminer is at <http://localhost:8086>. System `PostgreSQL`, server `pgsqldb`, credentials from `.env`. Use `pgsqldb`, not `localhost`, inside Compose.

## Authentication

Routes and request bodies: <http://localhost:3006/api/v1/swagger> (development only). Who may call them is in `AGENTS.md`.

## License

MIT — see `LICENSE.md`. Retain upstream starter notices.
