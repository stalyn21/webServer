import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { pino } from 'pino';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { UserModel, type Role } from '../src/modules/users/user.model.js';

const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'another-strong-password';
const SECRET = 'test-secret-with-at-least-32-characters';
const logger = pino({ level: 'silent' });

let mongo: MongoMemoryServer;
let app: ReturnType<typeof createApp>;

const testEnv = (overrides: Record<string, string> = {}) =>
  loadEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://unused',
    JWT_SECRET: SECRET,
    BCRYPT_ROUNDS: '4',
    AUTH_RATE_LIMIT: '1000',
    CORS_ORIGINS: 'https://app.example.com',
    ...overrides,
  });

const person = (email: string) => ({
  firstName: 'Ada',
  lastName: 'Lovelace',
  email,
  password: PASSWORD,
});

const login = (email: string, password = PASSWORD) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

async function createSession(email: string, role: Role = 'user') {
  const user = await new AuthService(testEnv()).createUser(person(email), role);
  const res = await login(email);
  return { id: user.id as string, auth: `Bearer ${res.body.data.accessToken}` };
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await UserModel.init();
  app = createApp(testEnv(), logger);
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await UserModel.deleteMany();
});

describe('environment', () => {
  it('rejects a missing or short JWT secret', () => {
    expect(() => testEnv({ JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ MONGODB_URI: 'mongodb://x' })).toThrow(/JWT_SECRET/);
  });
});

