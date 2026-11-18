import type { ApiError, AuthResponse } from '@kanban/shared';
import { createTestApp, registerUser, resetDb, type TestContext } from './helpers.js';

describe('Auth (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  beforeEach(() => resetDb(ctx.db));
  afterAll(() => ctx.app.close());

  const register = (body: object) => ctx.http().post('/auth/register').send(body);

  it('registers a user, stores the email lower-case and the password hashed', async () => {
    const res = await register({
      email: '  Alice@Example.COM ',
      name: ' Alice ',
      password: 'password123',
    }).expect(201);

    const body = res.body as AuthResponse;
    expect(body.user).toMatchObject({ email: 'alice@example.com', name: 'Alice' });
    expect(body.accessToken).toEqual(expect.any(String));
    expect(JSON.stringify(body)).not.toContain('password');

    const row = await ctx.db('users').where({ email: 'alice@example.com' }).first();
    expect(row.password_hash).not.toBe('password123');
  });

  it('rejects a duplicate email with 409', async () => {
    const body = { email: 'bob@example.com', name: 'Bob', password: 'password123' };
    await register(body).expect(201);
    const res = await register({ ...body, email: 'BOB@example.com' }).expect(409);
    expect((res.body as ApiError).code).toBe('CONFLICT');
  });

  it.each([
    [{ email: 'not-an-email', name: 'A', password: 'password123' }, 'email'],
    [{ email: 'a@example.com', name: '', password: 'password123' }, 'name'],
    [{ email: 'a@example.com', name: 'A', password: 'short' }, 'password'],
    [{ email: 'a@example.com', name: 'A', password: 'x'.repeat(73) }, 'password'],
    [
      { email: 'a@example.com', name: 'A', password: 'password123', admin: true },
      'admin',
    ],
  ])('rejects invalid input %j', async (body, field) => {
    const res = await register(body).expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((res.body as ApiError).message).toContain(field);
  });

  it('logs in with the right password and returns a working token', async () => {
    const user = await registerUser(ctx, 'Carol');
    const res = await ctx
      .http()
      .post('/auth/login')
      .send({ email: user.user.email.toUpperCase(), password: 'password123' })
      .expect(200);
    const token = (res.body as AuthResponse).accessToken;

    const me = await ctx
      .http()
      .get('/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(me.body).toEqual(user.user);
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    const user = await registerUser(ctx, 'Dave');
    const wrong = await ctx
      .http()
      .post('/auth/login')
      .send({ email: user.user.email, password: 'wrong-password' })
      .expect(401);
    const unknown = await ctx
      .http()
      .post('/auth/login')
      .send({ email: 'nobody@example.com', password: 'password123' })
      .expect(401);
    expect((wrong.body as ApiError).message).toBe((unknown.body as ApiError).message);
  });

  it('protects routes by default', async () => {
    await ctx.http().get('/auth/me').expect(401);
    await ctx
      .http()
      .get('/boards')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
  });

  it('returns 401 from /auth/me when the account no longer exists', async () => {
    const user = await registerUser(ctx, 'Erin');
    await ctx.db('users').where({ id: user.user.id }).delete();
    await ctx.http().get('/auth/me').set(user.auth).expect(401);
  });

  it('returns a correlation id header and puts it in error bodies', async () => {
    const res = await ctx
      .http()
      .get('/auth/me')
      .set('x-correlation-id', 'test-correlation-1')
      .expect(401);
    expect(res.headers['x-correlation-id']).toBe('test-correlation-1');
    expect((res.body as ApiError).correlationId).toBe('test-correlation-1');
  });
});
