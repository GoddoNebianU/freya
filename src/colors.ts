import type { Entry } from './api';

export type ColorScheme = {
  tagColor: (tag: string) => string;
  entryColor: (tags: string[]) => string;
  entryBackground: (tags: string[]) => string;
};

type Weights = Map<string, Map<string, number>>;

const sumWeights = (map: Map<string, number> | undefined) => {
  let total = 0;
  if (map) for (const weight of map.values()) total += weight;
  return total;
};

export function buildColorScheme(entries: Entry[], mode: 'dark' | 'light' = 'dark'): ColorScheme {
  const dark = mode === 'dark';
  const tags = [...new Set(entries.flatMap((entry) => entry.tags))];
  const weights: Weights = new Map(tags.map((tag) => [tag, new Map<string, number>()]));

  const bump = (a: string, b: string) => {
    const counter = weights.get(a)!;
    counter.set(b, (counter.get(b) ?? 0) + 1);
  };

  for (const entry of entries) {
    for (let i = 0; i < entry.tags.length; i++) {
      for (let j = i + 1; j < entry.tags.length; j++) {
        const a = entry.tags[i]!;
        const b = entry.tags[j]!;
        bump(a, b);
        bump(b, a);
      }
    }
  }

  // Greedy walk over the tag co-occurrence graph: co-occurring tags end up
  // adjacent in the order, and adjacent order means adjacent hue.
  const remaining = new Set(tags);
  const order: string[] = [];
  let start = tags[0];
  for (const tag of tags) {
    if (sumWeights(weights.get(tag)) > sumWeights(weights.get(start))) start = tag;
  }
  if (start) {
    order.push(start);
    remaining.delete(start);
  }
  while (remaining.size > 0) {
    let best: string | undefined;
    let bestScore = -Infinity;
    for (const tag of remaining) {
      let score = 0;
      for (const placed of order) score += weights.get(placed)!.get(tag) ?? 0;
      score += Math.random() * 0.001;
      if (score > bestScore) {
        bestScore = score;
        best = tag;
      }
    }
    if (!best) break;
    order.push(best);
    remaining.delete(best);
  }

  const offset = Math.random() * 360;
  const step = 360 / Math.max(order.length, 1);
  const hues = new Map(order.map((tag, index) => [tag, (offset + index * step) % 360]));

  const entryHue = (entryTags: string[]) => {
    let x = 0;
    let y = 0;
    for (const tag of entryTags) {
      const hue = hues.get(tag);
      if (hue === undefined) continue;
      const angle = (hue * Math.PI) / 180;
      x += Math.cos(angle);
      y += Math.sin(angle);
    }
    if (Math.abs(x) < 1e-6 && Math.abs(y) < 1e-6) return hues.get(entryTags[0] ?? '') ?? offset;
    return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  };

  const lightness = (tag: string) =>
    dark ? `hsl(${hues.get(tag)!.toFixed(1)} 70% 65%)` : `hsl(${hues.get(tag)!.toFixed(1)} 62% 42%)`;

  return {
    tagColor: (tag) => (hues.has(tag) ? lightness(tag) : `hsl(${offset.toFixed(1)} 0% ${dark ? 65 : 45}%)`),
    entryColor: (entryTags) =>
      dark
        ? `hsl(${entryHue(entryTags).toFixed(1)} 72% 66%)`
        : `hsl(${entryHue(entryTags).toFixed(1)} 62% 42%)`,
    entryBackground: (entryTags) =>
      dark
        ? `hsla(${entryHue(entryTags).toFixed(1)} 45% 14% / 0.94)`
        : `hsla(${entryHue(entryTags).toFixed(1)} 72% 95% / 0.96)`,
  };
}
