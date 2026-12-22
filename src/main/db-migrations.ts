import type { DatabaseSync } from 'node:sqlite';

/**
 * Ordered schema migrations of the app database (src/main/db.ts). Append new
 * entries with the next version; never edit or reorder an applied one. Each
 * `up` runs inside one `BEGIN IMMEDIATE … COMMIT` and must not open its own
 * transaction.
 */
export interface Migration {
  version: number;
  name: string;
  up: (db: DatabaseSync) => void;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'meta',
    up: (db) => db.exec('CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT)'),
  },
  {
    // Sidebar previews of sessions whose list row has no name/title/first prompt (src/main/previews.ts).
    version: 2,
    name: 'session_previews',
    up: (db) => db.exec('CREATE TABLE session_previews (session_id TEXT PRIMARY KEY, title TEXT, first_prompt TEXT, updated_at TEXT NOT NULL)'),
  },
];
