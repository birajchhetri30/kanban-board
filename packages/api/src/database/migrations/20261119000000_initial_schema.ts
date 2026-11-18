import type { Knex } from 'knex';

// The whole schema from docs/data-model.md. Constraints repeat the most important business
// rules, so the database protects them even if application code has a bug.

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('users', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('email').notNullable().unique();
    t.text('name').notNullable();
    t.text('password_hash').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`
    ALTER TABLE users
      ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email)),
      ADD CONSTRAINT users_name_length CHECK (char_length(name) BETWEEN 1 AND 50)
  `);

  await knex.schema.createTable('boards', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.text('name').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(
    `ALTER TABLE boards ADD CONSTRAINT boards_name_length CHECK (char_length(name) BETWEEN 1 AND 100)`,
  );

  await knex.schema.createTable('board_members', (t) => {
    t.uuid('board_id').notNullable().references('boards.id').onDelete('CASCADE');
    t.uuid('user_id').notNullable().references('users.id').onDelete('CASCADE');
    t.text('role').notNullable();
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.primary(['board_id', 'user_id']);
    t.index(['user_id']);
  });
  await knex.raw(`
    ALTER TABLE board_members
      ADD CONSTRAINT board_members_role CHECK (role IN ('owner', 'editor', 'viewer'))
  `);
  // At most one owner per board. Creating a board always adds one, so it's exactly one.
  await knex.raw(
    `CREATE UNIQUE INDEX board_members_one_owner ON board_members (board_id) WHERE role = 'owner'`,
  );

  await knex.schema.createTable('columns', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('board_id').notNullable().references('boards.id').onDelete('CASCADE');
    t.text('name').notNullable();
    t.integer('position').notNullable();
    t.unique(['board_id', 'position']);
  });

  await knex.schema.createTable('cards', (t) => {
    t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
    t.uuid('column_id').notNullable().references('columns.id').onDelete('CASCADE');
    t.text('title').notNullable();
    t.text('description').notNullable().defaultTo('');
    t.integer('position').notNullable();
    t.uuid('created_by').references('users.id').onDelete('SET NULL');
    t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(knex.fn.now());
  });
  await knex.raw(`
    ALTER TABLE cards
      ADD CONSTRAINT cards_title_length CHECK (char_length(title) BETWEEN 1 AND 200),
      ADD CONSTRAINT cards_description_length CHECK (char_length(description) <= 2000),
      ADD CONSTRAINT cards_position_non_negative CHECK (position >= 0),
      -- Checked at commit, so a move can renumber cards inside one transaction.
      ADD CONSTRAINT cards_column_position_unique UNIQUE (column_id, position)
        DEFERRABLE INITIALLY DEFERRED
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('cards');
  await knex.schema.dropTable('columns');
  await knex.schema.dropTable('board_members');
  await knex.schema.dropTable('boards');
  await knex.schema.dropTable('users');
}
