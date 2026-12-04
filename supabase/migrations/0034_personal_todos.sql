-- To-dos are personal (owner_id) and can be shared with the household (shared), with an
-- optional project ("Ramsontech", "Home"...). Older to-dos have no owner: they stay household
-- to-dos everyone sees and edits. Homie gets hm_homie_get (one row, for edits) and ids in lookups.

alter table hm_todos add column if not exists owner_id uuid references hm_accounts(id);
alter table hm_todos add column if not exists shared boolean not null default false;
alter table hm_todos add column if not exists project text not null default '';
update hm_todos set shared = true where owner_id is null and not shared;

-- Visible to an account: household to-dos (no owner), its own, and ones shared with the household.
-- Members can edit and tick shared ones; only the owner changes sharing. Making a household
-- to-do private makes it the editor's own.
create or replace function hm_upsert(p_token text, p_table text, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hid uuid := hm_household_for(p_token);
  v_acc uuid := hm_account_for(p_token);
  v_owned boolean := p_table in ('hm_expenses', 'hm_todos');
  v_cols text;
  v_set text;
  v_extra jsonb;
  v_guard text := '';
begin
  if v_hid is null then raise exception 'Please sign in again'; end if;
  if not exists (select 1 from hm_data_tables where name = p_table) then
    raise exception 'Unknown table %', p_table;
  end if;
  if coalesce(jsonb_array_length(p_rows), 0) = 0 then return; end if;
  v_extra := jsonb_build_object('household_id', v_hid);
  if v_owned then v_extra := v_extra || jsonb_build_object('owner_id', v_acc); end if;
  if p_table = 'hm_expenses' then
    v_guard := ' and hm_expenses.owner_id = $3';
  elsif p_table = 'hm_todos' then
    v_guard := ' and (hm_todos.owner_id is null or hm_todos.owner_id = $3 or hm_todos.shared)';
  end if;
  select string_agg(quote_ident(column_name), ', '),
         string_agg(format('%1$I = excluded.%1$I', column_name), ', ')
           filter (where column_name not in ('id', 'household_id')
                     and not (v_owned and column_name = 'owner_id')
                     and not (p_table = 'hm_todos' and column_name = 'shared'))
    into v_cols, v_set
  from information_schema.columns
  where table_schema = 'public' and table_name = p_table
    and (column_name = 'household_id' or (p_rows -> 0) ? column_name or (v_owned and column_name = 'owner_id'));
  if p_table = 'hm_todos' and (p_rows -> 0) ? 'shared' then
    v_set := concat_ws(', ', v_set,
      'owner_id = case when hm_todos.owner_id is null and not excluded.shared then $3 else hm_todos.owner_id end',
      'shared = case when hm_todos.owner_id is null or hm_todos.owner_id = $3 then excluded.shared else hm_todos.shared end');
  end if;

  execute format(
    'insert into %1$I (%2$s)
       select %2$s from jsonb_populate_recordset(null::%1$I,
         (select jsonb_agg(r || $4) from jsonb_array_elements($2) r))
     on conflict (id) do update set %3$s where %1$I.household_id = $1%4$s',
    p_table, v_cols, v_set, v_guard
  ) using v_hid, p_rows, v_acc, v_extra;
end;
$$;

create or replace function hm_load(p_token text)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_hid uuid;
  v_acc uuid := hm_account_for(p_token);
begin
  if v_acc is null then raise exception 'Please sign in again'; end if;
  v_hid := hm_household_for(p_token);
  if v_hid is null then return null; end if;
  return jsonb_build_object(
    'household', (select to_jsonb(h) from hm_households h where h.id = v_hid),
    'items', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from hm_items t where t.household_id = v_hid), '[]'::jsonb),
    'dishes', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from hm_dishes t where t.household_id = v_hid), '[]'::jsonb),
    'meals', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from hm_meals t where t.household_id = v_hid), '[]'::jsonb),
    'shopping', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from hm_shopping t where t.household_id = v_hid), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from hm_pantry_events t
                        where t.household_id = v_hid and t.created_at > now() - interval '60 days'), '[]'::jsonb),
    'upkeep', coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from hm_upkeep t where t.household_id = v_hid), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(to_jsonb(t) order by t.start_date) from hm_plans t where t.household_id = v_hid), '[]'::jsonb),
    'expenses', coalesce((select jsonb_agg(to_jsonb(t) order by t.date, t.created_at) from hm_expenses t
                          where t.household_id = v_hid and t.owner_id = v_acc and t.date > current_date - 400), '[]'::jsonb),
    'shared_expenses', coalesce((select jsonb_agg(to_jsonb(t) order by t.date, t.created_at) from hm_expenses t
                          where t.household_id = v_hid and t.owner_id <> v_acc and t.date > current_date - 400
                            and exists (select 1 from hm_expense_sharing s where s.account_id = t.owner_id and s.household_id = v_hid and s.shared)), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', m.account_id, 'name', a.username, 'shared', coalesce(s.shared, false)) order by m.joined_at)
                        from hm_household_members m join hm_accounts a on a.id = m.account_id
                        left join hm_expense_sharing s on s.account_id = m.account_id
                        where m.household_id = v_hid), '[]'::jsonb),
    'me', v_acc,
    'bills', coalesce((select jsonb_agg(to_jsonb(t) order by t.next_due) from hm_bills t where t.household_id = v_hid), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from hm_staff t where t.household_id = v_hid), '[]'::jsonb),
    'docs', coalesce((select jsonb_agg(to_jsonb(t) order by t.title) from hm_docs t where t.household_id = v_hid), '[]'::jsonb),
    'todos', coalesce((select jsonb_agg(to_jsonb(t) order by t.due_date nulls last, t.created_at) from hm_todos t
                       where t.household_id = v_hid and (t.owner_id is null or t.owner_id = v_acc or t.shared)
                         and (not t.done or t.done_on > current_date - 30)), '[]'::jsonb),
    'habits', coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at) from hm_habits t where t.household_id = v_hid), '[]'::jsonb),
    'habit_logs', coalesce((select jsonb_agg(to_jsonb(t) order by t.date, t.created_at) from hm_habit_logs t
                            where t.household_id = v_hid and t.date > current_date - 400), '[]'::jsonb)
  );
