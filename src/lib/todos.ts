import type { Person, Todo } from '../types';
import { dateDiff, friendlyDate } from './dates';

export type TodoStatus = 'overdue' | 'today' | 'soon' | 'later' | 'none';

export function todoStatus(t: Todo, today: string): TodoStatus {
  if (!t.dueDate) return 'none';
  if (t.dueDate < today) return 'overdue';
  if (t.dueDate === today) return 'today';
  return dateDiff(today, t.dueDate) <= 7 ? 'soon' : 'later';
}

// Open to-dos, most urgent first; undated ones last.
export function openTodos(todos: Todo[]): Todo[] {
  return todos
    .filter((t) => !t.done)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.createdAt.localeCompare(b.createdAt));
}

// Open to-dos that belong on Today: overdue, or due within `days`.
export function todosForToday(todos: Todo[], today: string, days = 7): Todo[] {
  return openTodos(todos).filter((t) => t.dueDate && dateDiff(today, t.dueDate) <= days);
}

export function todosOn(todos: Todo[], date: string): Todo[] {
  return todos.filter((t) => t.dueDate === date).sort((a, b) => Number(a.done) - Number(b.done) || a.title.localeCompare(b.title));
}

export function todoDueLabel(t: Todo, today: string): string {
  if (!t.dueDate) return 'No date';
  if (t.dueDate < today) {
    const n = dateDiff(t.dueDate, today);
    return n === 1 ? 'Overdue by 1 day' : `Overdue by ${n} days`;
  }
  return friendlyDate(t.dueDate, today);
}

export function setTodoDone(t: Todo, done: boolean, today: string): Todo {
  return { ...t, done, doneOn: done ? today : null };
}

// ---------- whose it is, sharing and projects ----------

// The owner (or anyone, for an older household to-do) decides on sharing and can delete it.
export function ownsTodo(t: Todo, me: string | undefined): boolean {
  return !t.ownerId || !me || t.ownerId === me;
}

// Short label for the row: "Only me", "Shared", "Household" or the owner's name.
export function todoWho(t: Todo, me: string | undefined, people: Person[] = []): string {
  if (!t.ownerId) return 'Household';
  if (me && t.ownerId !== me) return people.find((p) => p.id === t.ownerId)?.name ?? 'Family';
  return t.shared ? 'Shared' : 'Only me';
}

export function cleanProject(p: string | undefined): string {
  return (p ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
}

// Projects in use, A-Z (ignoring case), for the filter chips and the picker.
export function todoProjects(todos: Todo[]): string[] {
  const seen = new Map<string, string>();
  for (const t of todos) {
    const p = cleanProject(t.project);
    if (p && !seen.has(p.toLowerCase())) seen.set(p.toLowerCase(), p);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

// Filter: null = all, '' = no project, else that project (ignoring case).
export function inProject(t: Todo, project: string | null): boolean {
  if (project === null) return true;
  return cleanProject(t.project).toLowerCase() === project.toLowerCase();
}
