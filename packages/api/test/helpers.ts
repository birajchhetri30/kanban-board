import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { AuthResponse, BoardDetail, BoardSummary, Card } from '@kanban/shared';
import type { Knex } from 'knex';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { KNEX } from '../src/database/database.module.js';
import { LOG_STREAM } from '../src/logging/logging.module.js';

export interface TestContext {
  app: INestApplication<App>;
  db: Knex;
  http: () => ReturnType<typeof request>;
}

/** Builds the real app (real database) the same way main.ts does. */
export async function createTestApp(
  options: { logStream?: NodeJS.WritableStream } = {},
): Promise<TestContext> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  if (options.logStream) builder.overrideProvider(LOG_STREAM).useValue(options.logStream);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>({
    bufferLogs: true,
  });
  configureApp(app);
  // Listen on a random free port (also needed by the socket tests in M2).
  await app.listen(0);
  return { app, db: app.get<Knex>(KNEX), http: () => request(app.getHttpServer()) };
}

/** Empties every table, so each test starts from a clean database. */
export async function resetDb(db: Knex): Promise<void> {
  await db.raw('TRUNCATE users, boards, board_members, columns, cards CASCADE');
}

export interface TestUser extends AuthResponse {
  auth: { Authorization: string };
}

let counter = 0;

export async function registerUser(ctx: TestContext, name = 'User'): Promise<TestUser> {
  counter += 1;
  const res = await ctx
    .http()
    .post('/auth/register')
    .send({
      email: `${name.toLowerCase()}${counter}@example.com`,
      name,
      password: 'password123',
    })
    .expect(201);
  const body = res.body as AuthResponse;
  return { ...body, auth: { Authorization: `Bearer ${body.accessToken}` } };
}

export async function createBoard(
  ctx: TestContext,
  owner: TestUser,
  name = 'Board',
): Promise<BoardDetail> {
  const res = await ctx.http().post('/boards').set(owner.auth).send({ name }).expect(201);
  return getBoard(ctx, owner, (res.body as BoardSummary).id);
}

export async function getBoard(
  ctx: TestContext,
  user: TestUser,
  boardId: string,
): Promise<BoardDetail> {
  const res = await ctx.http().get(`/boards/${boardId}`).set(user.auth).expect(200);
  return res.body as BoardDetail;
}

export async function addMember(
  ctx: TestContext,
  owner: TestUser,
  boardId: string,
  member: TestUser,
  role: 'editor' | 'viewer' = 'editor',
): Promise<void> {
  await ctx
    .http()
    .post(`/boards/${boardId}/members`)
    .set(owner.auth)
    .send({ email: member.user.email, role })
    .expect(201);
}

export async function createCard(
  ctx: TestContext,
  user: TestUser,
  boardId: string,
  columnId: string,
  title: string,
): Promise<Card> {
  const res = await ctx
    .http()
    .post(`/boards/${boardId}/cards`)
    .set(user.auth)
    .send({ columnId, title })
    .expect(201);
  return res.body as Card;
}

/** Card titles per column, in position order: a compact way to assert ordering. */
export function titlesByColumn(board: BoardDetail): string[][] {
  return board.columns.map((column) => column.cards.map((card) => card.title));
}
