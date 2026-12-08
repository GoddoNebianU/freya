import { useMemo, useState } from 'react';
import type { Todo } from './api';
import { useStore, type TodoDraft } from './store';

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

const DAY = 86_400_000;

const startOfToday = (): number => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

const dayStart = (date: string): number => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year!, month! - 1, day!).getTime();
};

const pad = (value: number): string => String(value).padStart(2, '0');

const dayString = (offset: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

type Tone = 'overdue' | 'soon' | 'normal' | 'muted' | 'done';

const toneClass: Record<Tone, string> = {
  overdue: 'text-danger',
  soon: 'text-amber-600 dark:text-amber-400',
  normal: 'text-fg/40',
  muted: 'text-fg/30',
  done: 'text-success',
};

/** 把 'YYYY-MM-DD[ HH:MM]' 转成「过期 2 天 / 今天 08:00 / 剩 9 天」这样的短标签。 */
type DueMeta = { text: string; relative: string; tone: Tone; full: string };

function dueMeta(due: string | null): DueMeta {
  if (!due) return { text: '无截止', relative: '无截止', tone: 'muted', full: '无截止' };
  const date = due.slice(0, 10);
  const time = due.length > 10 ? due.slice(11, 16) : '';
  const delta = Math.round((dayStart(date) - startOfToday()) / DAY);
  const relative = delta < 0 ? `过期 ${-delta} 天` : delta === 0 ? '今天' : `剩 ${delta} 天`;
  return {
    text: time ? `${relative} ${time}` : relative,
    relative,
    tone: delta < 0 ? 'overdue' : delta <= 1 ? 'soon' : 'normal',
    full: due,
  };
}

/** 已完成的条目不再显示天数，详细信息留在详情弹窗里。 */
function doneTitle(todo: Todo): string {
  if (todo.completed_at) return `完成于 ${todo.completed_at}${todo.due ? ` · 截止 ${todo.due}` : ''}`;
  return todo.due ? `已完成（旧记录无完成时间）· 截止 ${todo.due}` : '已完成（旧记录无完成时间）';
}

function TodoRow({ todo, onOpen }: { todo: Todo; onOpen: (id: number) => void }) {
  const toggleTodo = useStore((s) => s.toggleTodo);
  const done = todo.done !== 0;
  const meta = done ? null : dueMeta(todo.due);

  return (
    <li
      className={`rounded-2xl border p-3.5 transition ${
        done ? 'border-line/60 opacity-55' : 'border-line bg-fg/[0.03] hover:bg-fg/[0.05]'
      }`}
    >
      <div className="flex gap-3">
        <button
          type="button"
          onClick={() => void toggleTodo(todo)}
          aria-pressed={done}
          aria-label={done ? '取消完成' : '标记完成'}
          className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border text-xs transition ${
            done
              ? 'border-success bg-success text-accent-fg'
              : 'border-fg/25 text-transparent hover:border-fg/50'
          }`}
        >
          ✓
        </button>

        <button
          type="button"
          onClick={() => onOpen(todo.id)}
          className="min-w-0 flex-1 text-left"
          title={meta ? meta.full : doneTitle(todo)}
        >
          <div className="flex items-start justify-between gap-3">
            <span
              className={`min-w-0 break-words text-[15px] font-medium leading-snug text-fg ${
                done ? 'line-through' : ''
              }`}
            >
              {todo.title}
            </span>
            {meta && (
              <span className={`shrink-0 whitespace-nowrap text-xs ${toneClass[meta.tone]}`}>{meta.text}</span>
            )}
          </div>
          {(todo.course || todo.note) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {todo.course && (
                <span className="rounded-md bg-fg/[0.06] px-1.5 py-0.5 text-[11px] text-fg/50">
                  {todo.course}
                </span>
              )}
              {todo.note && <span className="min-w-0 break-words text-xs leading-relaxed text-fg/40">{todo.note}</span>}
            </div>
          )}
        </button>
      </div>
    </li>
  );
}

/** 点开待办先看详情，详情里再点「编辑」才进入表单。 */
export function TodoViewer({ todo, onClose, onEdit }: { todo: Todo; onClose: () => void; onEdit: () => void }) {
  const done = todo.done !== 0;
  const meta = done ? null : dueMeta(todo.due);

  return (
    <div className={overlayClass} onPointerDown={onClose}>
      <article
        role="dialog"
        aria-modal="true"
        aria-label="待办详情"
        className={`no-scrollbar max-h-[82dvh] max-w-md overflow-y-auto ${panelClass}`}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] ${
              done ? 'bg-success/10 text-success' : 'bg-fg/[0.06] text-fg/50'
            }`}
          >
            {done ? '已完成' : '未完成'}
          </span>
          <button
            onClick={onClose}
            aria-label="关闭"
            className="shrink-0 rounded-lg px-2 py-1 text-sm text-fg/35 hover:bg-fg/5 hover:text-fg/70"
          >
            ✕
          </button>
        </div>

        <h2 className={`break-words text-lg font-semibold leading-snug ${done ? 'text-fg/70 line-through' : 'text-fg'}`}>
          {todo.title}
        </h2>
        {todo.course && (
          <span className="mt-2 inline-block rounded-md bg-fg/[0.06] px-2 py-0.5 text-[11px] text-fg/50">
            {todo.course}
          </span>
        )}

        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-fg/35">截止</dt>
          <dd className="text-fg/70">
            {todo.due ? (
              <>
                {todo.due}
                {meta && <span className={`ml-2 text-xs ${toneClass[meta.tone]}`}>{meta.relative}</span>}
              </>
            ) : (
              '未设置'
            )}
          </dd>
          <dt className="text-fg/35">创建</dt>
          <dd className="text-fg/70">{todo.created_at}</dd>
          {done && (
            <>
              <dt className="text-fg/35">完成</dt>
              <dd className="text-fg/70">{todo.completed_at ?? '—'}</dd>
            </>
          )}
        </dl>

        {todo.note && (
          <p className="mt-5 whitespace-pre-wrap rounded-xl bg-fg/[0.03] p-3 text-sm leading-relaxed text-fg/65">
            {todo.note}
          </p>
        )}

        <div className="mt-6 flex gap-2">
          <button type="button" onClick={onClose} className={ghostButton}>
            关闭
          </button>
          <button type="button" onClick={onEdit} className={primaryButton}>
            编辑
          </button>
        </div>
      </article>
    </div>
  );
}

