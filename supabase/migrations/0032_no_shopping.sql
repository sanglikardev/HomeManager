-- Shopping list and pantry were removed from the app (owner feedback, 2026-12-01).
-- The hm_shopping / hm_items rows stay; they just stop appearing in the morning
-- summary and in Homie's context.

create or replace function public.hm_push_digest_parts(p_hid uuid, p_today date)
returns jsonb language sql stable set search_path to 'public' as $function$
  with
  bills as (select name from hm_bills where household_id = p_hid and active and next_due - remind_days <= p_today),
  upkeep as (
    select name from (
      select name, remind_days, case when kind = 'renewal' then due_date else last_done + interval_days end as due
      from hm_upkeep where household_id = p_hid) u
    where due is not null and due - remind_days <= p_today),
  docs as (
    select title from hm_docs where household_id = p_hid and expiry_date is not null
      and expiry_date - remind_days <= p_today
      and (expiry_date >= p_today or (category <> 'appliance' and expiry_date >= p_today - 60))),
  tasks as (
    select t->>'text' as text from hm_plans p, jsonb_array_elements(p.checklist) t
    where p.household_id = p_hid and not coalesce((t->>'done')::boolean, false)
      and nullif(t->>'due', '') is not null and (t->>'due')::date <= p_today),
  off as (
    select name from hm_staff where household_id = p_hid and active
      and (leaves ? p_today::text or weekly_off @> to_jsonb(extract(dow from p_today)::int))),
  parts(ord, screen, text) as (
    select 1, 'money', (select case count(*) when 0 then null when 1 then max(name) || ' bill due' else count(*) || ' bills due' end from bills)
    union all select 2, 'upkeep', (select case count(*) when 0 then null when 1 then max(name) || ' due' else count(*) || ' upkeep tasks due' end from upkeep)
    union all select 3, 'docs', (select case count(*) when 0 then null when 1 then max(title) || ' expiring' else count(*) || ' documents expiring' end from docs)
    union all select 4, 'plans', (select case count(*) when 0 then null when 1 then max(text) else count(*) || ' plan tasks' end from tasks)
    union all select 5, 'help', (select case count(*) when 0 then null else string_agg(name, ', ') || ' off today' end from off)
  )
  select coalesce(jsonb_agg(jsonb_build_object('screen', screen, 'text', text) order by ord) filter (where text is not null), '[]'::jsonb) from parts;
$function$;

-- Homie context: same as 0029 without the 'shopping' key.
do $$
declare d text := pg_get_functiondef('hm_private.homie_context'::regproc);
begin
  d := replace(d, E'      ''shopping'', (select coalesce(jsonb_agg(s.name), ''[]''::jsonb)\n        from (select name from hm_shopping where household_id = v_hid and status = ''needed'' order by created_at limit 50) s),\n', '');
  if position('hm_shopping' in d) > 0 then raise exception 'shopping block not found'; end if;
  execute d;
end $$;
