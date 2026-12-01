import { Check, ChefHat, Clock, Sparkles, Undo2, UtensilsCrossed } from 'lucide-react';
import { useMemo, useState } from 'react';
import { addDays, localDate } from '../lib/dates';
import { REST_DAYS, suggest } from '../lib/suggest';
import { mealLine, mealPlanOfDay } from '../lib/today';
import { useStore } from '../store/store';
import type { Slot } from '../types';
import { MealPickerSheet } from './MealPickerSheet';
import { useToast } from './toast';
import { Segmented } from './ui';

const SLOT_LABEL: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

// Meals: three ideas for breakfast, lunch or dinner. Picking one marks it, and it rests for a couple of days.
export function MealsView() {
  const store = useStore();
  const toast = useToast();
  const { data } = store;
  const settings = data.household.settings;
  const today = localDate();
  const [day, setDay] = useState<'today' | 'tomorrow'>('today');
  const date = day === 'today' ? today : addDays(today, 1);
  const [slotPick, setSlot] = useState<Slot | null>(null);
  const [menu, setMenu] = useState(false);

  const logged = useMemo(() => data.meals.filter((m) => m.date === date), [data.meals, date]);
  const now = new Date();
  const auto = mealPlanOfDay(settings.slots, Object.fromEntries(logged.map((m) => [m.slot, true])), day === 'today' ? now.getHours() * 60 + now.getMinutes() : 0).focus;
  const slot: Slot = slotPick && settings.slots.includes(slotPick) ? slotPick : (auto ?? settings.slots[0] ?? 'lunch');

  const ideas = useMemo(() => suggest({ dishes: data.dishes, meals: data.meals, settings, date, slot }), [data.dishes, data.meals, settings, date, slot]);
  const chosen = logged.filter((m) => m.slot === slot);
  const future = day === 'tomorrow';

  const choose = (dishId: string) => {
    const dish = data.dishes.find((d) => d.id === dishId);
    if (!dish) return;
    const id = store.logMeal({ date, slot, kind: 'cooked', dish });
    toast(`${dish.name} ${future ? 'planned' : 'picked'} for ${SLOT_LABEL[slot].toLowerCase()}`, { label: 'Undo', run: () => store.undoMeal(id) });
  };

  return (
    <div className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Meals</h1>
          <p className="text-sm text-stone-500">Pick one of three ideas, or choose from the whole menu.</p>
        </div>
        <div className="flex shrink-0 rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
          {(['today', 'tomorrow'] as const).map((d) => (
            <button key={d} onClick={() => setDay(d)} className={`rounded-md px-2.5 py-1 ${day === d ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500'}`}>
              {d === 'today' ? 'Today' : 'Tomorrow'}
            </button>
          ))}
        </div>
      </header>

      <Segmented
        value={slot}
        onChange={setSlot}
        options={settings.slots.map((s) => ({ value: s, label: logged.some((m) => m.slot === s) ? `${SLOT_LABEL[s]} ✓` : SLOT_LABEL[s] }))}
      />

      {chosen.length > 0 && (
        <div className="rounded-2xl bg-emerald-50 px-3 py-2 ring-1 ring-emerald-200">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
            <Check size={14} /> {future ? 'Planned' : 'Chosen'}
          </p>
          <ul>
            {chosen.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm text-emerald-950">{mealLine(m) || m.kind}</span>
                <button onClick={() => store.undoMeal(m.id)} aria-label={`Remove ${m.label}`} className="rounded-lg p-1.5 text-emerald-800">
                  <Undo2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="space-y-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-stone-500">
          <Sparkles size={14} /> {chosen.length ? 'Add another' : `Ideas for ${SLOT_LABEL[slot].toLowerCase()}`}
        </h2>
        {ideas.map((s, i) => (
          <div key={s.dish.id} className={`flex items-center gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ${i === 0 ? 'ring-teal-300' : 'ring-stone-200'}`}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-stone-900">{s.dish.name}</p>
              <p className="flex items-center gap-1 truncate text-xs text-stone-500">
                <Clock size={12} /> {s.dish.cookMinutes} min{s.reasons.length ? ` · ${s.reasons.join(' · ')}` : ''}
              </p>
            </div>
            <button onClick={() => choose(s.dish.id)} className="flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-sm font-semibold text-white active:scale-95">
              <ChefHat size={16} /> Choose
            </button>
          </div>
        ))}
        {!ideas.length && (
          <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-4 text-sm text-stone-500">
            No fresh ideas for {SLOT_LABEL[slot].toLowerCase()}: everything in your rotation was had in the last {REST_DAYS} days. Choose from the whole menu, or add dishes under Dishes.
          </p>
        )}
        <button onClick={() => setMenu(true)} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-stone-300 py-3 text-sm font-medium text-stone-700">
          <UtensilsCrossed size={16} /> Not these? Choose from the whole menu
        </button>
        <p className="text-center text-xs text-stone-400">A dish you choose is not suggested again for {REST_DAYS} days.</p>
      </section>

      {menu && <MealPickerSheet slot={slot} date={date} onClose={() => setMenu(false)} />}
    </div>
  );
}
