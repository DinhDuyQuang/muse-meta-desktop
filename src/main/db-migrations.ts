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
  {
    // Library items (content-addressed blobs under <data>/library) and the chats that reference them (src/main/library-store.ts).
    version: 3,
    name: 'library',
    up: (db) => {
      db.exec(
        'CREATE TABLE library_items (id TEXT PRIMARY KEY, sha256 TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mime TEXT NOT NULL, kind TEXT NOT NULL, ' +
          "size INTEGER NOT NULL, tags TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL, source_path TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, thumb TEXT)",
      );
      db.exec('CREATE INDEX library_items_created ON library_items (created_at)');
      db.exec(
        'CREATE TABLE attachment_refs (attachment_id TEXT NOT NULL, session_id TEXT NOT NULL, turn_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (attachment_id, session_id, turn_id))',
      );
      db.exec('CREATE INDEX attachment_refs_session ON attachment_refs (session_id)');
    },
  },
  {
    // Versioned analyses of Library files (LIB-03, src/main/analysis-store.ts). `sha256` is the file content the version describes.
    version: 4,
    name: 'analysis',
    up: (db) =>
      db.exec(
        'CREATE TABLE analysis (id TEXT PRIMARY KEY, attachment_id TEXT NOT NULL, sha256 TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, content TEXT, ' +
          'model_id TEXT, cli_version TEXT, prompt TEXT NOT NULL, session_id TEXT, turn_id TEXT, source TEXT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT, error TEXT, ' +
          'UNIQUE (attachment_id, version))',
      ),
  },
  {
    // Edits of session images (CHAT-03, src/main/image-versions.ts): source, result, request. `source_copy` is Desktop's copy under <data>/image-versions.
    version: 5,
    name: 'image_versions',
    up: (db) => {
      db.exec(
        'CREATE TABLE image_versions (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL, source_copy TEXT NOT NULL, ' +
          'suggested_path TEXT, prompt TEXT NOT NULL, status TEXT NOT NULL, result_path TEXT, result_sha256 TEXT, turn_id TEXT, model_id TEXT, cli_version TEXT, ' +
          'created_at TEXT NOT NULL, completed_at TEXT, error TEXT, source_changed INTEGER NOT NULL DEFAULT 0)',
      );
      db.exec('CREATE INDEX image_versions_session ON image_versions (session_id)');
    },
  },
  {
    // Local per-turn token & latency telemetry (TOK-01, src/main/telemetry-store.ts).
    version: 6,
    name: 'turn_telemetry',
    up: (db) => {
      db.exec(
        'CREATE TABLE turn_telemetry (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, turn_id TEXT NOT NULL, model_id TEXT, ' +
          'prompt_tokens INTEGER NOT NULL DEFAULT 0, output_tokens INTEGER NOT NULL DEFAULT 0, cached_tokens INTEGER NOT NULL DEFAULT 0, ' +
          'reasoning_tokens INTEGER NOT NULL DEFAULT 0, calls INTEGER NOT NULL DEFAULT 0, retries INTEGER NOT NULL DEFAULT 0, ' +
          'duration_ms INTEGER, ttft_ms INTEGER, terminal TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, ' +
          'UNIQUE (session_id, turn_id))',
      );
      db.exec('CREATE INDEX turn_telemetry_created ON turn_telemetry (created_at)');
    },
  },
  {
    // Long-term scoped Memory (MEM-02, src/main/memory-store.ts).
    version: 7,
    name: 'memories',
    up: (db) => {
      db.exec(
        "CREATE TABLE memories (id TEXT PRIMARY KEY, scope TEXT NOT NULL, project_path TEXT, title TEXT NOT NULL, content TEXT NOT NULL, " +
          "source TEXT NOT NULL DEFAULT 'user', pinned INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, " +
          'excluded INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)',
      );
      db.exec('CREATE INDEX memories_scope ON memories (scope, project_path)');
      db.exec("CREATE VIRTUAL TABLE memories_fts USING fts5(id UNINDEXED, title, content, tokenize='unicode61 remove_diacritics 2')");
    },
  },
  {
    // Local FTS5 RAG over chat history (MEM-03, src/main/rag-store.ts).
    version: 8,
    name: 'rag_chunks',
    up: (db) => {
      db.exec(
        'CREATE TABLE rag_chunks (id TEXT PRIMARY KEY, namespace TEXT NOT NULL, session_id TEXT NOT NULL, turn_id TEXT, ' +
          'role TEXT NOT NULL, session_title TEXT, content TEXT NOT NULL, excluded INTEGER NOT NULL DEFAULT 0, ' +
          'created_at TEXT NOT NULL, indexed_at TEXT NOT NULL)',
      );
      db.exec('CREATE INDEX rag_chunks_ns ON rag_chunks (namespace, excluded)');
      db.exec('CREATE INDEX rag_chunks_session ON rag_chunks (session_id)');
      db.exec("CREATE VIRTUAL TABLE rag_chunks_fts USING fts5(id UNINDEXED, content, tokenize='unicode61 remove_diacritics 2')");
    },
  },
];
