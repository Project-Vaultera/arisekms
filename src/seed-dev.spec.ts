// Contract of the first-run seeder: exactly one account, created only when
// missing, and only with a password that was actually supplied.
import { PASSWORD_ENV,seedDev } from './seed-dev';
import { UserService } from './user/services/user.service';

const ACCOUNT = 'dev.secretariat';

describe('seed:dev contract', () => {
  const env = process.env;

  afterEach(() => {
    process.env = env;
  });

  function fakeUsers(existing: boolean) {
    const rows: string[] = existing ? [ACCOUNT] : [];
    const createUser = jest.fn(
      async (_ctx: unknown, input: { username: string; password: string }) => {
        rows.push(input.username);
      },
    );
    const findByUsername = jest.fn(
      async (_ctx: unknown, username: string) =>
        rows.includes(username) ? { id: 1, username } : null,
    );
    return {
      rows,
      createUser,
      findByUsername,
    } as unknown as Partial<UserService> & { rows: string[] } & {
      createUser: jest.Mock;
      findByUsername: jest.Mock;
    };
  }

  function withPassword(value?: string) {
    process.env = { ...env };
    if (value === undefined) {
      delete process.env[PASSWORD_ENV];
    } else {
      process.env[PASSWORD_ENV] = value;
    }
  }

  it('creates the account once', async () => {
    withPassword('a-generated-password');
    const users = fakeUsers(false);
    await seedDev(users);

    expect(users.createUser).toHaveBeenCalledTimes(1);
    expect(users.rows).toEqual([ACCOUNT]);
  });

  it('is safe to run twice', async () => {
    withPassword('a-generated-password');
    const users = fakeUsers(false);
    await seedDev(users);
    await seedDev(users);

    expect(users.createUser).toHaveBeenCalledTimes(1);
  });

  it('leaves an existing account alone, so a changed password survives', async () => {
    withPassword('a-generated-password');
    const users = fakeUsers(true);
    await seedDev(users);

    expect(users.createUser).not.toHaveBeenCalled();
  });

  it('uses the password that was supplied', async () => {
    withPassword('  generated-value  ');
    const users = fakeUsers(false);
    await seedDev(users);

    expect(users.createUser.mock.calls[0][1]).toMatchObject({
      password: 'generated-value',
    });
  });

  it('refuses a blank password and points at setup, instead of a default', async () => {
    withPassword('');
    const users = fakeUsers(false);

    await expect(seedDev(users)).rejects.toThrow(/npm run setup/);
    expect(users.findByUsername).not.toHaveBeenCalled();
  });

  it('refuses a missing password too', async () => {
    withPassword(undefined);
    const users = fakeUsers(false);

    await expect(seedDev(users)).rejects.toThrow(new RegExp(PASSWORD_ENV));
  });
});