end;
$$;

create or replace function hm_version(p_token text)
returns text
language sql
stable security definer
set search_path = public
as $$
  with h as (select hm_household_for(p_token) as id, hm_account_for(p_token) as acc)
  select concat_ws('|',
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_items, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_dishes, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(created_at)::text, '') from hm_meals, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(coalesce(bought_at, created_at))::text, '') from hm_shopping, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_upkeep, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_plans, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(e.updated_at)::text, '') from hm_expenses e, h where e.household_id = h.id
       and (e.owner_id = h.acc or exists (select 1 from hm_expense_sharing s where s.account_id = e.owner_id and s.shared))),
    (select coalesce(string_agg(s.account_id::text || s.shared::text, ',' order by s.account_id), '') from hm_expense_sharing s, h where s.household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_bills, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_staff, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_docs, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(t.updated_at)::text, '') from hm_todos t, h where t.household_id = h.id
       and (t.owner_id is null or t.owner_id = h.acc or t.shared)),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_habits, h where household_id = h.id),
    (select count(*) || ':' || coalesce(max(updated_at)::text, '') from hm_habit_logs, h where household_id = h.id),
    (select settings::text from hm_households, h where hm_households.id = h.id));
$$;

create or replace function hm_private.homie_context(p_acc uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_local timestamp := (now() at time zone 'utc') + make_interval(mins => hm_private.homie_tz(p_acc));
  v_today date := v_local::date;
  v_hid uuid := (select household_id from hm_household_members where account_id = p_acc order by joined_at limit 1);
begin
  return jsonb_build_object(
    'now', to_char(v_local, 'YYYY-MM-DD"T"HH24:MI'),
    'weekday', trim(to_char(v_local, 'Day')),
    'username', (select username from hm_accounts where id = p_acc),
    'settings', coalesce((select settings from hm_homie_settings where account_id = p_acc), '{}'::jsonb),
    'items', hm_private.homie_items(p_acc),
    'chat', hm_private.homie_chat(p_acc, 20),
    'workouts', hm_private.homie_workouts(p_acc, v_today - 28, v_today),
    'home', case when v_hid is null then null else jsonb_build_object(
      'habits', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', h.id, 'name', h.name, 'kind', h.kind, 'target', h.target, 'unit', h.unit,
          'schedule', h.schedule, 'days', h.days, 'perWeek', h.per_week,
          'today', coalesce((select sum(l.amount) from hm_habit_logs l where l.habit_id = h.id and l.date = v_today), 0),
          'daysDoneLast7', (select count(distinct l.date) from hm_habit_logs l where l.habit_id = h.id and l.date > v_today - 7),
          'lastNote', (select l.note from hm_habit_logs l where l.habit_id = h.id and l.note <> '' order by l.date desc, l.created_at desc limit 1)
        ) order by h.sort_order), '[]'::jsonb)
        from hm_habits h where h.household_id = v_hid and not h.archived),
      'todos', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'due', t.due_date, 'project', t.project,
          'who', case when t.owner_id is null then 'household' when t.owner_id = p_acc then (case when t.shared then 'mine, shared' else 'mine' end)
                      else coalesce((select username from hm_accounts where id = t.owner_id), 'family') end) order by t.due_date nulls last), '[]'::jsonb)
        from (select * from hm_todos where household_id = v_hid and not done and (owner_id is null or owner_id = p_acc or shared)
              order by due_date nulls last limit 40) t),
      'billsDue', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'amount', b.amount, 'due', b.next_due) order by b.next_due), '[]'::jsonb)
        from hm_bills b where b.household_id = v_hid and b.active and b.next_due <= v_today + 10),
      'plans', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'kind', p.kind, 'destination', p.destination,
          'start', p.start_date, 'end', p.end_date, 'time', p.time) order by p.start_date), '[]'::jsonb)
        from hm_plans p where p.household_id = v_hid and p.end_date >= v_today and p.start_date <= v_today + 120),
      'myExpensesThisMonth', (select coalesce(sum(amount), 0) from hm_expenses
        where household_id = v_hid and owner_id = p_acc and date >= date_trunc('month', v_today)::date)
    ) end
  );
