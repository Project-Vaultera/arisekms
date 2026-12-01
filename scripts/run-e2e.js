// e2e against the compose stack, after making sure the application database
// exists on a fresh one (only a fresh database needs that; the suite creates
// and drops `e2e_test_db` itself). Plain `jest` afterwards, so the previous
// invocation and its flags stay intact — `test/setup-e2e.ts` resolves the
// database.
const { spawnSync } = require('child_process');

const created = spawnSync('docker', ['compose', 'exec', '-T', 'app', 'node', 'scripts/ci-create-database.js'], {
  stdio: 'inherit',
});

// Without the stack, the database step fails with a message of its own; say so
// rather than letting the suites fail on a missing schema.
if (created.error || created.status !== 0) {
  console.error(created.error ? `docker could not run: ${created.error.message}` : 'the application database is not ready');
  console.error('start the stack first: docker compose up -d --wait');
  process.exit(created.status || 1);
}

const jest = spawnSync('npx', ['jest', '--config', './test/jest-e2e.json', '--runInBand', ...process.argv.slice(2)], {
  stdio: 'inherit',
});
process.exit(jest.status ?? 1);