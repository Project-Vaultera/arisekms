// Jest `setupFiles` entry, run before anything imports `AppModule` (which reads
// its config once, at import time — too late for a `beforeAll`).
//
// Loads the repo `.env` as the app does, then points the app at the dedicated
// e2e database on the same server.
import { spawnSync } from 'child_process';
import * as dotenv from 'dotenv';

dotenv.config({ path: '.env' });

// `.env` names the compose service (`DB_HOST=pgsqldb`), which only resolves
// inside the network. e2e runs on the host against the published port, so both
// come from the host-side variables.
process.env.DB_HOST = 'localhost';
process.env.DB_PORT = process.env.PGSQL_HOST_PORT || process.env.DB_PORT || '5432';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_PASS = process.env.DB_PASS || 'example';
process.env.DB_NAME = 'e2e_test_db';
process.env.APP_ENV = process.env.APP_ENV || 'test';

// Plain `npm test` also runs the e2e files, and they need a database. A hook
// cannot skip a suite reliably here, so the decision is made now — before the
// suites register — with one blocking probe.
const probe = spawnSync(
  process.execPath,
  ['-e', `require('net').connect({ port: +process.argv[1], host: process.argv[2] }).on('connect', function () { this.destroy(); })`, process.env.DB_PORT, process.env.DB_HOST],
  { timeout: 5000 },
);
process.env.E2E_DB_REACHABLE = String(probe.status === 0);

// CI supplies the JWT secrets as inputs; a dev checkout keeps them in `.env`.
// Fail by name rather than with an unrelated later error.
for (const name of ['JWT_PUBLIC_KEY_BASE64', 'JWT_PRIVATE_KEY_BASE64']) {
  if (!process.env[name]) throw new Error(`${name} is not set (CI: workflow env, dev: .env)`);
}