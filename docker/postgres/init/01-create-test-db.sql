-- Runs once when the Postgres volume is first created.
-- A separate database for automated tests, so e2e tests never touch dev data.
-- No OWNER clause: init scripts run as POSTGRES_USER, so that user owns it.
CREATE DATABASE kanban_test;
