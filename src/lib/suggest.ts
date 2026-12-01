import type { Dish, DishTag, HouseholdSettings, MealLog, Slot } from '../types';
import { NONVEG_TAGS } from '../types';
import { addDays, dateDiff, hash, parseLocalDate } from './dates';

export interface Suggestion {
  dish: Dish;
  score: number;
  reasons: string[];
}

// A dish you had is not suggested again for this many days after the day you had it.
export const REST_DAYS = 2;

// Tags that make two meals feel "the same" if eaten back to back.
const MAIN_TAGS: DishTag[] = ['dal', 'paneer', 'egg', 'chicken', 'fish', 'mutton', 'south-indian', 'chinese', 'continental'];

export function allowedByDiet(dish: Dish, settings: HouseholdSettings, date: string): boolean {
  const vegOnlyToday = settings.vegOnlyDays.includes(parseLocalDate(date).getDay());
  const hasEgg = dish.tags.includes('egg');
  const hasMeat = dish.tags.some((t) => NONVEG_TAGS.includes(t));
  if (settings.diet === 'veg' || vegOnlyToday) return !hasEgg && !hasMeat;
  if (settings.diet === 'egg') return !hasMeat;
  return true;
}

export function lastCooked(dishId: string, meals: MealLog[]): string | null {
  let last: string | null = null;
  for (const m of meals) {
    if (m.dishId === dishId && m.kind === 'cooked' && (!last || m.date > last)) last = m.date;
  }
  return last;
}

// Dishes picked on `date` or in the REST_DAYS days before it: they stay out of the suggestions.
export function restingDishes(meals: MealLog[], date: string): Set<string> {
  const from = addDays(date, -REST_DAYS);
  return new Set(meals.filter((m) => m.dishId && m.kind === 'cooked' && m.date >= from && m.date <= date).map((m) => m.dishId!));
}

export function suggest(opts: {
  dishes: Dish[];
  meals: MealLog[];
  settings: HouseholdSettings;
  date: string;
  slot: Slot;
  count?: number;
  exclude?: Set<string>; // dishes already offered for another meal today
}): Suggestion[] {
  const { dishes, meals, settings, date, slot } = opts;
  const weekend = [0, 6].includes(parseLocalDate(date).getDay());
  const resting = restingDishes(meals, date);

  // What was eaten recently, for variety.
  const yesterday = addDays(date, -1);
  const recent = meals.filter((m) => m.date === date || m.date === yesterday);
  const recentTags = new Set<DishTag>();
  for (const m of recent) {
    const d = m.dishId ? dishes.find((x) => x.id === m.dishId) : undefined;
    d?.tags.filter((t) => MAIN_TAGS.includes(t)).forEach((t) => recentTags.add(t));
  }

  const out: Suggestion[] = [];
  for (const dish of dishes) {
    if (!dish.active || !dish.slots.includes(slot) || resting.has(dish.id) || opts.exclude?.has(dish.id)) continue;
    if (!allowedByDiet(dish, settings, date)) continue;

    const scored: { pts: number; why?: string }[] = [];
    const last = lastCooked(dish.id, meals);
    const since = last && last < date ? dateDiff(last, date) : Infinity;
    if (since <= 4) scored.push({ pts: -10 });
    else if (since >= 14 && since !== Infinity) scored.push({ pts: 10, why: `Not had in ${since} days` });
    else if (since === Infinity) scored.push({ pts: 4 });
    else scored.push({ pts: Math.min(since, 14) - 4 });

    const clash = dish.tags.filter((t) => recentTags.has(t));
    if (clash.length) scored.push({ pts: -12 * clash.length });
    else if (recent.length) scored.push({ pts: 4, why: 'A change from recent meals' });

    if (slot === 'breakfast' && !weekend && dish.cookMinutes > 30) scored.push({ pts: -15 });
    if (!weekend && dish.cookMinutes <= 25) scored.push({ pts: 3, why: slot !== 'dinner' ? 'Quick to make' : undefined });
    if (weekend && dish.tags.includes('special')) scored.push({ pts: 10, why: 'Weekend special' });
    if (slot === 'dinner' && dish.tags.includes('light')) scored.push({ pts: 3 });
    if (dish.favorite) scored.push({ pts: 8, why: 'A family favourite' });
    scored.push({ pts: hash(`${date}|${slot}|${dish.id}`) * 8 });

    const score = scored.reduce((s, x) => s + x.pts, 0);
    const reasons = scored
      .filter((x) => x.why)
      .sort((a, b) => b.pts - a.pts)
      .map((x) => x.why!)
      .slice(0, 3);
    out.push({ dish, score, reasons });
  }

  return out.sort((a, b) => b.score - a.score).slice(0, opts.count ?? 3);
}
