import { NestFactory } from '@nestjs/core';

import { ROLE } from './auth/constants/role.constant';
import { RequestContext } from './shared/request-context/request-context.dto';
import {
  handleSeedRefusal,
  resolveSeedPassword,
} from './shared/seeds/seeding-gate';
import { UserService } from './user/services/user.service';

// One account, for a first run: enough to sign in and reach a staff page that
// has something on it. Secretariat rather than IT admin so the navigation is
// short, and secretariat is the role that owns approvals, which is the first
// slice of the app.
//
// Idempotent: the account is matched by username and left alone if it exists,
// so a second run neither duplicates it nor resets a changed password. Remove
// the row to reset it.
export const SEED_NAME = 'seed:dev';
// Same value `cli:dev` gives it-admin; one password to read rather than two.
export const PASSWORD_ENV = 'DEFAULT_ADMIN_USER_PASSWORD';

const ACCOUNT = {
  username: 'dev.secretariat',
  name: 'Dev Secretariat',
  email: 'dev.secretariat@example.com',
  roles: [ROLE.ARISE_SECRETARIAT],
};

// The account creation, given an already resolved password, so a test can drive
// it with a fake UserService.
export async function seedDev(users: {
  findByUsername: UserService['findByUsername'];
  createUser: UserService['createUser'];
}): Promise<void> {
  // Resolved first, so a blank password fails before any work.
  const password = resolveSeedPassword(PASSWORD_ENV, '', process.env);

  const ctx = new RequestContext();
  ctx.requestID = 'seed-dev';

  const existing = await users.findByUsername(ctx, ACCOUNT.username);
  if (existing) {
    console.log(`${SEED_NAME}: ${ACCOUNT.username} already exists, left as is.`);
    return;
  }

  await users.createUser(ctx, {
    ...ACCOUNT,
    password,
    isAccountDisabled: false,
  });

  console.log(`${SEED_NAME}: created ${ACCOUNT.username} (${ACCOUNT.roles[0]}).`);
  console.log(`Password: value of ${PASSWORD_ENV} in .env.`);
  console.log('Sign in at http://localhost:5176/login, then open /approvals.');
}

async function main() {
  // Checked before AppModule is loaded. That import is hoisted, and loading it
  // builds the config module, whose Joi schema rejects a blank value: a static
  // import surfaces the Joi dump at import time and never reaches this.
  try {
    resolveSeedPassword(PASSWORD_ENV, '', process.env);
  } catch (error) {
    if (handleSeedRefusal(error)) {
      return;
    }
    throw error;
  }

  const { AppModule } = await import('./app.module');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    await seedDev(app.get(UserService));
  } finally {
    await app.close();
  }
}

// Skipped when the spec imports this file: the spec would otherwise run the real
// bootstrap and hit `process.exit` from Nest's teardown.
if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}