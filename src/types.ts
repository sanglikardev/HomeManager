// Core record types. Every row also carries householdId in the database;
// the store fills it in on write, so the app code rarely touches it.

export type Slot = 'breakfast' | 'lunch' | 'dinner';
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner'];

export type Category =
  | 'Vegetables'
  | 'Fruits'
  | 'Dairy & Eggs'
  | 'Meat & Fish'
  | 'Grains & Flours'
  | 'Dals & Pulses'
  | 'Spices & Masalas'
  | 'Oils & Ghee'
  | 'Bakery & Breakfast'
  | 'Snacks & Sweets'
  | 'Sauces & Pickles'
  | 'Beverages'
  | 'Bathroom & Personal care'
  | 'Household';

export const CATEGORIES: Category[] = [
  'Vegetables',
  'Fruits',
  'Dairy & Eggs',
  'Meat & Fish',
  'Grains & Flours',
  'Dals & Pulses',
  'Spices & Masalas',
  'Oils & Ghee',
  'Bakery & Breakfast',
  'Snacks & Sweets',
  'Sauces & Pickles',
  'Beverages',
  'Bathroom & Personal care',
  'Household',
];

// Where an item is normally bought: same-day quick commerce or the weekly order.
export type Bucket = 'quick' | 'weekly';

export interface Item {
  id: string;
  name: string;
  category: Category;
  packLabel: string; // what "Full" means, e.g. "1 kg", "500 ml", "1 dozen"
  bucket: Bucket;
  essential: boolean; // "never run out": reordered earlier
  shelfLifeDays: number | null; // null = keeps for months
  dailyUse: number; // fraction of a full stock used per day on its own (milk, bread); 0 = only meals use it
  // Pantry state. level is 0..1 as of levelAt; dailyUse drains it after that.
  level: number;
  levelAt: string; // ISO time the level was last written
  confirmedAt: string | null; // last time a person said how much there is
  purchasedAt: string | null;
  askedAt: string | null; // last time the app asked about it
}

export interface DishIngredient {
  itemId: string;
  use: number; // fraction of a full stock one household-sized meal uses
  optional?: boolean;
}

export type DishTag =
  | 'dal'
  | 'sabzi'
  | 'rice'
  | 'roti'
  | 'paneer'
  | 'egg'
  | 'chicken'
  | 'fish'
  | 'mutton'
  | 'light'
  | 'heavy'
  | 'quick'
  | 'special'
  | 'fasting'
  | 'south-indian'
  | 'chinese'
  | 'continental'
  | 'one-pot';

export const NONVEG_TAGS: DishTag[] = ['chicken', 'fish', 'mutton'];

export interface Dish {
  id: string;
  name: string;
  slots: Slot[];
  tags: DishTag[];
  cookMinutes: number;
  ingredients: DishIngredient[];
  active: boolean; // in rotation
  favorite: boolean;
}

export type MealKind = 'cooked' | 'out' | 'leftovers' | 'skipped';

export interface MealLog {
  id: string;
  date: string; // YYYY-MM-DD local
  slot: Slot;
  kind: MealKind;
  dishId: string | null;
  label: string; // dish name, or free text ("Pizza from Domino's")
  servings: number;
  qty: string; // optional amount for the cook, e.g. "12 rotis"
  createdAt: string;
}

export type ShopStatus = 'needed' | 'bought';

export interface ShoppingEntry {
  id: string;
  itemId: string | null;
  name: string;
  note: string;
  bucket: Bucket;
  status: ShopStatus;
  source: 'auto' | 'manual';
  createdAt: string;
  boughtAt: string | null;
}

export type PantryReason = 'meal' | 'purchase' | 'correction' | 'spoiled' | 'manual' | 'undo';

export interface PantryEvent {
  id: string;
  itemId: string;
  reason: PantryReason;
  before: number;
  after: number;
  mealId: string | null;
  createdAt: string;
}

export type Diet = 'veg' | 'egg' | 'nonveg';

// A routine item ticked off or moved to another day, for one week only.
export interface WeekMark {
  done?: boolean;
  to?: string; // YYYY-MM-DD it was moved to
}

