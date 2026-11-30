import { HttpStatus, INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createConnection, getConnection, getConnectionManager } from 'typeorm';

import { ROLE } from '../src/auth/constants/role.constant';
import { LoginInput } from '../src/auth/dtos/auth-login-input.dto';
import { AuthTokenOutput } from '../src/auth/dtos/auth-token-output.dto';
import { RequestContext } from '../src/shared/request-context/request-context.dto';
import { CreateUserInput } from '../src/user/dtos/user-create-input.dto';
import { UserOutput } from '../src/user/dtos/user-output.dto';
import { UserService } from '../src/user/services/user.service';

// The server and credentials come from `setup-e2e` (run before AppModule is
// imported), so the helper's own connections always meet the app's. They stay
// separate: adding `TEST_DB_CONNECTION_NAME` to the app's manager would throw on
// a second reset, and the app connection wraps a named one with app options.
const TEST_DB_CONNECTION_NAME = 'e2e_test_connection';
const TEST_DB_HOST = process.env.DB_HOST!;
const TEST_DB_PORT = Number(process.env.DB_PORT);

export const TEST_DB_NAME = 'e2e_test_db';

export const resetDBBeforeTest = async (): Promise<void> => {
  // This overwrites the DB_NAME used in the SharedModule's TypeORM init.
  // All the tests will run against the e2e db due to this overwrite.
  process.env.DB_NAME = TEST_DB_NAME;

  console.log(`Dropping ${TEST_DB_NAME} database and recreating it`);
  const connection = await createConnection({
    name: TEST_DB_CONNECTION_NAME,
    type: 'postgres',
    host: TEST_DB_HOST,
    port: TEST_DB_PORT,
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: 'postgres',
  });

  // A leftover connection keeps `drop database` a silent no-op (`if exists`),
  // and the `create` then fails on the existing one.
  await connection.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [TEST_DB_NAME]);
  await connection.query(`drop database if exists ${TEST_DB_NAME}`);
  await connection.query(`create database ${TEST_DB_NAME}`);

  await connection.close();
};

export const createDBEntities = async (): Promise<void> => {
  console.log(`Creating entities in ${TEST_DB_NAME} database`);
  await createConnection({
    name: TEST_DB_CONNECTION_NAME,
    type: 'postgres',
    host: TEST_DB_HOST,
    port: TEST_DB_PORT,
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: TEST_DB_NAME,
    entities: [__dirname + '/../src/**/*.entity{.ts,.js}'],
    synchronize: true,
  });
};

export const seedAdminUser = async (
  app: INestApplication,
): Promise<{ adminUser: UserOutput; authTokenForAdmin: AuthTokenOutput }> => {
  const defaultAdmin: CreateUserInput = {
    name: 'Default Admin User',
    username: 'default-admin',
    password: 'default-admin-password',
    roles: [ROLE.ARISE_IT_ADMIN],
    isAccountDisabled: false,
    email: 'default-admin@example.com',
  };

  const ctx = new RequestContext();

  // Creating Admin User
  const userService = app.get(UserService);
  const userOutput = await userService.createUser(ctx, defaultAdmin);

  const loginInput: LoginInput = {
    username: defaultAdmin.username,
    password: defaultAdmin.password,
  };

  // Logging in Admin User to get AuthToken
  const loginResponse = await request(app.getHttpServer())
    .post('/auth/login')
    .send(loginInput)
    .expect(HttpStatus.OK);

  const authTokenForAdmin: AuthTokenOutput = loginResponse.body.data;

  const adminUser: UserOutput = JSON.parse(JSON.stringify(userOutput));

  return { adminUser, authTokenForAdmin };
};

// Called both right after the schema is created (the app must not share this
// connection) and again in `afterAll`, so it must tolerate being closed twice.
export const closeDBAfterTest = async (): Promise<void> => {
  const manager = getConnectionManager();
  if (!manager.has(TEST_DB_CONNECTION_NAME)) return;
  const connection = getConnection(TEST_DB_CONNECTION_NAME);
  if (connection.isConnected) await connection.close();
};

// e2e suites need a live database. Plain `npm test` also runs these files,
// often without a stack; `setup-e2e` has already said whether there is one, and
// skipping the suite here keeps the assertions from running against nothing.
export function describeDb(name: string, suite: () => void): void {
  const live = process.env.E2E_DB_REACHABLE === 'true';
  (live ? describe : describe.skip)(name, suite);
}
