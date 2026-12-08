#!/usr/bin/env bun
/**
 * 构建单文件可执行程序（Bun compile）：
 *   vite build → bun build --compile（内嵌 dist/ 静态资源）→ build/freya-<platform>-<arch>
 *
 * 用法：
 *   bun scripts/build-sea.ts                  # 目标 = 当前机器
 *   bun scripts/build-sea.ts --arch=arm64     # 交叉构建 linux arm64（Bun 自动下载对应运行时）
 *   bun scripts/build-sea.ts --skip-web       # 复用已有 dist/
 */
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '..');
const buildDir = join(root, 'build');
const distDir = join(root, 'dist');
const entry = join(root, 'server', 'index.ts');

const flags = new Map<string, string>();
for (const arg of Bun.argv.slice(2)) {
  const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
  flags.set(key, value);
}
const platform = flags.get('platform') ?? process.platform;
const arch = flags.get('arch') ?? process.arch;
const skipWeb = flags.get('skip-web') === 'true';
const binaryPath = join(buildDir, `freya-${platform}-${arch}`);

// Bun 的 target 名：windows 对应 process.platform 的 win32
const bunPlatform = platform === 'win32' ? 'windows' : platform;
const hostTarget = platform === process.platform && arch === process.arch;
const target = hostTarget ? undefined : `bun-${bunPlatform}-${arch}`;

const run = async (command: string[]) => {
  const proc = Bun.spawn(command, { cwd: root, stdout: 'inherit', stderr: 'inherit' });
  const code = await proc.exited;
  if (code !== 0) throw new Error(`命令失败（退出码 ${code}）：${command.join(' ')}`);
};

const main = async () => {
  rmSync(buildDir, { recursive: true, force: true });
  mkdirSync(buildDir, { recursive: true });

  if (skipWeb) {
    console.log('[build] 跳过前端构建，复用现有 dist/');
  } else {
    console.log('[build] 构建前端 ...');
    await run([join(root, 'node_modules', '.bin', 'vite'), 'build']);
  }

  if (!existsSync(join(distDir, 'index.html'))) {
    throw new Error('dist/index.html 不存在，先执行前端构建');
  }

  console.log(`[build] 打包可执行程序（${platform}/${arch}${target ? `, ${target}` : ''}）...`);
  await run([
    'bun',
    'build',
    entry,
    '--compile',
    ...(target ? [`--target=${target}`] : []),
    '--asset=dist',
    '--outfile',
    binaryPath,
  ]);

  const { size } = statSync(binaryPath);
  console.log(`\n[build] 完成：${binaryPath.slice(root.length + 1)}（${(size / 1024 / 1024).toFixed(1)} MB）`);
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