export interface HouseholdSettings {
  people: number;
  diet: Diet;
  vegOnlyDays: number[]; // 0 = Sunday ... 6 = Saturday
  slots: Slot[];
  weeklyOrderDay: number; // 0..6
  cookAtHome: boolean;
  setupDone: boolean;
  weeklyChores?: string[]; // 7 entries, 0 = Sunday: what to do each day, repeating every week
  weekState?: Record<string, WeekMark>; // done / moved marks for routine items, keyed `${item}@${original date}`
  expenseCategories?: string[]; // custom list; defaults to DEFAULT_EXPENSE_CATEGORIES
  monthlyBudget?: number; // optional total budget per month, in rupees
  disabledModules?: ('food' | 'home' | 'plans' | 'money' | 'todos' | 'habits')[]; // tabs switched off in Settings
  todayOrder?: ('status' | 'meals' | 'todo' | 'habits')[]; // order of the Today blocks
  todayHidden?: ('status' | 'meals' | 'todo' | 'habits')[]; // Today blocks switched off
}

export interface Household {
  id: string;
  name: string;
  inviteCode: string;
  settings: HouseholdSettings;
}

export const DEFAULT_SETTINGS: HouseholdSettings = {
  people: 3,
  diet: 'veg',
  vegOnlyDays: [],
  slots: ['breakfast', 'lunch', 'dinner'],
  weeklyOrderDay: 6,
  cookAtHome: false,
  setupDone: false,
};

// ---------- home upkeep ----------

export type UpkeepCategory = 'home' | 'vehicle' | 'insurance' | 'health' | 'other';
export const UPKEEP_CATEGORIES: { value: UpkeepCategory; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'vehicle', label: 'Vehicles' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'health', label: 'Health' },
  { value: 'other', label: 'Other' },
];

// recurring: done every intervalDays (filter change, bedsheets).
// renewal: has an expiry date to renew before (insurance, PUC).
export interface UpkeepTask {
  id: string;
  name: string;
  category: UpkeepCategory;
  kind: 'recurring' | 'renewal';
  intervalDays: number | null;
  lastDone: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD, renewals only
  remindDays: number; // start reminding this many days before
  sortOrder?: number; // position in the priority list; unset = after the ordered ones, most frequent first
  weekdays?: number[]; // recurring only: days of the week it appears in the weekly routine, 0 = Sunday
  details: Record<string, string>; // policy number, provider, vehicle number...
  history: string[]; // dates it was done or renewed, newest first
  notes: string;
}

// ---------- plans and trips ----------

export interface PlanTask {
  id: string;
  text: string;
  due: string | null; // YYYY-MM-DD
  done: boolean;
}

export interface Plan {
  id: string;
  title: string;
  kind: 'trip' | 'event' | 'other' | 'holiday';
  destination: string;
  international: boolean;
  startDate: string;
  endDate: string;
  time?: string; // HH:MM, optional
  checklist: PlanTask[];
  notes: string;
  createdAt: string;
}

// ---------- money ----------

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Groceries',
  'Eating out',
  'Utilities',
  'Rent / EMI',
  'Transport & fuel',
  'Health',
  'School',
  'Household help',
  'Shopping',
  'Travel',
  'Other',
];

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number; // rupees
  category: string;
  note: string;
  paidBy: string;
  billId: string | null;
  source: 'manual' | 'shopping' | 'bill';
  createdAt: string;
  ownerId?: string; // who made it (set by the database; expenses are private unless shared)
}

export type BillFrequency = 'monthly' | 'quarterly' | 'yearly';

export interface Bill {
  id: string;
  name: string;
  category: string;
  amount: number; // usual amount
  frequency: BillFrequency;
  nextDue: string; // YYYY-MM-DD
  remindDays: number;
  lastPaid: string | null;
  active: boolean;
  notes: string;
}

// ---------- household help ----------

export type LeaveKind = 'full' | 'half';

