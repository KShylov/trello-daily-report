import Database from 'better-sqlite3';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), 'migrations');

export function runMigrations(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const appliedMigrations = new Set(
    database.prepare('SELECT version FROM schema_migrations').pluck().all(),
  );
  const migrationFiles = readdirSync(migrationsDirectory)
    .filter((fileName) => fileName.endsWith('.sql'))
    .sort();

  for (const migrationFile of migrationFiles) {
    if (appliedMigrations.has(migrationFile)) {
      continue;
    }

    const migrationSql = readFileSync(join(migrationsDirectory, migrationFile), 'utf8');
    const applyMigration = database.transaction(() => {
      database.exec(migrationSql);
      database.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(migrationFile);
    });

    applyMigration();
  }
}

export function openDatabase(databasePath) {
  const database = new Database(databasePath);
  database.pragma('foreign_keys = ON');

  try {
    runMigrations(database);
  } catch (error) {
    database.close();
    throw error;
  }

  return database;
}
