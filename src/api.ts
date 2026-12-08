export type Entry = { id: number; category: string; title: string; tags: string[]; content: string };

export type EntryInput = { category: string; title: string; tags: string[]; content: string };

export type Todo = {
  id: number;
  title: string;
  course: string | null;
  due: string | null;
  done: number;
  note: string | null;
  created_at: string;
  completed_at: string | null;
};

export type TodoInput = {
  title: string;
  course: string | null;
  due: string | null;
  note: string | null;
};

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'content-type': 'application/json' },
    ...init,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
  return data as T;
}

export const api = {
  data: () => req<{ entries: Entry[]; categoryOrder: string[] }>('/api/data'),
  addEntry: (entry: EntryInput) =>
    req<Entry>('/api/entries', { method: 'POST', body: JSON.stringify(entry) }),
  updateEntry: (id: number, entry: EntryInput) =>
    req<Entry>(`/api/entries/${id}`, { method: 'PATCH', body: JSON.stringify(entry) }),
  removeEntry: (id: number) => req<void>(`/api/entries/${id}`, { method: 'DELETE' }),
  renameCategory: (from: string, to: string) =>
    req<{ updated: number }>('/api/categories', { method: 'PATCH', body: JSON.stringify({ from, to }) }),
  todos: () => req<{ todos: Todo[] }>('/api/todos'),
  addTodo: (todo: TodoInput) => req<Todo>('/api/todos', { method: 'POST', body: JSON.stringify(todo) }),
  updateTodo: (id: number, todo: Partial<TodoInput> & { done?: number }) =>
    req<Todo>(`/api/todos/${id}`, { method: 'PATCH', body: JSON.stringify(todo) }),
  removeTodo: (id: number) => req<void>(`/api/todos/${id}`, { method: 'DELETE' }),
};
