# Arise KMS

> Open-source knowledge management system.

A NestJS REST API, a React frontend, and PostgreSQL, run with Docker Compose.

## Product scope

A member signs in and submits a report or a knowledge document. Staff approve it. Approved items appear in the library, where the member can read them.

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
├── arisekms-fe/         # React app (api/client.js, App.jsx)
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

## License

MIT — see `LICENSE.md`. Retain upstream starter notices.
