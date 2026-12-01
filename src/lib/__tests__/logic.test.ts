import { describe, expect, it } from 'vitest';
import { SEED_DISHES } from '../../data/seedDishes';
import { parseIngredients, seedDishes, seedItems } from '../../data/seed';
import { DEFAULT_SETTINGS, type HouseholdSettings, type Item, type MealLog } from '../../types';
import { effectiveLevel, levelName, needsReorder, setLevel, syncShoppingList } from '../pantry';
import { pickQuestions } from '../questions';
import { REST_DAYS, restingDishes, suggest } from '../suggest';

const NOW = new Date('2026-10-20T08:00:00');
const settings: HouseholdSettings = { ...DEFAULT_SETTINGS, diet: 'nonveg', setupDone: true };

function stocked(level = 1): Item[] {
  return seedItems(NOW).map((i) => ({ ...i, level, confirmedAt: NOW.toISOString(), purchasedAt: NOW.toISOString() }));
}

describe('seed data', () => {
  it('every dish ingredient names a real item', () => {
    const items = seedItems(NOW);
    for (const d of SEED_DISHES) {
      const { unknown } = parseIngredients(d.ingredients, items);
      expect(unknown, d.name).toEqual([]);
    }
  });
  it('dish names are unique', () => {
    expect(new Set(SEED_DISHES.map((d) => d.name)).size).toBe(SEED_DISHES.length);
  });
});

describe('pantry', () => {
  it('daily staples drain over time', () => {
    const milk = stocked().find((i) => i.name === 'Milk')!;
    expect(effectiveLevel(milk, new Date('2026-10-21T08:00:00'))).toBeCloseTo(0.6, 2);
  });
  it('a correction teaches the daily use rate', () => {
    const milk = { ...stocked().find((i) => i.name === 'Milk')! };
    const later = new Date('2026-10-22T08:00:00'); // model expects 0.2 left
    const { item } = setLevel(milk, 0, 'correction', later);
    expect(item.dailyUse).toBeGreaterThan(milk.dailyUse);
  });
  it('low items go on the shopping list and restocked ones come off', () => {
    const items = stocked();
    const onion = items.find((i) => i.name === 'Onion')!;
    onion.level = 0.1;
    const { add } = syncShoppingList(items, [], settings, NOW);
    expect(add.map((a) => a.name)).toContain('Onion');
    onion.level = 1;
    const { remove } = syncShoppingList(items, add, settings, NOW);
    expect(remove).toContain(add.find((a) => a.name === 'Onion')!.id);
  });
  it('levels map to names', () => {
    expect(levelName(1)).toBe('Full');
    expect(levelName(0.5)).toBe('Half');
    expect(levelName(0.2)).toBe('Low');
    expect(levelName(0)).toBe('Out');
    expect(needsReorder({ ...stocked()[0], level: 0.2 }, settings, NOW)).toBe(true);
  });
});

describe('suggestions', () => {
  const meal = (dishId: string, date: string, name = ''): MealLog => ({ id: `m-${dishId}-${date}`, date, slot: 'lunch', kind: 'cooked', dishId, label: name, servings: 3, qty: '', createdAt: NOW.toISOString() });
  const dishes = () => seedDishes(stocked(), new Set(SEED_DISHES.map((d) => d.name)));

  it('gives three ideas and ignores what is in the pantry', () => {
    const empty = stocked(0);
    const list = seedDishes(empty, new Set(SEED_DISHES.map((d) => d.name)));
    expect(suggest({ dishes: list, meals: [], settings, date: '2026-10-20', slot: 'lunch' }).length).toBe(3);
  });
  it(`rests a chosen dish for ${REST_DAYS} days, then offers it again`, () => {
    const all = dishes();
    const top = suggest({ dishes: all, meals: [], settings, date: '2026-10-20', slot: 'lunch', count: 500 });
    const id = top[0].dish.id;
    const meals = [meal(id, '2026-10-20')];
    const ids = (date: string) => suggest({ dishes: all, meals, settings, date, slot: 'lunch', count: 500 }).map((s) => s.dish.id);
    expect(ids('2026-10-20')).not.toContain(id); // same day
    expect(ids('2026-10-21')).not.toContain(id);
    expect(ids('2026-10-22')).not.toContain(id);
    expect(ids('2026-10-23')).toContain(id);
  });
  it('a dish planned for tomorrow is not offered today either', () => {
    expect(restingDishes([meal('x', '2026-10-21')], '2026-10-20').has('x')).toBe(false);
    expect(restingDishes([meal('x', '2026-10-19')], '2026-10-20').has('x')).toBe(true);
  });
  it('returns nothing when every dish is resting', () => {
    const all = dishes().filter((d) => d.slots.includes('lunch')).slice(0, 4);
    const meals = all.map((d) => meal(d.id, '2026-10-19'));
    expect(suggest({ dishes: all, meals, settings, date: '2026-10-20', slot: 'lunch' })).toEqual([]);
  });
  it('respects a veg diet', () => {
    const out = suggest({ dishes: dishes(), meals: [], settings: { ...settings, diet: 'veg' }, date: '2026-10-20', slot: 'dinner', count: 50 });
    expect(out.some((s) => s.dish.tags.some((t) => ['egg', 'chicken', 'fish', 'mutton'].includes(t)))).toBe(false);
  });
});

describe('questions', () => {
  it('asks about unconfirmed relevant items, at most three a day', () => {
    const items = seedItems(NOW);
    const qs = pickQuestions(items, new Set(items.slice(0, 10).map((i) => i.id)), NOW);
    expect(qs.length).toBe(3);
    const answered = items.map((i, n) => (n < 3 ? { ...i, askedAt: NOW.toISOString() } : i));
    expect(pickQuestions(answered, new Set(), NOW).length).toBe(0);
  });
});

import { shelfGroups, tabOf } from '../shopTabs';
describe('shopping tabs', () => {
  it('sends food to Kitchen and the rest to their own shelves', () => {
    expect(tabOf('Spices & Masalas')).toBe('kitchen');
    expect(tabOf('Vegetables')).toBe('kitchen');
    expect(tabOf('Bathroom & Personal care')).toBe('washroom');
    expect(tabOf('Household')).toBe('sink');
  });
  it('groups a shelf by category', () => {
    const it = (name: string, category: Item['category']) => ({ name, category }) as Item;
    const g = shelfGroups([it('Soap', 'Household'), it('Salt', 'Spices & Masalas'), it('Onion', 'Vegetables')], 'kitchen', ['Vegetables', 'Spices & Masalas', 'Household']);
    expect(g.map((x) => x.category)).toEqual(['Vegetables', 'Spices & Masalas']);
  });
});
