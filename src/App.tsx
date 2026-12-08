import { useEffect, useMemo, useState } from 'react';
import { buildColorScheme } from './colors';
import CategoryTabs from './CategoryTabs';
import Graph from './Graph';
import { useStore, type Draft, type View } from './store';
import { usePrefersDark } from './theme';
import TodoView, { TodoEditor } from './TodoView';

const labelClass = 'block text-xs text-fg/45';
const inputClass =
  'mt-1.5 w-full rounded-xl border border-line bg-fg/[0.05] px-3.5 py-2.5 text-base text-fg outline-none placeholder:text-fg/25 focus:border-fg/30';
const overlayClass =
  'fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-[8dvh] backdrop-blur-sm sm:items-center sm:pt-0';
const panelClass = 'w-full rounded-2xl border border-line bg-panel p-5 text-fg shadow-2xl';
const buttonClass = 'rounded-xl px-3.5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50';
const primaryButton = `${buttonClass} flex-1 bg-accent font-semibold text-accent-fg hover:bg-accent/90`;
const ghostButton = `${buttonClass} flex-1 bg-fg/[0.05] text-fg/60 hover:bg-fg/10`;
const dangerButton = `${buttonClass} bg-danger/10 text-danger hover:bg-danger/20`;

function Editor({ draft, categories, onClose }: { draft: Draft; categories: string[]; onClose: () => void }) {
  const save = useStore((s) => s.save);
  const remove = useStore((s) => s.remove);
  const { id } = draft;
  const [editing, setEditing] = useState(id === undefined);
  const [category, setCategory] = useState(draft.category);
  const [title, setTitle] = useState(draft.title);
  const [tags, setTags] = useState(draft.tags);
  const [content, setContent] = useState(draft.content);
  const [invalid, setInvalid] = useState('');
  const [busy, setBusy] = useState(false);

  // 成功时 store 会关闭弹窗；失败时解除 busy，让用户重试
  const run = (action: () => Promise<boolean>) => {
    setBusy(true);
    void action().then((ok) => {
      if (!ok) setBusy(false);
    });
  };

  const submit = () => {
    if (busy) return;
    if (!category.trim() || !title.trim()) {
      setInvalid('分类和标题不能为空');
      return;
    }
    setInvalid('');
    run(() => save({ id, category, title, tags, content }));
  };

  const cancelEdit = () => {
    if (id === undefined) {
      onClose();
      return;
    }
    setCategory(draft.category);
    setTitle(draft.title);
    setTags(draft.tags);
    setContent(draft.content);
    setInvalid('');
    setEditing(false);
  };

  return (
    <div className={overlayClass} onPointerDown={onClose}>
      {editing ? (
        <form
          className={`no-scrollbar max-h-[82dvh] max-w-md overflow-y-auto ${panelClass}`}
          onPointerDown={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="mb-4 text-[11px] uppercase tracking-[0.2em] text-fg/35">
            {id === undefined ? '新建条目' : '编辑条目'}
          </div>

          <label className={labelClass} htmlFor="note-category">
            分类
          </label>
          <input
            id="note-category"
            list="category-options"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputClass}
          />
          <datalist id="category-options">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>

          <label className={`${labelClass} mt-4`} htmlFor="note-title">
            标题
          </label>
          <input id="note-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />

          <label className={`${labelClass} mt-4`} htmlFor="note-tags">
            标签
          </label>
          <input id="note-tags" value={tags} onChange={(e) => setTags(e.target.value)} className={inputClass} />

          <label className={`${labelClass} mt-4`} htmlFor="note-content">
            内容
          </label>
          <textarea
            id="note-content"
            rows={5}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className={`${inputClass} resize-none leading-relaxed`}
          />

          {invalid && <p className="mt-3 text-xs text-danger">{invalid}</p>}

          <div className="mt-5 flex gap-2">
            {id !== undefined && (
              <button type="button" disabled={busy} onClick={() => run(() => remove(id))} className={dangerButton}>
                {busy ? '处理中…' : '删除'}
              </button>
            )}
            <button type="button" disabled={busy} onClick={cancelEdit} className={ghostButton}>
              取消
            </button>
            <button disabled={busy} className={primaryButton}>
              {busy ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      ) : (
        <article
          className={`no-scrollbar max-h-[82dvh] max-w-md overflow-y-auto ${panelClass}`}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <span className="truncate rounded-full bg-fg/[0.06] px-2.5 py-1 text-[11px] text-fg/50">
              {draft.category}
            </span>
            <button
              onClick={onClose}
              aria-label="关闭"
              className="shrink-0 rounded-lg px-2 py-1 text-sm text-fg/35 hover:bg-fg/5 hover:text-fg/70"
            >
              ✕
            </button>
          </div>
          <h2 className="text-lg font-semibold leading-snug text-fg">{draft.title}</h2>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {draft.tags
              .split(/[,，\s]+/)
              .filter(Boolean)
              .map((tag) => (
                <span key={tag} className="rounded-md bg-fg/[0.06] px-2 py-0.5 text-[11px] text-fg/45">
                  #{tag}
                </span>
              ))}
          </div>
          <p className="mt-5 whitespace-pre-wrap text-sm leading-relaxed text-fg/65">{draft.content}</p>
          <div className="mt-6 flex gap-2">
            <button onClick={onClose} className={ghostButton}>
              关闭
            </button>
            <button onClick={() => setEditing(true)} className={primaryButton}>
              编辑
            </button>
          </div>
        </article>
      )}
    </div>
  );
}

function RenameCategory({ from, onClose }: { from: string; onClose: () => void }) {
  const renameCategory = useStore((s) => s.renameCategory);
  const [name, setName] = useState(from);
  const [busy, setBusy] = useState(false);

  return (
    <div className={overlayClass} onPointerDown={onClose}>
      <form
        className={`max-w-sm ${panelClass}`}
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          void renameCategory(from, name).then((ok) => {
            if (ok) onClose();
            else setBusy(false);
          });
        }}
      >
        <div className="mb-4 text-[11px] uppercase tracking-[0.2em] text-fg/35">重命名分类</div>

        <label className={labelClass} htmlFor="rename-category">
          分类
        </label>
        <input id="rename-category" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        <p className="mt-3 text-xs text-fg/35">「{from}」下的所有条目都会改到新分类。</p>

        <div className="mt-5 flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={ghostButton}>
            取消
          </button>
          <button disabled={busy} className={primaryButton}>
            {busy ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismissToast = useStore((s) => s.dismissToast);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[max(104px,calc(env(safe-area-inset-top)+96px))] z-[60] flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          role={toast.kind === 'error' ? 'alert' : 'status'}
          onClick={() => dismissToast(toast.id)}
          className={`toast-enter pointer-events-auto max-w-[min(92vw,30rem)] rounded-xl border px-4 py-2 text-center text-sm shadow-xl backdrop-blur-md ${
            toast.kind === 'error'
              ? 'border-danger/30 bg-danger/10 text-danger'
              : 'border-success/30 bg-success/10 text-success'
          }`}
        >
          {toast.message}
        </button>
      ))}
    </div>
  );
}

function ViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const item = (target: View, label: string) => (
    <button
      type="button"
      aria-pressed={view === target}
      onClick={() => onChange(target)}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
        view === target ? 'bg-accent text-accent-fg' : 'text-fg/55 hover:text-fg/80'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-fg/[0.06] p-0.5">
      {item('notes', '笔记')}
      {item('todos', '待办')}
    </div>
  );
}

export default function App() {
  const view = useStore((s) => s.view);
  const setView = useStore((s) => s.setView);
  const entries = useStore((s) => s.entries);
  const categories = useStore((s) => s.categories);
  const activeCategory = useStore((s) => s.activeCategory);
  const draft = useStore((s) => s.draft);
  const todoDraft = useStore((s) => s.todoDraft);
  const load = useStore((s) => s.load);
  const loadTodos = useStore((s) => s.loadTodos);
  const select = useStore((s) => s.select);
  const openNew = useStore((s) => s.openNew);
  const openEdit = useStore((s) => s.openEdit);
  const closeDraft = useStore((s) => s.closeDraft);
  const closeTodoDraft = useStore((s) => s.closeTodoDraft);
  const [renaming, setRenaming] = useState<string | null>(null);

  const dark = usePrefersDark();

  useEffect(() => {
    void load();
    void loadTodos();
  }, [load, loadTodos]);

  const visible = useMemo(
    () => entries.filter((entry) => entry.category === activeCategory),
    [entries, activeCategory],
  );
  const colors = useMemo(() => buildColorScheme(entries, dark ? 'dark' : 'light'), [entries, dark]);

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-canvas text-fg">
      <header className="z-10 flex shrink-0 items-center gap-2 border-b border-line bg-canvas px-3 pb-2.5 pt-[max(10px,env(safe-area-inset-top))]">
        <span className="shrink-0 select-none pl-1 pr-1.5 text-[11px] font-semibold tracking-[0.22em] text-fg/35">
          FREYA
        </span>
        <ViewTabs view={view} onChange={setView} />
        {view === 'notes' ? (
          <>
            <CategoryTabs categories={categories} active={activeCategory} onSelect={select} />
            {activeCategory && (
              <button
                onClick={() => setRenaming(activeCategory)}
                aria-label="重命名分类"
                title="重命名分类"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fg/[0.06] text-fg/55 transition hover:bg-fg/10 hover:text-fg/85"
              >
                ✎
              </button>
            )}
          </>
        ) : (
          <div className="flex-1" />
        )}
      </header>

      <main className="relative min-h-0 flex-1">
        {view === 'notes' ? (
          <>
            <div className="absolute inset-0">
              <Graph key={dark ? 'dark' : 'light'} entries={visible} colors={colors} dark={dark} onEdit={openEdit} />
            </div>
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,var(--glow),transparent_62%)]" />

            {entries.length === 0 && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-fg/25">
                暂无条目
              </div>
            )}

            <button
              onClick={openNew}
              aria-label="新建条目"
              className="absolute bottom-[var(--safe-bottom)] right-4 z-10 grid h-14 w-14 place-items-center rounded-full bg-accent text-2xl font-light text-accent-fg shadow-[0_8px_30px_rgba(0,0,0,0.28)] transition active:scale-95"
            >
              +
            </button>
          </>
        ) : (
          <TodoView />
        )}
      </main>

      <Toasts />
      {draft && <Editor key={draft.id ?? 'new'} draft={draft} categories={categories} onClose={closeDraft} />}
      {todoDraft && <TodoEditor key={todoDraft.id ?? 'new'} draft={todoDraft} onClose={closeTodoDraft} />}
      {renaming && <RenameCategory key={renaming} from={renaming} onClose={() => setRenaming(null)} />}
    </div>
  );
}