end $$;

create or replace function hm_homie_lookup(p_token text, p_what text, p_from date, p_to date, p_search text)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_acc uuid := hm_private.homie_acc(p_token);
  v_hid uuid := (select household_id from hm_household_members where account_id = v_acc order by joined_at limit 1);
  v_today date := ((now() at time zone 'utc') + make_interval(mins => hm_private.homie_tz(v_acc)))::date;
  v_q text := '%' || coalesce(nullif(trim(p_search), ''), '') || '%';
begin
  if v_hid is null then return '[]'::jsonb; end if;
  if p_what = 'plans' then
    return (select coalesce(jsonb_agg(to_jsonb(p) - 'household_id' - 'updated_at' order by p.start_date), '[]'::jsonb) from (
      select * from hm_plans where household_id = v_hid and title ilike v_q
        and end_date >= coalesce(p_from, v_today - 30) and start_date <= coalesce(p_to, v_today + 730)
      order by start_date limit 60) p);
  elsif p_what = 'todos' then
    return (select coalesce(jsonb_agg(to_jsonb(t) - 'household_id' - 'updated_at' - 'owner_id'
        || jsonb_build_object('who', case when t.owner_id is null then 'household' when t.owner_id = v_acc then 'mine'
                                          else coalesce((select username from hm_accounts where id = t.owner_id), 'family') end)
        order by t.done, t.due_date nulls last), '[]'::jsonb) from (
      select * from hm_todos where household_id = v_hid and (owner_id is null or owner_id = v_acc or shared)
        and (title ilike v_q or project ilike v_q or notes ilike v_q)
        and (not done or done_on >= coalesce(p_from, v_today - 14))
      order by done, due_date nulls last limit 150) t);
  elsif p_what = 'upkeep' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'category', u.category, 'kind', u.kind,
        'everyDays', u.interval_days, 'lastDone', u.last_done, 'dueDate', u.due_date, 'notes', u.notes) order by u.name), '[]'::jsonb)
      from hm_upkeep u where u.household_id = v_hid and u.name ilike v_q);
  elsif p_what = 'bills' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'category', b.category, 'amount', b.amount,
        'frequency', b.frequency, 'nextDue', b.next_due, 'lastPaid', b.last_paid, 'active', b.active, 'notes', b.notes) order by b.next_due), '[]'::jsonb)
      from hm_bills b where b.household_id = v_hid and b.name ilike v_q);
  elsif p_what = 'documents' then
    return (select coalesce(jsonb_agg(jsonb_build_object('title', d.title, 'category', d.category, 'expiry', d.expiry_date) order by d.expiry_date nulls last), '[]'::jsonb)
      from hm_docs d where d.household_id = v_hid and d.title ilike v_q);
  elsif p_what = 'habit_logs' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'date', l.date, 'habit', h.name, 'amount', l.amount, 'note', l.note) order by l.date desc, l.created_at desc), '[]'::jsonb)
      from (select * from hm_habit_logs where household_id = v_hid
              and date between coalesce(p_from, v_today - 30) and coalesce(p_to, v_today)
            order by date desc limit 400) l
      join hm_habits h on h.id = l.habit_id
      where h.name ilike v_q or l.note ilike v_q);
  elsif p_what = 'expenses' then
    return (with e as (
        select * from hm_expenses where household_id = v_hid and owner_id = v_acc
          and date between coalesce(p_from, date_trunc('month', v_today)::date) and coalesce(p_to, v_today)
          and (category ilike v_q or note ilike v_q))
      select jsonb_build_object(
        'total', (select coalesce(sum(amount), 0) from e),
        'byCategory', (select coalesce(jsonb_object_agg(category, s), '{}'::jsonb) from (select category, sum(amount) s from e group by category) c),
        'items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'date', x.date, 'amount', x.amount, 'category', x.category, 'note', left(x.note, 120)) order by x.date desc), '[]'::jsonb)
                  from (select * from e order by date desc limit 150) x)));
  elsif p_what = 'my_history' then
    return (select coalesce(jsonb_agg(to_jsonb(i) - 'account_id' order by i.created_at desc), '[]'::jsonb) from (
      select * from hm_homie_items where account_id = v_acc and not forgotten and text ilike v_q
      order by created_at desc limit 200) i);
  end if;
  raise exception 'Unknown lookup %', p_what;
end $$;

-- One row Homie may edit, in full (snake_case, no household_id), or null when it is not
-- theirs to see. The edit is then saved with hm_upsert, so the same guards apply.
create or replace function hm_homie_get(p_token text, p_table text, p_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
declare
  v_acc uuid := hm_private.homie_acc(p_token);
  v_hid uuid := (select household_id from hm_household_members where account_id = v_acc order by joined_at limit 1);
  v_row jsonb;
begin
  if v_hid is null then return null; end if;
  if p_table not in ('hm_todos', 'hm_plans', 'hm_expenses', 'hm_upkeep', 'hm_bills', 'hm_habit_logs') then
    raise exception 'Unknown table %', p_table;
  end if;
  execute format('select to_jsonb(t) - ''household_id'' - ''updated_at'' from %I t where t.household_id = $1 and t.id = $2%s', p_table,
    case p_table when 'hm_expenses' then ' and t.owner_id = $3'
                 when 'hm_todos' then ' and (t.owner_id is null or t.owner_id = $3 or t.shared)' else '' end)
    into v_row using v_hid, p_id, v_acc;
  return v_row;
end $$;
