#!/usr/bin/env node
// Fill secrets that an env template cannot carry, in place.
//
// Two values block a first run and are best supplied by a machine rather than a
// human: an RS256 keypair to sign JWTs, and a database password baked into the
// Postgres volume on first start.
//
// Stored inline in the file (base64 has no line breaks) so no .env parser can
// mangle them, and replaced on every run rather than appended, so re-running is
// safe.
//
//   node scripts/init-env.mjs .env
//
// The JWT pair must be RSA PEM: jwt-auth.strategy.ts forces RS256, which an
// HS256 secret does not satisfy.
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';

const file = process.argv[2] ?? '.env';

// The JWT pair is cached here and reused on every run. Regenerating it would
// invalidate every token on a re-run, which "safe to re-run" must not do.
// Deliberately not inside `.env`: a key is easier to inspect and copy as a PEM
// file than as one 1.6 KB line. 0700, because the private key is in it.
const KEYS_DIR = 'scripts/keys';
const PRIVATE_KEY = `${KEYS_DIR}/jwt.private`;
const PUBLIC_KEY = `${KEYS_DIR}/jwt.public`;

const CLASSES = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'abcdefghijklmnopqrstuvwxyz',
  '0123456789',
];
// Letters and digits only, on purpose. This value passes through .env, Compose
// interpolation, the Postgres entrypoint and SCRAM; characters with a shell,
// dotenv or ${} meaning (`$ # * " '`) are where those layers disagreed, leaving
// the API holding a password the database had stored differently.
const EXTRA = '';
const LENGTH = 32;

const MAIL_CLASSES = [
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  'abcdefghijklmnopqrstuvwxyz',
  '0123456789',
];
// A mail inbox needs a symbol to be accepted by the production mail service, so
// unlike DB_PASS this one cannot be alphanumeric-only. Keep the symbol off `$`,
// which Compose would interpolate, and off quotes, which .env strips.
const MAIL_EXTRA = '#%@!-_';
const MAIL_LENGTH = 24;

// `>` characters are here to be stripped, not to be read.
function generate(charsets, length) {
  const all = charsets.join('');
  const chars = charsets.map((c) => pick(c));
  while (chars.length < length) {
    chars.push(pick(all));
  }
  // Shuffle, so the guaranteed classes are not a predictable prefix.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomBytes(1)[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

// `% len` alone is slightly biased toward the first characters of a class,
// which matters for a password: its last letter or two would come up less
// often. Draw again when the byte lands past the last whole multiple, so every
// character is equally likely.
function pick(chars) {
  const limit = 256 - (256 % chars.length);
  let byte = randomBytes(1)[0];
  while (byte >= limit) {
    byte = randomBytes(1)[0];
  }
  return chars[byte % chars.length];
}

function strongPassword() {
  return generate(CLASSES, LENGTH);
}

function mailPassword() {
  return generate([...MAIL_CLASSES, MAIL_EXTRA], MAIL_LENGTH);
}

const b64 = (value) => Buffer.from(value, 'utf8').toString('base64');

function jwtKeys() {
  if (existsSync(PRIVATE_KEY) && existsSync(PUBLIC_KEY)) {
    return {
      publicKey: readFileSync(PUBLIC_KEY, 'utf8'),
      privateKey: readFileSync(PRIVATE_KEY, 'utf8'),
      generated: false,
    };
  }
  return {
    ...generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    }),
    generated: true,
  };
}

const { publicKey, privateKey, generated } = jwtKeys();

let env = readFileSync(file, 'utf8');

// A pair already in .env wins over a new one, so an .env written before the
// files existed keeps signing with the key its tokens were issued under.
const values = {};
if (!/^JWT_PUBLIC_KEY_BASE64=.+$/m.test(env)) {
  values.JWT_PUBLIC_KEY_BASE64 = b64(publicKey);
  values.JWT_PRIVATE_KEY_BASE64 = b64(privateKey);
  if (generated) {
    mkdirSync(KEYS_DIR, { recursive: true, mode: 0o700 });
    chmodSync(KEYS_DIR, 0o700);
    writeFileSync(PRIVATE_KEY, privateKey, { mode: 0o600 });
    writeFileSync(PUBLIC_KEY, publicKey);
  }
}

// Only fill an empty DB_PASS. A Postgres volume keeps the password it was
// initialised with, so rotating this on an existing volume is a login failure,
// and the volume outlives re-runs while the file may not.
if (!/^DB_PASS=.+$/m.test(env)) {
  values.DB_PASS = strongPassword();
}

// Same rule for the Mailpit inbox password, and for the same reason.
if (!/^INBOX_PASSWORD=.+$/m.test(env)) {
  values.INBOX_PASSWORD = mailPassword();
}

for (const [key, value] of Object.entries(values)) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  if (pattern.test(env)) {
    env = env.replace(pattern, line);
  } else {
    env += `${env.endsWith('\n') ? '' : '\n'}${line}`;
  }
}

writeFileSync(file, env);

console.log(`Wrote to ${file}:`);
console.log(
  values.JWT_PRIVATE_KEY_BASE64
    ? `  JWT_*_BASE64  from ${PRIVATE_KEY}`
    : '  JWT_*_BASE64  kept (already set)',
);
console.log(
  values.DB_PASS
    ? '  DB_PASS  fresh 32-char password'
    : '  DB_PASS  kept (already set)',
);
console.log(
  values.INBOX_PASSWORD
    ? '  INBOX_PASSWORD  fresh 24-char Mailpit inbox password'
    : '  INBOX_PASSWORD  kept (already set)',
);
console.log(
  '\nIf you later change DB_PASS, an existing Postgres volume keeps the old ' +
    'one and the API fails to connect: run `docker compose down -v` once.',
);