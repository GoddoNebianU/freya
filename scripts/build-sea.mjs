#!/usr/bin/env node
/**
 * 构建单文件可执行程序（Node SEA）：
 *   vite build → esbuild 打包服务端 → 生成 SEA blob（内嵌 dist/） → postject 注入 node 二进制
 *
 * 用法：
 *   node scripts/build-sea.mjs                  # 目标 = 当前机器
 *   node scripts/build-sea.mjs --arch=arm64     # 交叉构建 linux arm64（从 nodejs.org 取同版本 node）
 *   node scripts/build-sea.mjs --skip-web       # 复用已有 dist/
 */
import { execFileSync } from 'node:child_process';
import { build as esbuild } from 'esbuild';
import { createWriteStream } from 'node:fs';
import { chmod, copyFile, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
const distDir = path.join(root, 'dist');
const cacheDir = path.join(root, '.cache');
const blobPath = path.join(buildDir, 'sea-prep.blob');
const mainPath = path.join(buildDir, 'sea-main.cjs');
const seaConfigPath = path.join(buildDir, 'sea-config.json');

// Node.js 在二进制里查找的 fuse，注入失败时进程会退化成普通 node
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
const nodeVersion = process.versions.node;

const flags = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
    return [key, value];
  }),
);
const platform = flags.platform ?? process.platform;
const arch = flags.arch ?? process.arch;
const skipWeb = flags['skip-web'] === 'true';
const binaryPath = path.join(buildDir, `freya-${platform}-${arch}`);

const run = (command, args) =>
  execFileSync(command, args, { cwd: root, stdio: 'inherit' });

const exists = (file) =>
  stat(file).then(
    () => true,
    () => false,
  );

const walk = async (dir, prefix = '') => {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolute = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(absolute, key)));
    else files.push({ key, absolute });
  }
  return files;
};

const download = async (url, destination) => {
  console.log(`[sea] 下载 ${url}`);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`下载失败：HTTP ${response.status} ${url}`);
  const partial = `${destination}.part`;
  await pipeline(Readable.fromWeb(response.body), createWriteStream(partial));
  await rename(partial, destination);
};

const resolveBaseNode = async () => {
  if (platform === process.platform && arch === process.arch) return process.execPath;
  if (platform !== 'linux') throw new Error('交叉构建目前只支持 Linux 目标（claw 是 Linux）');

  const directory = `node-v${nodeVersion}-linux-${arch}`;
  const nodePath = path.join(cacheDir, directory, 'bin', 'node');
  if (await exists(nodePath)) return nodePath;

  await mkdir(cacheDir, { recursive: true });
  const tarball = path.join(cacheDir, `${directory}.tar.xz`);
  if (!(await exists(tarball))) {
    await download(`https://nodejs.org/dist/v${nodeVersion}/${directory}.tar.xz`, tarball);
  }
  run('tar', ['-xJf', tarball, '-C', cacheDir]);
  await chmod(nodePath, 0o755);

  const { size } = await stat(nodePath);
  if (size < 30 * 1024 * 1024) throw new Error(`目标 node 二进制体积异常：${size} 字节`);
  return nodePath;
};

const bundleServer = () =>
  esbuild({
    entryPoints: [path.join(root, 'server', 'index.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    legalComments: 'none',
    logLevel: 'warning',
    outfile: mainPath,
  });

const buildBlob = async (assets) => {
  const config = {
    main: mainPath,
    output: blobPath,
    disableExperimentalSEAWarning: true,
    assets: Object.fromEntries(assets.map(({ key, absolute }) => [key, absolute])),
  };
  await writeFile(seaConfigPath, `${JSON.stringify(config, null, 2)}\n`);
  run(process.execPath, ['--experimental-sea-config', seaConfigPath]);
};

const inject = async (baseNode) => {
  await copyFile(baseNode, binaryPath);
  await chmod(binaryPath, 0o755);
  const postject = path.join(root, 'node_modules', '.bin', 'postject');
  run(postject, [binaryPath, 'NODE_SEA_BLOB', blobPath, '--sentinel-fuse', FUSE]);
  await chmod(binaryPath, 0o755);
};

const main = async () => {
  await rm(buildDir, { recursive: true, force: true });
  await mkdir(buildDir, { recursive: true });

  if (skipWeb) {
    console.log('[sea] 跳过前端构建，复用现有 dist/');
  } else {
    console.log('[sea] 构建前端 ...');
    run(path.join(root, 'node_modules', '.bin', 'vite'), ['build']);
  }

  console.log('[sea] 打包服务端 ...');
  await bundleServer();

  const assets = (await walk(distDir)).map(({ key, absolute }) => ({
    key: key.split(path.sep).join('/'),
    absolute,
  }));
  if (!assets.some(({ key }) => key === 'index.html')) {
    throw new Error('dist/index.html 不存在，先执行前端构建');
  }

  console.log(`[sea] 生成 blob（${assets.length} 个静态资源）...`);
  await buildBlob(assets);

  console.log(`[sea] 获取目标 node 二进制（${platform}/${arch}, v${nodeVersion}）...`);
  const baseNode = await resolveBaseNode();

  console.log('[sea] 注入 blob ...');
  await inject(baseNode);

  const { size } = await stat(binaryPath);
  console.log(`\n[sea] 完成：${path.relative(root, binaryPath)} (${(size / 1024 / 1024).toFixed(1)} MB)`);
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
