import { describe, expect, it } from 'vitest';
import { applyEdit, cleanEdit, describeEdit } from '../homieEdit';

const today = '2026-12-04';

describe('homie edits', () => {
  it('keeps only allowed, valid fields', () => {
    expect(cleanEdit('todos', { title: ' Call bank ', due_date: 'none', project: 'Ramsontech', shared: true })).toEqual({
      patch: { title: 'Call bank', due_date: null, project: 'Ramsontech', shared: true },
      errors: [],
    });
    const bad = cleanEdit('todos', { owner_id: 'x', household_id: 'y', title: '', due_date: '2026-13-45' });
    expect(bad.errors).toHaveLength(4);
    expect(bad.patch).toEqual({});
    expect(cleanEdit('expenses', { amount: '250.555', category: 'Food' }).patch).toEqual({ amount: 250.56, category: 'Food' });
    expect(cleanEdit('expenses', { amount: -5 }).errors[0]).toMatch(/amount/);
    expect(cleanEdit('upkeep', { interval_days: 2.5 }).errors[0]).toMatch(/integer/);
    expect(cleanEdit('plans', { time: 'none', kind: 'trip' }).patch).toEqual({ time: '', kind: 'trip' });
    expect(cleanEdit('plans', { kind: 'party' }).errors[0]).toMatch(/one of/);
    expect(cleanEdit('bills', {}).errors).toEqual(['nothing to change']);
    expect(cleanEdit('bills', null).errors).toEqual(['fields must be an object']);
  });

  it('applies the patch consistently', () => {
    const todo = { id: '1', title: 'x', done: false, done_on: null };
    expect(applyEdit('todos', todo, { done: true }, today).row.done_on).toBe(today);
    expect(applyEdit('todos', { ...todo, done: true, done_on: '2026-12-01' }, { done: false }, today).row.done_on).toBeNull();
    expect(applyEdit('todos', todo, { title: 'y' }, today).row).toEqual({ ...todo, title: 'y' });

    const plan = { id: 'p', start_date: '2026-12-20', end_date: '2026-12-22' };
    expect(applyEdit('plans', plan, { start_date: '2026-12-25' }, today).row.end_date).toBe('2026-12-25');
    expect(applyEdit('plans', plan, { end_date: '2026-12-10' }, today).error).toMatch(/before/);
    expect(applyEdit('expenses', { id: 'e', date: today }, { date: '2026-12-05' }, today).error).toMatch(/future/);
  });

  it('describes the change briefly', () => {
    expect(describeEdit({ title: 'Call bank', due_date: null, shared: true })).toBe('title Call bank, due date cleared, shared true');
  });
});
