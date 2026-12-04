// What Homie (the in-app chat and the Claude connector) may change on shared or own records,
// and how each field is checked. Fields are snake_case, as stored. The worker reads the full
// row (hm_homie_get), applies the cleaned patch and saves it with hm_upsert, so the database's
// own rules (who owns what) still apply.

export type EditTable = 'todos' | 'plans' | 'expenses' | 'upkeep' | 'bills' | 'habit_logs';

type FieldRule =
  | { type: 'text'; max: number; required?: boolean }
  | { type: 'date'; nullable?: boolean }
  | { type: 'number'; min: number; max: number; int?: boolean; nullable?: boolean }
  | { type: 'bool' }
  | { type: 'enum'; values: string[] }
  | { type: 'time' };

export const EDITABLE: Record<EditTable, Record<string, FieldRule>> = {
  todos: {
    title: { type: 'text', max: 200, required: true },
    due_date: { type: 'date', nullable: true },
    notes: { type: 'text', max: 4000 },
    project: { type: 'text', max: 40 },
    shared: { type: 'bool' },
    done: { type: 'bool' },
  },
  plans: {
    title: { type: 'text', max: 200, required: true },
    kind: { type: 'enum', values: ['trip', 'event', 'holiday', 'other'] },
    destination: { type: 'text', max: 120 },
    international: { type: 'bool' },
    start_date: { type: 'date' },
    end_date: { type: 'date' },
    time: { type: 'time' },
    notes: { type: 'text', max: 4000 },
  },
  expenses: {
    date: { type: 'date' },
    amount: { type: 'number', min: 0.01, max: 10_000_000 },
    category: { type: 'text', max: 40, required: true },
    note: { type: 'text', max: 200 },
  },
  upkeep: {
    name: { type: 'text', max: 120, required: true },
    notes: { type: 'text', max: 4000 },
    interval_days: { type: 'number', min: 1, max: 3650, int: true, nullable: true },
    last_done: { type: 'date', nullable: true },
    due_date: { type: 'date', nullable: true },
    remind_days: { type: 'number', min: 0, max: 365, int: true },
  },
  bills: {
    name: { type: 'text', max: 120, required: true },
    category: { type: 'text', max: 40, required: true },
    amount: { type: 'number', min: 0, max: 10_000_000 },
    frequency: { type: 'enum', values: ['monthly', 'quarterly', 'yearly'] },
    next_due: { type: 'date' },
    last_paid: { type: 'date', nullable: true },
    remind_days: { type: 'number', min: 0, max: 60, int: true },
    active: { type: 'bool' },
    notes: { type: 'text', max: 4000 },
  },
  habit_logs: {
    date: { type: 'date' },
    amount: { type: 'number', min: 0.01, max: 100_000 },
    note: { type: 'text', max: 500 },
  },
};

export const EDIT_TABLES = Object.keys(EDITABLE) as EditTable[];
export const DB_TABLE: Record<EditTable, string> = {
  todos: 'hm_todos',
  plans: 'hm_plans',
  expenses: 'hm_expenses',
  upkeep: 'hm_upkeep',
  bills: 'hm_bills',
  habit_logs: 'hm_habit_logs',
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const validDate = (v: unknown): v is string => typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

export interface EditResult {
  patch: Record<string, unknown>;
  errors: string[];
}

// Checks the fields Claude wants to change. Unknown fields and bad values come back as errors
// (so it can correct itself); "none" or "" clears a nullable date.
export function cleanEdit(table: EditTable, fields: unknown): EditResult {
  const rules = EDITABLE[table];
  const patch: Record<string, unknown> = {};
  const errors: string[] = [];
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return { patch, errors: ['fields must be an object'] };
  for (const [key, v] of Object.entries(fields as Record<string, unknown>)) {
    const r = rules[key];
    if (!r) {
      errors.push(`${key} can't be changed (allowed: ${Object.keys(rules).join(', ')})`);
      continue;
    }
    switch (r.type) {
      case 'text': {
        const s = typeof v === 'string' ? v.trim().replace(/\s+$/g, '').slice(0, r.max) : null;
        if (s === null || (r.required && !s)) errors.push(`${key} must be ${r.required ? 'non-empty ' : ''}text`);
        else patch[key] = s;
        break;
      }
      case 'date':
        if (r.nullable && (v === null || v === '' || v === 'none')) patch[key] = null;
        else if (validDate(v)) patch[key] = v;
        else errors.push(`${key} must be YYYY-MM-DD${r.nullable ? ' or "none"' : ''}`);
        break;
      case 'number': {
        if (r.nullable && (v === null || v === 'none')) {
          patch[key] = null;
          break;
        }
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
        if (!Number.isFinite(n) || n < r.min || n > r.max || (r.int && !Number.isInteger(n))) errors.push(`${key} must be a${r.int ? 'n integer' : ' number'} from ${r.min} to ${r.max}`);
        else patch[key] = r.int ? n : Math.round(n * 100) / 100;
        break;
      }
      case 'bool':
        if (typeof v === 'boolean') patch[key] = v;
        else errors.push(`${key} must be true or false`);
        break;
      case 'enum':
        if (typeof v === 'string' && r.values.includes(v)) patch[key] = v;
        else errors.push(`${key} must be one of ${r.values.join(', ')}`);
        break;
      case 'time':
        if (v === '' || v === null || v === 'none') patch[key] = '';
        else if (typeof v === 'string' && TIME.test(v)) patch[key] = v;
        else errors.push(`${key} must be HH:MM or "none"`);
        break;
    }
  }
  if (!errors.length && !Object.keys(patch).length) errors.push('nothing to change');
  return { patch, errors };
}

// The full row with the patch applied, plus fixes that keep it consistent:
// ticking a to-do sets done_on, a plan's end can't be before its start.
export function applyEdit(table: EditTable, row: Record<string, unknown>, patch: Record<string, unknown>, today: string): { row: Record<string, unknown>; error?: string } {
  const next: Record<string, unknown> = { ...row, ...patch };
  if (table === 'todos' && 'done' in patch) next.done_on = patch.done ? (row.done ? row.done_on ?? today : today) : null;
  if (table === 'plans') {
    if ('start_date' in patch && !('end_date' in patch) && String(next.end_date) < String(next.start_date)) next.end_date = next.start_date;
    if (String(next.end_date) < String(next.start_date)) return { row: next, error: 'end_date is before start_date' };
  }
  if (table === 'expenses' && String(next.date) > today) return { row: next, error: 'date is in the future' };
  return { row: next };
}

// One line for the confirmation: "title: shubham → Shubham, due_date: none".
export function describeEdit(patch: Record<string, unknown>): string {
  return Object.entries(patch)
    .map(([k, v]) => `${k.replace(/_/g, ' ')} ${v === null || v === '' ? 'cleared' : typeof v === 'string' && v.length > 40 ? `"${v.slice(0, 40)}…"` : JSON.stringify(v).replace(/^"|"$/g, '')}`)
    .join(', ');
}

// A short name for a row, for confirmations.
export function rowName(row: Record<string, unknown>): string {
  return String(row.title ?? row.name ?? row.note ?? row.category ?? row.date ?? 'item').slice(0, 60);
}
