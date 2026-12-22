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
];
