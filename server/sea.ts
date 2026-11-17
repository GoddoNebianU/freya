/**
 * node:sea 只在 Node.js 的 SEA 运行时里存在，Bun 没有这个内置模块。
 * 这里用可选的同步 require 加载：
 * - build-sea 打成 CJS 时 require 始终可用，SEA 里能拿到真实模块；
 * - Node 原生 ESM / Bun 下拿不到（或不支持），降级为“非内嵌资源”模式。
 */
type SeaModule = typeof import('node:sea');

const load = (): SeaModule | undefined => {
  try {
    return typeof require === 'function' ? (require('node:sea') as SeaModule) : undefined;
  } catch {
    return undefined;
  }
};

const sea = load();

export const isSea = (): boolean => sea?.isSea() ?? false;

export const getAssetKeys = (): string[] => sea?.getAssetKeys() ?? [];

export const getAsset = (key: string): ArrayBuffer => {
  if (!sea) throw new Error('当前运行时不支持内嵌静态资源（node:sea 不可用）');
  return sea.getAsset(key);
};
