import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openDatabase, type TodoRow } from './schema.ts';
import { seed } from './seed.ts';

export type ServeOptions = {
  host: string;
  port: number;
  dataDir: string;
};

/** 启动 HTTP 服务：参数全部由命令行提供，应用本身不鉴权、不读配置文件。 */
export const start = ({ host, port, dataDir }: ServeOptions): void => {
  const db = openDatabase(dataDir);

  type EntryRow = { id: number; category: string; title: string; tags: string; content: string };

  const readEntries = () =>
    (db.prepare('SELECT id, category, title, tags, content FROM entries ORDER BY id').all() as EntryRow[]).map(
      (row) => ({ ...row, tags: JSON.parse(row.tags) as string[] }),
    );

  const readCategoryOrder = (): string[] => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('category_order') as
      | { value: string }
      | null;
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

  const readBody = async <T>(request: Request): Promise<Partial<T>> => {
    try {
      return (await request.json()) as Partial<T>;
    } catch {
      return {};
    }
  };

  const readEntry = async (request: Request) => {
    const body = await readBody<{ category: string; title: string; tags: string[]; content: string }>(request);
    return {
      category: cleanText(body.category, 24),
      title: cleanText(body.title, 120),
      tags: cleanTags(body.tags),
      content: cleanText(body.content, 5000),
    };
  };

  // ---------- 待办 ----------
  // 截止时间统一存成 'YYYY-MM-DD' 或 'YYYY-MM-DD HH:MM'，空字符串视为无截止
  const cleanDue = (value: unknown): string | null => {
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!text) return null;
    return /^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2})?$/.test(text) ? text : null;
  };

  const cleanOptionalText = (value: unknown, max: number): string | null => {
    if (typeof value !== 'string') return null;
    const text = value.trim().slice(0, max);
    return text ? text : null;
  };

  const readTodos = (): TodoRow[] =>
    db
      .prepare(
        `SELECT id, title, course, due, done, note, created_at, completed_at
           FROM todos
          ORDER BY done,
                   CASE WHEN done = 0 AND due IS NULL THEN 1 ELSE 0 END,
                   CASE WHEN done = 0 THEN due END,
                   CASE WHEN done = 1 THEN completed_at END DESC,
                   id`,
      )
      .all() as TodoRow[];

  const readTodo = (id: number): TodoRow | undefined =>
    (db
      .prepare('SELECT id, title, course, due, done, note, created_at, completed_at FROM todos WHERE id = ?')
      .get(id) as TodoRow | null) ?? undefined;

  // ---------- 静态资源 ----------
  // 单文件产物用构建时 --asset=dist 内嵌的资源；源码运行读 ./dist
  const distDir = join(process.cwd(), 'dist');
  const embedded = new Map(
    (Bun.embeddedFiles as (Blob & { name: string })[]).map((file) => [file.name, file]),
  );
  const hasDist = embedded.size > 0 || existsSync(join(distDir, 'index.html'));

  const lookup = async (path: string): Promise<Blob | undefined> => {
    const built = embedded.get(`dist/${path}`);
    if (built) return built;
    const file = Bun.file(join(distDir, path));
    return (await file.exists()) ? file : undefined;
  };

  const sendAsset = async (path: string, head: boolean): Promise<Response | undefined> => {
    const blob = await lookup(path);
    if (!blob) return undefined;
    const headers = {
      'Content-Type': blob.type || 'application/octet-stream',
      'Content-Length': String(blob.size),
      // assets/ 下是带内容 hash 的文件名，可以长期缓存；入口 HTML 必须每次回源校验
      'Cache-Control': path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    return new Response(head ? null : blob, { headers });
  };

  const serveStatic = async (request: Request): Promise<Response> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    let path: string;
    try {
      path = decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '');
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
    if (path.split('/').includes('..')) return new Response('Not Found', { status: 404 });

    const target = path === '' ? 'index.html' : path;
    const direct = await sendAsset(target, request.method === 'HEAD');
    if (direct) return direct;

    // /api/* 由前面的路由处理，走到这里说明没匹配上，保持 404 语义
    if (target.startsWith('api/')) return new Response('Not Found', { status: 404 });

    // 前端路由回退到 index.html
    return (await sendAsset('index.html', request.method === 'HEAD')) ?? new Response('Not Found', { status: 404 });
  };

  Bun.serve({
    hostname: host,
    port,
    routes: {
      '/api/data': {
        GET: () => {
          const entries = readEntries();
          return Response.json({ entries, categoryOrder: mergeCategoryOrder(entries) });
        },
      },
      '/api/entries': {
        POST: async (request) => {
          const entry = await readEntry(request);
          if (!entry.category) return Response.json({ error: '分类不能为空' }, { status: 400 });
          if (!entry.title) return Response.json({ error: '标题不能为空' }, { status: 400 });
          const id = Number(
            db
              .prepare('INSERT INTO entries (category, title, tags, content) VALUES (?, ?, ?, ?)')
              .run(entry.category, entry.title, JSON.stringify(entry.tags), entry.content).lastInsertRowid,
          );
          return Response.json({ id, ...entry }, { status: 201 });
        },
      },
      '/api/entries/:id': {
        PATCH: async (request) => {
          const entry = await readEntry(request);
          if (!entry.category) return Response.json({ error: '分类不能为空' }, { status: 400 });
          if (!entry.title) return Response.json({ error: '标题不能为空' }, { status: 400 });
          const id = Number(request.params.id);
          const result = db
            .prepare('UPDATE entries SET category = ?, title = ?, tags = ?, content = ? WHERE id = ?')
            .run(entry.category, entry.title, JSON.stringify(entry.tags), entry.content, id);
          if (!result.changes) return Response.json({ error: '条目不存在' }, { status: 404 });
          return Response.json({ id, ...entry });
        },
        DELETE: (request) => {
          db.prepare('DELETE FROM entries WHERE id = ?').run(Number(request.params.id));
          return new Response(null, { status: 204 });
        },
      },
      '/api/todos': {
        GET: () => Response.json({ todos: readTodos() }),
        POST: async (request) => {
          const body = await readBody<{
            title: string;
            course: string | null;
            due: string | null;
            note: string | null;
          }>(request);
          const title = cleanText(body.title, 200);
          if (!title) return Response.json({ error: '标题不能为空' }, { status: 400 });
          const due = cleanDue(body.due);
          if (body.due && !due) {
            return Response.json({ error: '截止时间格式应为 YYYY-MM-DD 或 YYYY-MM-DD HH:MM' }, { status: 400 });
          }
          const id = Number(
            db
              .prepare('INSERT INTO todos (title, course, due, note) VALUES (?, ?, ?, ?)')
              .run(title, cleanOptionalText(body.course, 100), due, cleanOptionalText(body.note, 1000))
              .lastInsertRowid,
          );
          return Response.json(readTodo(id), { status: 201 });
        },
      },
      '/api/todos/:id': {
        PATCH: async (request) => {
          const id = Number(request.params.id);
          if (!readTodo(id)) return Response.json({ error: '待办不存在' }, { status: 404 });

          const body = await readBody<Record<string, unknown>>(request);
          const sets: string[] = [];
          const values: (string | number | null)[] = [];

          if ('title' in body) {
            const title = cleanText(body.title, 200);
            if (!title) return Response.json({ error: '标题不能为空' }, { status: 400 });
            sets.push('title = ?');
            values.push(title);
          }
          if ('course' in body) {
            sets.push('course = ?');
            values.push(cleanOptionalText(body.course, 100));
          }
          if ('due' in body) {
            const due = cleanDue(body.due);
            if (body.due && !due) {
              return Response.json({ error: '截止时间格式应为 YYYY-MM-DD 或 YYYY-MM-DD HH:MM' }, { status: 400 });
            }
            sets.push('due = ?');
            values.push(due);
          }
          if ('done' in body) {
            const done = body.done === true || body.done === 1 ? 1 : 0;
            sets.push('done = ?');
            values.push(done);
            // 完成时记下时间；取消完成时清掉，重新完成会记录新时间
            sets.push(done ? "completed_at = datetime('now','localtime')" : 'completed_at = NULL');
          }
          if ('note' in body) {
            sets.push('note = ?');
            values.push(cleanOptionalText(body.note, 1000));
          }
          if (sets.length === 0) return Response.json({ error: '没有要修改的字段' }, { status: 400 });

          db.prepare(`UPDATE todos SET ${sets.join(', ')} WHERE id = ?`).run(...values, id);
          return Response.json(readTodo(id));
        },
        DELETE: (request) => {
          db.prepare('DELETE FROM todos WHERE id = ?').run(Number(request.params.id));
          return new Response(null, { status: 204 });
        },
      },
      '/api/category-order': {
        PUT: async (request) => {
          const body = await readBody<{ order: string[] }>(request);
          const entries = readEntries();
          const present = new Set(entries.map((entry) => entry.category));
          const names = Array.isArray(body.order) ? body.order.map((value) => cleanText(value, 24)) : [];
          writeCategoryOrder([...new Set(names.filter((name) => present.has(name)))]);
          return Response.json({ order: mergeCategoryOrder(entries) });
        },
      },
      '/api/categories': {
        PATCH: async (request) => {
          const body = await readBody<{ from: string; to: string }>(request);
          const from = cleanText(body.from, 24);
          const to = cleanText(body.to, 24);
          if (!from) return Response.json({ error: '原分类不能为空' }, { status: 400 });
          if (!to) return Response.json({ error: '分类不能为空' }, { status: 400 });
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
          return Response.json({ updated });
        },
      },
      '/*': serveStatic,
    },
    development: false,
  });

  const staticMode = embedded.size > 0 ? 'embedded' : hasDist ? distDir : 'disabled';
  console.log(`API listening on http://${host}:${port} (static: ${staticMode}, data: ${dataDir})`);
};
