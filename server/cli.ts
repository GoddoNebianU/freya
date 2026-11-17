import confirm from '@inquirer/confirm';
import { Command, InvalidArgumentError, Option } from 'commander';
import envPaths from 'env-paths';
import { existsSync, readdirSync, rmSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// XDG 基础目录：~/.local/share/freya、~/.local/state/freya（可用 XDG_* 覆盖）
const paths = envPaths('freya', { suffix: '' });
const DB_FILES = ['data.db', 'data.db-wal', 'data.db-shm'];

const parsePort = (value: string): number => {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new InvalidArgumentError('端口必须是 1-65535 的整数');
  }
  return port;
};

type Options = {
  host: string;
  port: number;
  dataDir: string;
  yes?: boolean;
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
    const ok = await confirm({ message: '确认删除？', default: false });
    if (!ok) {
      console.log('已取消。');
      return 1;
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

export const main = async (argv: string[]): Promise<void> => {
  const program = new Command();

  program
    .name('freya')
    .description('单用户 3D 标签云笔记：分类 Tab + 3D 标签云')
    .argument('[command]', 'serve（默认）或 uninstall', 'serve')
    .addOption(new Option('--host <地址>', '监听地址').default('127.0.0.1'))
    .addOption(new Option('--port <端口>', '监听端口').argParser(parsePort).default(29000))
    .addOption(new Option('--data-dir <目录>', '数据目录（data.db 所在位置）').default(paths.data))
    .option('-y, --yes', '卸载时跳过交互确认')
    .showHelpAfterError()
    .action(async (command: string, options: Options) => {
      const dataDir = resolve(options.dataDir);
      switch (command) {
        case 'serve':
          // 延迟加载：--help / uninstall 时不需要 node:sqlite，也不会触发它的实验性警告
          await import('./app.ts').then(({ start }) => start({ host: options.host, port: options.port, dataDir }));
          return;
        case 'uninstall':
          process.exitCode = await uninstall(dataDir, Boolean(options.yes));
          return;
        default:
          program.error(`未知子命令：${command}`);
      }
    });

  await program.parseAsync(argv);
};
