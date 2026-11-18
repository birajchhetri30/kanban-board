import { existsSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

// Local runs read the repo-root .env (CI sets the variables directly).
if (existsSync('../../.env')) process.loadEnvFile('../../.env');

const testDatabaseUrl =
  process.env.DATABASE_URL_TEST ?? 'postgres://kanban:kanban@localhost:5432/kanban_test';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Unit and e2e tests run together so coverage is measured on both.
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/**/*.e2e-spec.ts'],
          globalSetup: ['test/global-setup.ts'],
          // e2e files share one database, so they run one at a time.
          fileParallelism: false,
          env: {
            NODE_ENV: 'test',
            DATABASE_URL: testDatabaseUrl,
            JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
            LOG_LEVEL: 'silent',
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        'src/**/*.spec.ts',
        'src/main.ts', // boot only
        'src/database/migrate.ts', // CLI wrapper, exercised by the test setup
        'src/database/seed.ts', // demo-data script, exercised by test/seed.e2e-spec.ts
        'src/database/migrations/**', // run by the test setup, not unit-testable
      ],
      reporter: ['text', 'json-summary', 'lcov'],
      // Branches sit lower: compiled decorators add branches (e.g. design-type metadata) that
      // no test can reach. Lines are the gate the brief asks for.
      thresholds: { lines: 90, statements: 90, functions: 90, branches: 80 },
    },
  },
});