export function TodoEditor({ draft, onClose }: { draft: TodoDraft; onClose: () => void }) {
  const saveTodo = useStore((s) => s.saveTodo);
  const removeTodo = useStore((s) => s.removeTodo);
  const [title, setTitle] = useState(draft.title);
  const [course, setCourse] = useState(draft.course);
  const [date, setDate] = useState(draft.due.slice(0, 10));
  const [time, setTime] = useState(draft.due.length > 10 ? draft.due.slice(11, 16) : '');
  const [note, setNote] = useState(draft.note);
  const [invalid, setInvalid] = useState('');
  const [busy, setBusy] = useState(false);

  const run = (action: () => Promise<boolean>) => {
    setBusy(true);
    void action().then((ok) => {
      if (!ok) setBusy(false);
    });
  };

  const submit = () => {
    if (busy) return;
    if (!title.trim()) {
      setInvalid('标题不能为空');
      return;
    }
    setInvalid('');
    const due = date ? `${date}${time ? ` ${time}` : ''}` : '';
    run(() => saveTodo({ ...draft, title, course, due, note }));
  };

  const clearDue = () => {
    setDate('');
    setTime('');
  };

  return (
    <div className={overlayClass} onPointerDown={onClose}>
      <form
        className={`no-scrollbar max-h-[82dvh] max-w-md overflow-y-auto ${panelClass}`}
        onPointerDown={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="mb-4 text-[11px] uppercase tracking-[0.2em] text-fg/35">
          {draft.id === undefined ? '新建待办' : '编辑待办'}
        </div>

        <label className={labelClass} htmlFor="todo-title">
          事项
        </label>
        <input
          id="todo-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="要做什么"
          className={inputClass}
        />

        <label className={`${labelClass} mt-4`} htmlFor="todo-course">
          课程 / 分类
        </label>
        <input
          id="todo-course"
          value={course}
          onChange={(e) => setCourse(e.target.value)}
          placeholder="可留空"
          className={inputClass}
        />

        <span className={`${labelClass} mt-4`}>截止</span>
        <div className="mt-1.5 flex gap-2">
          <input
            id="todo-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="截止日期"
            className={`${inputClass} mt-0 flex-1`}
          />
          <input
            id="todo-time"
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            disabled={!date}
            aria-label="截止时间（可选）"
            className={`${inputClass} mt-0 w-32 disabled:opacity-40`}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(
            [
              ['今天', 0],
              ['明天', 1],
              ['后天', 2],
            ] as const
          ).map(([label, offset]) => {
            const day = dayString(offset);
            return (
              <button
                key={label}
                type="button"
                onClick={() => setDate(day)}
                className={`rounded-lg px-2.5 py-1 text-xs transition ${
                  date === day ? 'bg-accent text-accent-fg' : 'bg-fg/[0.05] text-fg/50 hover:bg-fg/10'
                }`}
              >
                {label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={clearDue}
            className="rounded-lg px-2.5 py-1 text-xs text-fg/40 transition hover:bg-fg/5 hover:text-fg/70"
          >
            清除
          </button>
        </div>

        <label className={`${labelClass} mt-4`} htmlFor="todo-note">
          备注
        </label>
        <textarea
          id="todo-note"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="可留空"
          className={`${inputClass} resize-none leading-relaxed`}
        />

        {invalid && <p className="mt-3 text-xs text-danger">{invalid}</p>}

        <div className="mt-5 flex gap-2">
          {draft.id !== undefined && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => removeTodo(draft.id!))}
              className={dangerButton}
            >
              {busy ? '处理中…' : '删除'}
            </button>
          )}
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

export default function TodoView() {
  const todos = useStore((s) => s.todos);
  const openNewTodo = useStore((s) => s.openNewTodo);
  const openEditTodo = useStore((s) => s.openEditTodo);
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [viewingId, setViewingId] = useState<number | null>(null);

  const pending = useMemo(() => todos.filter((todo) => !todo.done).length, [todos]);
  const visible = filter === 'pending' ? todos.filter((todo) => !todo.done) : todos;
  const viewing = viewingId === null ? null : (todos.find((todo) => todo.id === viewingId) ?? null);

  const segment = (target: 'pending' | 'all', label: string, count: number) => (
    <button
      type="button"
      aria-pressed={filter === target}
      onClick={() => setFilter(target)}
      className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
        filter === target ? 'bg-accent text-accent-fg' : 'text-fg/55 hover:text-fg/80'
      }`}
    >
      {label}
      <span className="ml-1 opacity-60">{count}</span>
    </button>
  );

  return (
    <>
      <div className="absolute inset-0 flex flex-col">
        <div className="flex shrink-0 items-center gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-0.5 rounded-full bg-fg/[0.06] p-0.5">
            {segment('pending', '未完成', pending)}
            {segment('all', '全部', todos.length)}
          </div>
        </div>

        <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-3 pb-[calc(var(--safe-bottom)+76px)] sm:px-4">
          {visible.length === 0 ? (
            <div className="grid h-40 place-items-center text-sm text-fg/25">
              {filter === 'pending' ? '没有未完成的待办 ✅' : '还没有待办'}
            </div>
          ) : (
            <ul className="mx-auto flex w-full max-w-2xl flex-col gap-2">
              {visible.map((todo) => (
                <TodoRow key={todo.id} todo={todo} onOpen={setViewingId} />
              ))}
            </ul>
          )}
        </div>
      </div>

      <button
        onClick={openNewTodo}
        aria-label="新建待办"
        className="absolute bottom-[var(--safe-bottom)] right-4 z-10 grid h-14 w-14 place-items-center rounded-full bg-accent text-2xl font-light text-accent-fg shadow-[0_8px_30px_rgba(0,0,0,0.28)] transition active:scale-95"
      >
        +
      </button>

      {viewing && (
        <TodoViewer
          todo={viewing}
          onClose={() => setViewingId(null)}
          onEdit={() => {
            openEditTodo(viewing);
            setViewingId(null);
          }}
        />
      )}
    </>
  );
}
