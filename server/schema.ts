import { Database } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 数据库结构集中在这里：HTTP 服务和 `import-todos` 子命令共用，
 * 避免两边对表结构的理解出现偏差。
 */
const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '[]',
  content TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  course TEXT,
  due TEXT,
  done INTEGER DEFAULT 0,
  note TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_todos_due ON todos (done, due);
`;

/** 给已经存在的表补列（CREATE TABLE IF NOT EXISTS 不会改旧表）。 */
const ensureColumn = (db: Database, table: string, column: string, definition: string) => {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
};

export const openDatabase = (dataDir: string): Database => {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, 'data.db'), { create: true });
  db.exec(SCHEMA);
  ensureColumn(db, 'todos', 'completed_at', 'TEXT');
  // 待办 CLI / 定时推送可能和 HTTP 服务同时写库，遇到锁时多等一会儿
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
};

export type TodoRow = {
  id: number;
  title: string;
  course: string | null;
  due: string | null;
  done: number;
  note: string | null;
  created_at: string;
  completed_at: string | null;
};
