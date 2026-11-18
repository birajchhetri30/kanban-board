/* oxlint-disable no-console -- command-line script: output is for the operator */
// Runs database migrations, outside the Nest app.
//   Development: `npm run db:migrate`   (Node runs this .ts file directly)
//   Production:  `node dist/database/migrate.js`
// Usage: migrate [latest|rollback]   (default: latest)
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import knex, { type Knex } from 'knex';

const here = path.dirname(fileURLToPath(import.meta.url));
// Load the migrations with the same extension as this file: .ts in dev, .js once compiled.
const extension = path.extname(fileURLToPath(import.meta.url));

/**
 * Reads migration files from a folder and names them **without their extension**.
 *
 * knex's built-in loader records "001_x.ts" when run from source and "001_x.js" when run
 * from the build, so a database migrated in one mode looked "corrupt" to the other. With
 * extension-free names, both modes agree on what has already run.
 */
export class FileMigrationSource implements Knex.MigrationSource<string> {
  // Plain fields (no constructor parameter properties): Node runs this file directly in
  // development, and its built-in TypeScript support only strips types.
  private readonly directory: string;
  private readonly ext: string;

  constructor(directory: string, ext: string) {
    this.directory = directory;
    this.ext = ext;
  }

  async getMigrations(): Promise<string[]> {
    const files = await readdir(this.directory);
    return files.filter((f) => f.endsWith(this.ext) && !f.endsWith('.d.ts')).toSorted();
  }

  getMigrationName(file: string): string {
    return path.basename(file, this.ext);
  }

  getMigration(file: string): Promise<Knex.Migration> {
    return import(
      pathToFileURL(path.join(this.directory, file)).href
    ) as Promise<Knex.Migration>;
  }
}

export const migrationConfig: Knex.MigratorConfig = {
  migrationSource: new FileMigrationSource(path.join(here, 'migrations'), extension),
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
