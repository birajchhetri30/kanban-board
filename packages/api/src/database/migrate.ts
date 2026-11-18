/* oxlint-disable no-console -- command-line script: output is for the operator */
// Runs database migrations, outside the Nest app.
//   Development: `npm run db:migrate`   (Node runs this .ts file directly)
//   Production:  `node dist/database/migrate.js`
// Usage: migrate [latest|rollback]   (default: latest)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import knex from 'knex';

const here = path.dirname(fileURLToPath(import.meta.url));
// Load the migrations with the same extension as this file: .ts in dev, .js once compiled.
const extension = path.extname(fileURLToPath(import.meta.url));

export const migrationConfig = {
  directory: path.join(here, 'migrations'),
  loadExtensions: [extension],
};

export async function migrate(databaseUrl: string, action = 'latest'): Promise<void> {
  const db = knex({ client: 'pg', connection: databaseUrl });
  try {
    if (action === 'rollback') {
      const [batch, files] = await db.migrate.rollback(migrationConfig, true);
      console.log(`Rolled back batch ${batch}: ${files.length} migration(s)`);
    } else {
      const [batch, files] = await db.migrate.latest(migrationConfig);
      console.log(
        files.length ? `Batch ${batch}: ran ${files.join(', ')}` : 'Already up to date',
      );
    }
  } finally {
    await db.destroy();
  }
}

// Only run when executed directly, not when imported (e.g. by the test setup).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is not set');
    process.exit(1);
  }
  await migrate(url, process.argv[2]);
}
