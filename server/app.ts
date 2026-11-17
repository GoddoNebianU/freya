import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isSea } from './sea.ts';
import { seed } from './seed.ts';
import { seaStatic } from './static.ts';

export type ServeOptions = {
  host: string;
  port: number;
  dataDir: string;
};

/** 启动 HTTP 服务：参数全部由命令行提供，应用本身不鉴权、不读配置文件。 */
export const start = ({ host, port, dataDir }: ServeOptions): void => {
  mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(join(dataDir, 'data.db'));

  db.exec(`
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
`);

  type EntryRow = { id: number; category: string; title: string; tags: string; content: string };

  const readEntries = () =>
    (db.prepare('SELECT id, category, title, tags, content FROM entries ORDER BY id').all() as EntryRow[]).map(
      (row) => ({ ...row, tags: JSON.parse(row.tags) as string[] }),
    );

  const readCategoryOrder = (): string[] => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('category_order') as
      | { value: string }
      | undefined;
    try {
      const parsed: unknown = JSON.parse(row?.value ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === 'string') : [];
    } catch {
      return [];
    }
  };

  const writeCategoryOrder = (order: string[]) => {
    db.prepare(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    ).run('category_order', JSON.stringify(order));
  };

  // 已保存的顺序在前，未出现在顺序里的新分类按条目出现顺序追加
  const mergeCategoryOrder = (entries: { category: string }[]): string[] => {
    const present = [...new Set(entries.map((entry) => entry.category))];
    const known = readCategoryOrder().filter((name) => present.includes(name));
    return [...known, ...present.filter((name) => !known.includes(name))];
  };

  if ((db.prepare('SELECT COUNT(*) AS n FROM entries').get() as { n: number }).n === 0) {
    const insert = db.prepare('INSERT INTO entries (category, title, tags, content) VALUES (?, ?, ?, ?)');
    for (const [category, entries] of Object.entries(seed)) {
      for (const [title, tags, content] of entries) insert.run(category, title, JSON.stringify(tags), content);
    }
  }

  const cleanText = (value: unknown, max: number): string =>
    typeof value === 'string' ? value.trim().slice(0, max) : '';

  const cleanTags = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    const tags = value
      .filter((tag): tag is string => typeof tag === 'string')
      .map((tag) => tag.trim().slice(0, 24))
      .filter(Boolean);
    return [...new Set(tags)].slice(0, 12);
  };

  const readBody = <T>(c: Context): Promise<Partial<T>> => c.req.json<Partial<T>>().catch(() => ({}));

  const readEntry = async (c: Context) => {
    const body = await readBody<{ category: string; title: string; tags: string[]; content: string }>(c);
    return {
      category: cleanText(body.category, 24),
      title: cleanText(body.title, 120),
      tags: cleanTags(body.tags),
      content: cleanText(body.content, 5000),
    };
  };

  const app = new Hono();

  app.get('/api/data', (c) => {
    const entries = readEntries();
    return c.json({ entries, categoryOrder: mergeCategoryOrder(entries) });
  });

  app.post('/api/entries', async (c) => {
    const entry = await readEntry(c);
    if (!entry.category) return c.json({ error: '分类不能为空' }, 400);
    if (!entry.title) return c.json({ error: '标题不能为空' }, 400);
    const id = Number(
      db
        .prepare('INSERT INTO entries (category, title, tags, content) VALUES (?, ?, ?, ?)')
        .run(entry.category, entry.title, JSON.stringify(entry.tags), entry.content).lastInsertRowid,
    );
    return c.json({ id, ...entry }, 201);
  });

  app.patch('/api/entries/:id', async (c) => {
    const entry = await readEntry(c);
    if (!entry.category) return c.json({ error: '分类不能为空' }, 400);
    if (!entry.title) return c.json({ error: '标题不能为空' }, 400);
    const id = Number(c.req.param('id'));
    const result = db
      .prepare('UPDATE entries SET category = ?, title = ?, tags = ?, content = ? WHERE id = ?')
      .run(entry.category, entry.title, JSON.stringify(entry.tags), entry.content, id);
    if (!result.changes) return c.json({ error: '条目不存在' }, 404);
    return c.json({ id, ...entry });
  });

  app.put('/api/category-order', async (c) => {
    const body = await readBody<{ order: string[] }>(c);
    const entries = readEntries();
    const present = new Set(entries.map((entry) => entry.category));
    const names = Array.isArray(body.order) ? body.order.map((value) => cleanText(value, 24)) : [];
    writeCategoryOrder([...new Set(names.filter((name) => present.has(name)))]);
    return c.json({ order: mergeCategoryOrder(entries) });
  });

  app.patch('/api/categories', async (c) => {
    const body = await readBody<{ from: string; to: string }>(c);
    const from = cleanText(body.from, 24);
    const to = cleanText(body.to, 24);
    if (!from) return c.json({ error: '原分类不能为空' }, 400);
    if (!to) return c.json({ error: '分类不能为空' }, 400);
    const order = readCategoryOrder();
    let updated = 0;
    db.exec('BEGIN');
    try {
      updated = Number(db.prepare('UPDATE entries SET category = ? WHERE category = ?').run(to, from).changes);
      if (order.includes(from)) {
        writeCategoryOrder(
          order
            .map((name) => (name === from ? to : name))
            .filter((name, index, all) => all.indexOf(name) === index),
        );
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return c.json({ updated });
  });

  app.delete('/api/entries/:id', (c) => {
    db.prepare('DELETE FROM entries WHERE id = ?').run(Number(c.req.param('id')));
    return c.body(null, 204);
  });

  // 单文件产物用内嵌资源；源码运行时若当前目录有 dist/ 就顺带托管，方便 `bun start`
  const distDir = join(process.cwd(), 'dist');
  const hasDist = existsSync(join(distDir, 'index.html'));
  if (isSea()) {
    app.use('*', seaStatic);
  } else if (hasDist) {
    app.use('*', serveStatic({ root: distDir }));
    app.get('*', serveStatic({ path: join(distDir, 'index.html') }));
  }

  serve({ fetch: app.fetch, port, hostname: host }, (info) => {
    const staticMode = isSea() ? 'embedded' : hasDist ? distDir : 'disabled';
    console.log(`API listening on http://${host}:${info.port} (static: ${staticMode}, data: ${dataDir})`);
  });
};
