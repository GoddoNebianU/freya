import { useEffect, useState } from 'react';

const QUERY = '(prefers-color-scheme: dark)';

/** 跟随系统配色；系统切换时实时更新（不提供手动开关）。 */
export const usePrefersDark = (): boolean => {
  const [dark, setDark] = useState(() => window.matchMedia(QUERY).matches);

  useEffect(() => {
    const media = window.matchMedia(QUERY);
    const update = (event: MediaQueryListEvent) => setDark(event.matches);
    setDark(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  return dark;
};

/** 3D 画布背景色：与页面底色保持一致。 */
export const graphBackground = (dark: boolean): string => (dark ? '#05060a' : '#f2f4f9');

/** 3D 卡片文字色：与页面正文色保持一致。 */
export const graphText = (dark: boolean): string => (dark ? '#e7ecf5' : '#141a28');
