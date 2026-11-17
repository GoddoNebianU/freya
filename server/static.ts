import type { Context, MiddlewareHandler } from 'hono';
import { getAsset, getAssetKeys } from './sea.ts';

// 构建脚本会把 dist/ 下的文件按 URL 路径写进可执行文件（如 index.html、assets/index-xxx.js）
const CONTENT_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  map: 'application/json; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  webmanifest: 'application/manifest+json',
};

const contentType = (path: string): string => {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return CONTENT_TYPES[ext] ?? 'application/octet-stream';
};

// assets/ 下是带内容 hash 的文件名，可以长期缓存；入口 HTML 必须每次回源校验
const cacheControl = (path: string): string =>
  path.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';

let keys: Set<string> | undefined;
const assetKeys = (): Set<string> => (keys ??= new Set(getAssetKeys()));

// getAsset 每次都会复制一份数据，常驻进程里缓存起来避免重复拷贝
const contents = new Map<string, ArrayBuffer>();
const read = (path: string): ArrayBuffer => {
  const cached = contents.get(path);
  if (cached) return cached;
  const data = getAsset(path);
  contents.set(path, data);
  return data;
};

const send = (c: Context, path: string): Response =>
  c.body(read(path), 200, {
    'Content-Type': contentType(path),
    'Cache-Control': cacheControl(path),
  });

/**
 * 从可执行文件内嵌资源里提供前端静态文件，并为前端路由回退到 index.html。
 * 只在 SEA 模式下注册；本地 `bun start` 仍然读 ./dist。
 */
export const seaStatic: MiddlewareHandler = async (c, next) => {
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return next();

  const path = c.req.path.replace(/^\/+/, '');
  const target = path === '' ? 'index.html' : path;
  if (assetKeys().has(target)) return send(c, target);

  // /api/* 由前面的路由处理，走到这里说明没匹配上，保持 404 语义
  if (!target.startsWith('api/')) return send(c, 'index.html');

  return next();
};
