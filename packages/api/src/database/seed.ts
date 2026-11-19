/* oxlint-disable no-console -- command-line script: output is for the operator */
// Fills a database with demo data: three users with different roles on one board.
//   Development: `npm run db:seed`
//   Docker:      `docker compose exec api node dist/database/seed.js`
// The passwords are for local demos only. Running it twice does nothing the second time.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from 'bcryptjs';
import knex, { type Knex } from 'knex';

export const DEMO_PASSWORD = 'demo-password';

const users = [
  { email: 'alice@demo.test', name: 'Alice', role: 'owner' },
  { email: 'bob@demo.test', name: 'Bob', role: 'editor' },
  { email: 'carol@demo.test', name: 'Carol', role: 'viewer' },
] as const;

const cards: Record<string, string[]> = {
  'To Do': ['Write the load test', 'Add a card colour picker', 'Draw the CI/CD diagram'],
  'In Progress': ['Prepare the presentation', 'Review ADR 0007'],
  Done: ['Set up the monorepo', 'JWT login', 'Real-time card moves'],
};

export async function seed(db: Knex): Promise<boolean> {
  const existing = await db('users').where({ email: users[0].email }).first();
  if (existing) return false;

  const passwordHash = await hash(DEMO_PASSWORD, 10);
  await db.transaction(async (trx) => {
    const ids: Record<string, string> = {};
    for (const user of users) {
      const [row] = await trx('users')
        .insert({ email: user.email, name: user.name, password_hash: passwordHash })
        .returning('id');
      ids[user.email] = row.id;
    }

    const [board] = await trx('boards')
      .insert({ name: 'Capstone launch' })
      .returning('id');
    await trx('board_members').insert(
      users.map((u) => ({ board_id: board.id, user_id: ids[u.email], role: u.role })),
    );

    const columnNames = Object.keys(cards);
    const columns = await trx('columns')
      .insert(
        columnNames.map((name, position) => ({ board_id: board.id, name, position })),
      )
      .returning(['id', 'name']);
    // Alternate the creator between Alice and Bob (Carol is a viewer and can't add
    // cards), so the demo board shows more than one person's cards.
    let added = 0;
    for (const column of columns) {
      await trx('cards').insert(
        cards[column.name].map((title, position) => ({
          column_id: column.id,
          title,
          position,
          created_by: ids[users[added++ % 2].email],
        })),
      );
    }
  });
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  const db = knex({ client: 'pg', connection: url });
  try {
    const created = await seed(db);
    console.log(
      created
        ? `Demo data created. Log in as ${users.map((u) => `${u.email} (${u.role})`).join(', ')} with the password "${DEMO_PASSWORD}".`
        : 'Demo data already exists, nothing to do.',
    );
  } finally {
    await db.destroy();
  }
}
