// Runs inside the `app` service: make sure the application database exists.
// The e2e helper only creates `e2e_test_db`; a fresh CI database has no
// `example_db` yet, and the app's connection needs it. Idempotent.
const { Client } = require('pg');

(async () => {
  const database = process.env.DB_NAME || 'example_db';
  const client = new Client({
    host: process.env.DB_HOST || 'pgsqldb',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || 'example',
    database: 'postgres',
  });

  await client.connect();
  const { rowCount } = await client.query('select 1 from pg_database where datname = $1', [database]);
  if (!rowCount) await client.query(`create database "${database}"`);
  await client.end();
})().catch((error) => {
  console.error(error.message);
  process.exit(1);
});