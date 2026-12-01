import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { uid } from '../lib/id';
import { useStore } from '../store/store';
import { SLOTS, type Dish, type DishTag } from '../types';
import { ConfirmButton, Field, inputCls, PrimaryButton, Sheet, Toggle } from './ui';

const TAG_CHOICES: DishTag[] = ['dal', 'sabzi', 'rice', 'roti', 'paneer', 'egg', 'chicken', 'fish', 'mutton', 'light', 'heavy', 'quick', 'special', 'fasting', 'south-indian', 'chinese', 'continental'];

export function DishSheet({ dish, onClose }: { dish: Dish | null; onClose: () => void }) {
  const store = useStore();
  const [draft, setDraft] = useState<Dish>(dish ?? { id: uid(), name: '', slots: ['lunch', 'dinner'], tags: [], cookMinutes: 30, ingredients: [], active: true, favorite: false });
  const set = (patch: Partial<Dish>) => setDraft((d) => ({ ...d, ...patch }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <Sheet
      title={dish ? 'Edit dish' : 'New dish'}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {dish && (
            <ConfirmButton
              label="Delete dish"
              armedLabel="Tap again to delete"
              onConfirm={() => {
                store.deleteDish(dish.id);
                onClose();
              }}
              className="rounded-2xl border border-rose-200 px-4 text-rose-600"
            >
              <Trash2 size={18} />
            </ConfirmButton>
          )}
          <PrimaryButton
            onClick={() => {
              store.saveDish({ ...draft, name: draft.name.trim() });
              onClose();
            }}
            disabled={!draft.name.trim() || !draft.slots.length}
            className="flex-1"
          >
            Save
          </PrimaryButton>
        </div>
      }
    >
      <Field label="Name">
        <input className={inputCls} value={draft.name} onChange={(e) => set({ name: e.target.value })} autoFocus={!dish} />
      </Field>
      <Field label="Good for">
        <div className="flex gap-1.5">
          {SLOTS.map((s) => (
            <button key={s} onClick={() => set({ slots: toggle(draft.slots, s) })} className={`flex-1 rounded-xl py-2 text-sm font-medium capitalize ${draft.slots.includes(s) ? 'bg-teal-700 text-white' : 'bg-stone-100 text-stone-600'}`}>
              {s}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Cooking time (minutes)">
        <input className={inputCls} inputMode="numeric" value={draft.cookMinutes} onChange={(e) => set({ cookMinutes: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
      </Field>
      <Field label="Type" hint="Used to keep meals varied and to respect veg days.">
        <div className="flex flex-wrap gap-1.5">
          {TAG_CHOICES.map((t) => (
            <button key={t} onClick={() => set({ tags: toggle(draft.tags, t) })} className={`rounded-full px-3 py-1 text-sm ${draft.tags.includes(t) ? 'bg-teal-700 text-white' : 'bg-stone-100 text-stone-600'}`}>
              {t}
            </button>
          ))}
        </div>
      </Field>

      <Toggle on={draft.active} onChange={(v) => set({ active: v })} label="In rotation (suggest it)" />
    </Sheet>
  );
}
