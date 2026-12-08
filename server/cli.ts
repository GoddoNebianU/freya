import { Database } from 'bun:sqlite';
import { existsSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import type { TodoRow } from './schema.ts';

// XDG 基础目录：~/.local/share/freya、~/.local/state/freya（可用 XDG_* 覆盖）
const xdgHome = (key: 'XDG_DATA_HOME' | 'XDG_STATE_HOME', fallback: string): string => {
  const value = Bun.env[key];
  return value && isAbsolute(value) ? value : join(homedir(), fallback);
};
const paths = {
  data: join(xdgHome('XDG_DATA_HOME', '.local/share'), 'freya'),
  log: join(xdgHome('XDG_STATE_HOME', '.local/state'), 'freya'),
};
const DB_FILES = ['data.db', 'data.db-wal', 'data.db-shm'];

const USAGE = `\
用法：freya [serve] [选项]
      freya uninstall [-y]
      freya import-todos --from <db> [选项]

单用户 3D 标签云笔记：分类 Tab + 3D 标签云 + 待办

子命令：
  serve（默认）        启动 HTTP 服务
  uninstall            删除数据与日志，保留程序本身
  import-todos         从旧的 todos.db 导入待办（目标为空才导入）

选项：
  --host <地址>         监听地址（默认：127.0.0.1）
  --port <端口>         监听端口（默认：29000）
  --data-dir <目录>     数据目录（data.db 所在位置，默认：${paths.data}）
  --from <db>           import-todos 的源数据库（旧版 todos.db）
  --replace             import-todos 时清空目标里的待办再导入
  -y, --yes             卸载时跳过交互确认
  -h, --help            显示帮助
`;

type Options = {
  host: string;
  port: number;
  dataDir: string;
  yes: boolean;
  from: string | undefined;
  replace: boolean;
};

const parsePort = (value: string): number => {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('端口必须是 1-65535 的整数');
  }
  return port;
};

/** 删除数据与日志；返回进程退出码。不触碰 systemd、Caddy 等部署层文件。 */
const uninstall = async (dataDir: string, yes: boolean): Promise<number> => {
  const stateDir = paths.log;
  const targets = DB_FILES.map((name) => join(dataDir, name)).filter((file) => existsSync(file));
  if (existsSync(stateDir)) targets.push(stateDir);

  if (targets.length === 0) {
    console.log('没有找到需要删除的数据或日志。');
    return 0;
  }

  console.log('将删除以下内容：');
  for (const target of targets) console.log(`  ${target}`);

  if (!yes) {
    if (!process.stdin.isTTY) {
      console.error('当前不是交互终端，请加 --yes 确认卸载。');
      return 1;
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    try {
      const answer = await prompt.question('确认删除？[y/N] ');
      if (!/^y(es)?$/i.test(answer.trim())) {
        console.log('已取消。');
        return 1;
      }
    } finally {
      prompt.close();
    }
  }

  for (const file of targets) {
    const isStateDir = file === stateDir;
    rmSync(file, { recursive: isStateDir, force: true });
    console.log(`已删除 ${file}`);
  }

  // 默认命名的数据目录清空后顺手删掉，避免留下空壳
  if (dataDir === paths.data && existsSync(dataDir) && readdirSync(dataDir).length === 0) {
    rmdirSync(dataDir);
    console.log(`已删除 ${dataDir}`);
  }

  console.log('卸载完成（程序本身未删除；systemd unit、Caddy 等部署层文件请自行处理）。');
  return 0;
};

/** 把旧版 todos.db 导入 Freya 的 data.db；目标已有待办时默认不重复导入。 */
const importTodos = async (dataDir: string, source: string | undefined, replace: boolean): Promise<number> => {
  if (!source) {
    console.error('错误：缺少 --from <db>（旧版 todos.db 路径）');
    return 2;
  }
  const sourcePath = resolve(source);
  if (!existsSync(sourcePath)) {
    console.error(`错误：找不到源数据库 ${sourcePath}`);
    return 1;
  }

  const { openDatabase } = await import('./schema.ts');
  const db = openDatabase(dataDir);
  const existing = (db.prepare('SELECT COUNT(*) AS n FROM todos').get() as { n: number }).n;
  if (existing > 0 && !replace) {
    console.log(`目标已有 ${existing} 条待办，未导入（要覆盖请加 --replace）。`);
    return 0;
  }

  const src = new Database(sourcePath, { readonly: true });
  let rows: TodoRow[];
  try {
    // 旧版 todos.db 没有 completed_at，导入时补成 NULL
    const columns = src.prepare('PRAGMA table_info(todos)').all() as { name: string }[];
    const completed = columns.some((column) => column.name === 'completed_at') ? 'completed_at' : 'NULL AS completed_at';
    rows = src
      .prepare(`SELECT id, title, course, due, done, note, created_at, ${completed} FROM todos ORDER BY id`)
      .all() as TodoRow[];
  } catch (error) {
    console.error(`错误：源数据库里没有 todos 表（${error instanceof Error ? error.message : String(error)}）`);
    return 1;
  } finally {
    src.close();
  }

  db.exec('BEGIN');
  try {
    if (replace) db.exec('DELETE FROM todos');
    const insert = db.prepare(
      `INSERT INTO todos (id, title, course, due, done, note, created_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const row of rows) {
      insert.run(row.id, row.title, row.course, row.due, row.done, row.note, row.created_at, row.completed_at);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  console.log(`已从 ${sourcePath} 导入 ${rows.length} 条待办到 ${dataDir}/data.db。`);
  return 0;
};

const parseCli = (argv: string[]): { command: string; help: boolean; options: Options } => {
  const { values, positionals } = parseArgs({
    args: argv.slice(2),
    allowPositionals: true,
    strict: true,
    options: {
      host: { type: 'string', default: '127.0.0.1' },
      port: { type: 'string', default: '29000' },
      'data-dir': { type: 'string', default: paths.data },
      from: { type: 'string' },
      replace: { type: 'boolean', default: false },
      yes: { type: 'boolean', short: 'y', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  return {
    command: positionals[0] ?? 'serve',
    help: values.help,
    options: {
      host: values.host,
      port: parsePort(values.port),
      dataDir: resolve(values['data-dir']),
      yes: values.yes,
      from: values.from,
      replace: values.replace,
    },
  };
};

export const main = async (argv: string[]): Promise<void> => {
  let command: string;
  let help: boolean;
  let options: Options;
  try {
    ({ command, help, options } = parseCli(argv));
  } catch (error) {
    console.error(`错误：${error instanceof Error ? error.message : String(error)}\n`);
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }

  if (help) {
    console.log(USAGE);
    return;
  }

  switch (command) {
    case 'serve':
      // 延迟加载：--help / uninstall 时不需要打开数据库
      await import('./app.ts').then(({ start }) =>
        start({ host: options.host, port: options.port, dataDir: options.dataDir }),
      );
      return;
    case 'uninstall':
      process.exitCode = await uninstall(options.dataDir, options.yes);
      return;
    case 'import-todos':
      process.exitCode = await importTodos(options.dataDir, options.from, options.replace);
      return;
    default:
      console.error(`错误：未知子命令：${command}\n`);
      console.error(USAGE);
      process.exitCode = 2;
  }
};