describe('platform', () => {
  it('reports health', async () => {
    await request(app).get('/health/live').expect(200);
    await request(app).get('/health/ready').expect(200);
  });

  it('only allows configured CORS origins', async () => {
    const allowed = await request(app).get('/health/live').set('Origin', 'https://app.example.com');
    const denied = await request(app).get('/health/live').set('Origin', 'https://evil.example.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns JSON errors for unknown routes and bad bodies', async () => {
    expect((await request(app).get('/nope').expect(404)).body.error.code).toBe('NOT_FOUND');
    const post = () => request(app).post('/api/v1/auth/login').type('json');
    expect((await post().send('{bad').expect(400)).body.error.code).toBe('INVALID_JSON');
    await post().send(JSON.stringify({ email: 'x'.repeat(20_000) })).expect(413);
  });
});

describe('registration', () => {
  const register = (body: object) => request(app).post('/api/v1/auth/register').send(body);

  it('creates a regular user, hashes the password and never exposes it', async () => {
    const res = await register(person('ADA@Example.com')).expect(201);
    expect(res.body.data).toMatchObject({ email: 'ada@example.com', role: 'user' });
    expect(JSON.stringify(res.body)).not.toMatch(/password|tokenVersion/i);
    const stored = await UserModel.findOne().select('+passwordHash');
    expect(stored?.passwordHash).toMatch(/^\$2/);
  });

  it.each([{ role: 'admin' }, { permissionLevel: 1 }, { tokenVersion: 9 }])(
    'rejects privileged field %o',
    async (extra) => {
      await register({ ...person('ada@example.com'), ...extra }).expect(400);
      expect(await UserModel.countDocuments()).toBe(0);
    },
  );

  it.each(['short', 'x'.repeat(73), 'ñ'.repeat(37)])('rejects password %s', async (password) => {
    await register({ ...person('ada@example.com'), password }).expect(400);
  });

  it('rejects duplicate emails, including concurrent requests', async () => {
    const results = await Promise.all([
      register(person('ada@example.com')),
      register(person('ADA@example.com')),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  });
});

describe('login and tokens', () => {
  it('uses the same response for unknown users and wrong passwords', async () => {
    await createSession('ada@example.com');
    const wrong = await login('ada@example.com', 'wrong-password').expect(401);
    const unknown = await login('nobody@example.com').expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('rejects NoSQL operators', async () => {
    await createSession('ada@example.com');
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } })
      .expect(400);
  });

  it('issues expiring tokens and records the login', async () => {
    const { id, auth } = await createSession('ada@example.com');
    const claims = jwt.decode(auth.slice(7)) as jwt.JwtPayload;
    expect((claims.exp ?? 0) - (claims.iat ?? 0)).toBe(900);
    expect((await UserModel.findById(id))?.lastLoginAt).toBeInstanceOf(Date);
    await request(app).get('/api/v1/auth/me').set('Authorization', auth).expect(200);
  });

  it('rejects missing, expired, unsigned and foreign tokens', async () => {
    const { id } = await createSession('ada@example.com');
    const claims = { version: 0 };
    const base = { subject: id, issuer: 'web-server', audience: 'web-server-api' };
    const tokens = [
      'garbage',
      jwt.sign(claims, SECRET, { ...base, expiresIn: -1 }),
      jwt.sign(claims, null, { ...base, algorithm: 'none' }),
      jwt.sign(claims, 'x'.repeat(32), base),
      jwt.sign(claims, SECRET, { ...base, audience: 'other' }),
    ];
    await request(app).get('/api/v1/auth/me').expect(401);
    for (const token of tokens) {
      await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(401);
    }
  });

  it('changes the password and revokes earlier tokens', async () => {
    const { auth } = await createSession('ada@example.com');
    const change = (currentPassword: string) =>
      request(app)
        .put('/api/v1/auth/password')
        .set('Authorization', auth)
        .send({ currentPassword, newPassword: NEW_PASSWORD });

    await change('wrong-password').expect(401);
    await change(PASSWORD).expect(204);
    await request(app).get('/api/v1/auth/me').set('Authorization', auth).expect(401);
    await login('ada@example.com').expect(401);
    await login('ada@example.com', NEW_PASSWORD).expect(200);
  });

  it('limits repeated attempts', async () => {
    const limited = createApp(testEnv({ AUTH_RATE_LIMIT: '2' }), logger);
    const attempt = () =>
      request(limited)
        .post('/api/v1/auth/login')
        .send({ email: 'ada@example.com', password: 'wrong-password' });
    await attempt().expect(401);
    await attempt().expect(401);
    expect((await attempt().expect(429)).body.error.code).toBe('TOO_MANY_REQUESTS');
  });
});

describe('users', () => {
  const call = (method: 'get' | 'patch' | 'put' | 'delete', path: string, auth: string) =>
    request(app)[method](`/api/v1/users${path}`).set('Authorization', auth);

  it('only lets administrators list users, with pagination and no secrets', async () => {
    const admin = await createSession('admin@example.com', 'admin');
    const user = await createSession('ada@example.com');
    await call('get', '', user.auth).expect(403);
    const res = await call('get', '?page=2&limit=1', admin.auth).expect(200);
    expect(res.body.meta).toEqual({ page: 2, limit: 1, total: 2 });
    expect(res.body.data).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(/password|\$2/i);
    await call('get', '?limit=1000', admin.auth).expect(400);
  });

  it('keeps regular users away from other accounts', async () => {
    const ada = await createSession('ada@example.com');
    const bob = await createSession('bob@example.com');
    await call('get', `/${bob.id}`, ada.auth).expect(403);
    await call('patch', `/${bob.id}`, ada.auth).send({ firstName: 'Eve' }).expect(403);
    await call('delete', `/${bob.id}`, ada.auth).expect(403);
    await call('put', `/${ada.id}/role`, ada.auth).send({ role: 'admin' }).expect(403);
  });

  it('lets users edit their profile but not privileged fields', async () => {
    const ada = await createSession('ada@example.com');
    await createSession('bob@example.com');
    const res = await call('patch', `/${ada.id}`, ada.auth).send({ firstName: 'Augusta' }).expect(200);
    expect(res.body.data.firstName).toBe('Augusta');
    for (const body of [{ role: 'admin' }, { passwordHash: 'x' }, { password: NEW_PASSWORD }, {}]) {
      await call('patch', `/${ada.id}`, ada.auth).send(body).expect(400);
    }
    await call('patch', `/${ada.id}`, ada.auth).send({ email: 'bob@example.com' }).expect(409);
  });

  it('applies role changes and revokes earlier tokens', async () => {
    const admin = await createSession('admin@example.com', 'admin');
    const ada = await createSession('ada@example.com');
    await call('put', `/${ada.id}/role`, admin.auth).send({ role: 'root' }).expect(400);
    await call('put', `/${ada.id}/role`, admin.auth).send({ role: 'admin' }).expect(200);
    await call('get', '', ada.auth).expect(401);
    await call('put', `/${admin.id}/role`, admin.auth).send({ role: 'user' }).expect(403);
  });

  it('deletes users and invalidates their tokens', async () => {
    const admin = await createSession('admin@example.com', 'admin');
    const ada = await createSession('ada@example.com');
    await call('delete', `/${ada.id}`, admin.auth).expect(204);
    await call('get', `/${ada.id}`, ada.auth).expect(401);
    await call('get', `/${ada.id}`, admin.auth).expect(404);
    await call('get', '/not-an-id', admin.auth).expect(400);
    await call('delete', `/${admin.id}`, admin.auth).expect(403);
  });
});
