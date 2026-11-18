import { migrate } from '../src/database/migrate.js';

/** Runs once before the e2e suite: brings the test database schema up to date. */
export default async function setup(): Promise<void> {
  const url = process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL_TEST to run the e2e tests');
  await migrate(url);
}
