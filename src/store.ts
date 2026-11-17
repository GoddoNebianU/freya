import { create } from 'zustand';
import { api, type Entry } from './api';

export type Draft = {
  id?: number;
  category: string;
  title: string;
  tags: string;
  content: string;
};

export type ToastKind = 'success' | 'error';

export type Toast = { id: number; kind: ToastKind; message: string };

type Store = {
  entries: Entry[];
  categories: string[];
  activeCategory: string | null;
  draft: Draft | null;
  toasts: Toast[];
  load: () => Promise<void>;
  select: (category: string) => void;
  openNew: () => void;
  openEdit: (entry: Entry) => void;
  closeDraft: () => void;
  save: (draft: Draft) => Promise<boolean>;
  renameCategory: (from: string, to: string) => Promise<boolean>;
  remove: (id: number) => Promise<boolean>;
  notify: (message: string, kind?: ToastKind) => void;
  dismissToast: (id: number) => void;
};

const TOAST_TTL = 2600;
let nextToastId = 1;
let loadSeq = 0;

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : '网络请求失败';

// 统一失败处理：成功返回 true；失败弹 toast 并返回 false
const attempt = async (label: string, action: () => Promise<void>): Promise<boolean> => {
  try {
    await action();
    return true;
  } catch (error) {
    useStore.getState().notify(`${label}：${errorMessage(error)}`, 'error');
    return false;
  }
};

export const useStore = create<Store>((set, get) => ({
  entries: [],
  categories: [],
  activeCategory: null,
  draft: null,
  toasts: [],

  load: async () => {
    const seq = ++loadSeq;
    try {
      const { entries, categoryOrder } = await api.data();
      if (seq !== loadSeq) return;
      set((state) => ({
        entries,
        categories: categoryOrder,
        activeCategory:
          state.activeCategory && categoryOrder.includes(state.activeCategory)
            ? state.activeCategory
            : (categoryOrder[0] ?? null),
      }));
    } catch (error) {
      if (seq === loadSeq) get().notify(`加载失败：${errorMessage(error)}`, 'error');
    }
  },

  select: (activeCategory) => set({ activeCategory }),

  openNew: () => set({ draft: { category: get().activeCategory ?? '', title: '', tags: '', content: '' } }),

  openEdit: (entry) =>
    set({
      draft: {
        id: entry.id,
        category: entry.category,
        title: entry.title,
        tags: entry.tags.join(', '),
        content: entry.content,
      },
    }),

  closeDraft: () => set({ draft: null }),

  save: async (draft) => {
    const category = draft.category.trim();
    const title = draft.title.trim();
    const tags = draft.tags.split(/[,，\s]+/).map((tag) => tag.trim()).filter(Boolean);
    const content = draft.content.trim();
    if (!category || !title) {
      get().notify('请填写分类和标题', 'error');
      return false;
    }
    const editing = draft.id !== undefined;
    return attempt('保存失败', async () => {
      if (draft.id !== undefined) await api.updateEntry(draft.id, { category, title, tags, content });
      else await api.addEntry({ category, title, tags, content });
      set({ draft: null, activeCategory: category });
      get().notify(editing ? '条目已更新' : '条目已创建', 'success');
      void get().load();
    });
  },

  renameCategory: async (from, to) => {
    const next = to.trim();
    if (!next) {
      get().notify('分类不能为空', 'error');
      return false;
    }
    if (next === from) return true;
    return attempt('重命名失败', async () => {
      await api.renameCategory(from, next);
      set({ activeCategory: next });
      get().notify('分类已重命名', 'success');
      void get().load();
    });
  },

  remove: async (id) => {
    return attempt('删除失败', async () => {
      await api.removeEntry(id);
      set({ draft: null });
      get().notify('条目已删除', 'success');
      void get().load();
    });
  },

  notify: (message, kind = 'success') => {
    const id = nextToastId++;
    set((state) => ({ toasts: [...state.toasts, { id, kind, message }].slice(-4) }));
    window.setTimeout(() => get().dismissToast(id), TOAST_TTL);
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));