export interface StaffAdvance {
  id: string;
  date: string;
  amount: number;
  note: string;
  settledMonth: string | null; // YYYY-MM whose salary it was taken out of
}

export interface StaffPayment {
  month: string; // YYYY-MM
  amount: number;
  date: string;
  expenseId: string | null;
}

export interface Staff {
  id: string;
  name: string;
  role: string; // cook, cleaning, driver, nanny...
  monthlySalary: number;
  paidLeaves: number; // leave days a month that are not deducted
  weeklyOff: number[]; // 0 = Sunday
  phone: string;
  notes: string;
  active: boolean;
  startDate: string | null;
  leaves: Record<string, LeaveKind>; // only the days off are marked
  advances: StaffAdvance[];
  payments: StaffPayment[];
  createdAt: string;
}

// ---------- documents & warranties ----------

export type DocCategory = 'id' | 'home' | 'vehicle' | 'appliance' | 'insurance' | 'medical' | 'finance' | 'other';
export const DOC_CATEGORIES: { value: DocCategory; label: string }[] = [
  { value: 'appliance', label: 'Warranties' },
  { value: 'id', label: 'ID' },
  { value: 'home', label: 'Home' },
  { value: 'vehicle', label: 'Vehicle' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'medical', label: 'Medical' },
  { value: 'finance', label: 'Finance' },
  { value: 'other', label: 'Other' },
];

export interface DocFileMeta {
  id: string;
  name: string;
  mime: string;
  size: number; // bytes of the stored file
}

export interface HomeDoc {
  id: string;
  title: string;
  category: DocCategory;
  number: string; // policy, serial or document number
  expiryDate: string | null; // warranty end, renewal or expiry
  remindDays: number;
  notes: string;
  files: DocFileMeta[];
  createdAt: string;
}

// ---------- to-do ----------

export interface Todo {
  id: string;
  title: string;
  dueDate: string | null; // YYYY-MM-DD, optional
  done: boolean;
  doneOn: string | null;
  notes: string;
  createdAt: string;
  ownerId?: string | null; // who made it; none = an older household to-do everyone shares
  shared?: boolean; // the owner shares it with the household (others can see and tick it)
  project?: string; // optional group, e.g. "Ramsontech"
}

// ---------- habits ----------

// Anything the home wants to do regularly: a tick a day ("Work out") or a number
// a day ("Drink water", 8 glasses). Shared by the household.
export type HabitKind = 'check' | 'count';
export type HabitSchedule = 'daily' | 'days' | 'weekly';

export interface Habit {
  id: string;
  name: string;
  emoji: string;
  kind: HabitKind;
  target: number; // per day: 1 for a tick, e.g. 8 glasses
  unit: string; // glasses, pages, minutes...
  step: number; // added by one quick tap
  schedule: HabitSchedule;
  days: number[]; // 0 = Sunday, when schedule = 'days'
  perWeek: number; // when schedule = 'weekly'
  reminderHours: number[]; // local hours (0-23) for a phone nudge
  archived: boolean;
  notes: string;
  sortOrder: number; // position the owner dragged it to (lower first)
  createdAt: string;
}

// One tap or entry. A day's progress is the sum of its logs.
export interface HabitLog {
  id: string;
  habitId: string;
  date: string; // YYYY-MM-DD
  amount: number;
  note: string; // e.g. "Squat 80 kg x 5, new PR"
  createdAt: string;
}

// A member of the home, for sharing expenses.
export interface Person {
  id: string;
  name: string;
  shared: boolean; // shares their expenses with the home
}

export interface AppData {
  household: Household;
  items: Item[];
  dishes: Dish[];
  meals: MealLog[];
  shopping: ShoppingEntry[];
  events: PantryEvent[];
  upkeep: UpkeepTask[];
  plans: Plan[];
  expenses: Expense[];
  bills: Bill[];
  staff: Staff[];
  docs: HomeDoc[];
  todos: Todo[];
  habits: Habit[];
  habitLogs: HabitLog[];
  sharedExpenses?: Expense[]; // other members' expenses they chose to share (read only)
  people?: Person[];
  me?: string; // my account id
}
