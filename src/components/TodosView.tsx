import { Check, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { localDate } from '../lib/dates';
import { uid } from '../lib/id';
import { cleanProject, inProject, openTodos, ownsTodo, setTodoDone, todoDueLabel, todoProjects, todoStatus, todoWho, type TodoStatus } from '../lib/todos';
import { useStore } from '../store/store';
import type { Todo } from '../types';
import { useToast } from './toast';
import { ConfirmButton, Field, inputCls, PrimaryButton, Sheet, Toggle } from './ui';

const DUE_CLS: Record<TodoStatus, string> = { overdue: 'text-rose-700', today: 'text-amber-700', soon: 'text-stone-600', later: 'text-stone-500', none: 'text-stone-400' };

export function TodosView() {
  const store = useStore();
  const toast = useToast();
  const today = localDate();
  const [editing, setEditing] = useState<Todo | 'new' | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [project, setProject] = useState<string | null>(null); // null = all, '' = no project
  const { me, people } = store.data;
  const projects = useMemo(() => todoProjects(store.data.todos), [store.data.todos]);
  const shown = useMemo(() => store.data.todos.filter((t) => inProject(t, project)), [store.data.todos, project]);
  const open = useMemo(() => openTodos(shown), [shown]);
  const done = useMemo(() => shown.filter((t) => t.done).sort((a, b) => (b.doneOn ?? '').localeCompare(a.doneOn ?? '')), [shown]);
  const hasOthers = Boolean(me) && (people?.length ?? 0) > 1;

  const tick = (t: Todo) => {
    store.saveTodo(setTodoDone(t, !t.done, today));
    if (!t.done) toast(`${t.title} done`, { label: 'Undo', run: () => store.saveTodo(t) });
  };

  const row = (t: Todo) => (
    <div key={t.id} className="flex items-center gap-3 px-4 py-3">
      <button onClick={() => tick(t)} aria-label={t.done ? `Not done: ${t.title}` : `Done: ${t.title}`}>
        <span className={`flex h-6 w-6 items-center justify-center rounded-full border ${t.done ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-stone-300'}`}>{t.done && <Check size={14} />}</span>
      </button>
      <button onClick={() => setEditing(t)} className="min-w-0 flex-1 text-left">
        <p className={`text-sm ${t.done ? 'text-stone-400 line-through' : 'text-stone-900'}`}>{t.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 text-xs">
          <span className={t.done ? 'text-stone-400' : DUE_CLS[todoStatus(t, today)]}>{t.done ? 'Done' : todoDueLabel(t, today)}</span>
          {project === null && cleanProject(t.project) && <span className="rounded-md bg-violet-50 px-1.5 text-violet-700">{cleanProject(t.project)}</span>}
          {hasOthers && <span className="text-stone-400">{todoWho(t, me, people)}</span>}
        </p>
      </button>
    </div>
  );

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-stone-900">To-do</h1>
        <button onClick={() => setEditing('new')} className="flex items-center gap-1 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white">
          <Plus size={16} /> Task
        </button>
      </header>

      {projects.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {[{ v: null, label: 'All' }, ...projects.map((p) => ({ v: p, label: p })), { v: '', label: 'No project' }].map((c) => (
            <button
              key={c.label}
              onClick={() => setProject(c.v)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${project === c.v ? 'bg-teal-700 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {!open.length ? (
        <button onClick={() => setEditing('new')} className="w-full rounded-2xl border border-dashed border-stone-300 p-4 text-left text-sm text-stone-600">
          Nothing to do. Add a task with a due date and it shows on Today and in the Plans calendar.
        </button>
      ) : (
        <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">{open.map(row)}</div>
      )}

      {done.length > 0 && (
        <section>
          <button onClick={() => setShowDone((v) => !v)} className="text-sm font-medium text-stone-500">
            {showDone ? 'Hide' : 'Show'} done ({done.length})
          </button>
          {showDone && <div className="mt-2 divide-y divide-stone-100 overflow-hidden rounded-2xl bg-white ring-1 ring-stone-200">{done.map(row)}</div>}
        </section>
      )}

      {editing && <TodoSheet todo={editing === 'new' ? null : editing} project={project ?? ''} onClose={() => setEditing(null)} />}
    </div>
  );
}

export function TodoSheet({ todo, date, project, onClose }: { todo: Todo | null; date?: string; project?: string; onClose: () => void }) {
  const store = useStore();
  const { me, people } = store.data;
  const [draft, setDraft] = useState<Todo>(
    todo ?? { id: uid(), title: '', dueDate: date ?? null, done: false, doneOn: null, notes: '', createdAt: new Date().toISOString(), ownerId: me ?? null, shared: false, project: project ?? '' },
  );
  const set = (patch: Partial<Todo>) => setDraft((d) => ({ ...d, ...patch }));
  const projects = todoProjects(store.data.todos);
  const mine = ownsTodo(draft, me);
  const canShare = Boolean(me) && (people?.length ?? 0) > 1 && mine;
  const save = () => {
    if (!draft.title.trim()) return;
    // Making an older household to-do private makes it yours (the server does the same).
    const ownerId = !draft.ownerId && draft.shared === false && me ? me : draft.ownerId;
    store.saveTodo({ ...draft, ownerId, shared: draft.shared ?? !draft.ownerId, title: draft.title.trim(), project: cleanProject(draft.project) });
    onClose();
  };
  return (
    <Sheet
      title={todo ? 'Edit task' : 'New task'}
      onClose={onClose}
      footer={
        <PrimaryButton className="w-full" disabled={!draft.title.trim()} onClick={save}>
          Save
        </PrimaryButton>
      }
    >
      <Field label="What needs doing">
        <input id="todo-title" className={inputCls} autoFocus placeholder="Call the plumber, renew passport…" value={draft.title} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <Field label="Due date (optional)">
        <div className="flex gap-2">
          <input id="todo-due" type="date" className={inputCls} value={draft.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} />
          {draft.dueDate && (
            <button onClick={() => set({ dueDate: null })} className="shrink-0 rounded-xl bg-stone-100 px-3 text-sm font-medium text-stone-700">
              Clear
            </button>
          )}
        </div>
      </Field>
      <Field label="Project (optional)">
        <input id="todo-project" className={inputCls} placeholder="Ramsontech, Home…" value={draft.project ?? ''} onChange={(e) => set({ project: e.target.value })} />
        {projects.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {projects.map((p) => (
              <button key={p} onClick={() => set({ project: cleanProject(draft.project).toLowerCase() === p.toLowerCase() ? '' : p })} className={`rounded-full px-3 py-1 text-xs font-medium ${cleanProject(draft.project).toLowerCase() === p.toLowerCase() ? 'bg-violet-600 text-white' : 'bg-stone-100 text-stone-600'}`}>
                {p}
              </button>
            ))}
          </div>
        )}
      </Field>
      <Field label="Notes (optional)">
        <textarea id="todo-notes" className={`${inputCls} h-20`} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
      {canShare && <Toggle on={draft.shared ?? !draft.ownerId} onChange={(v) => set({ shared: v })} label="Share with the household" />}
      {!mine && <p className="text-xs text-stone-500">{todoWho(draft, me, people)} shared this with the household. You can edit and tick it; only they can delete it.</p>}
      {todo && mine && (
        <ConfirmButton
          label="Delete task"
          armedLabel="Tap again to delete"
          onConfirm={() => {
            store.deleteTodo(todo.id);
            onClose();
          }}
          className="mt-2 w-full rounded-2xl py-3 text-sm text-rose-600"
        />
      )}
    </Sheet>
  );
}
