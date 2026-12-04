-- "N times a week" is a minimum: the widget shows weekly habits every day of the week,
-- also after the week's goal is met, so extra sessions can be ticked.
create or replace function hm_habits_today(p_hid uuid, p_day date)
returns jsonb
language sql
stable
set search_path = public
as $$
  with d as (select p_day as day, extract(dow from p_day)::int as dow, (p_day - (extract(isodow from p_day)::int - 1)) as week_start),
  h as (
    select hb.*,
      coalesce((select sum(l.amount) from hm_habit_logs l where l.habit_id = hb.id and l.date = d.day), 0) as amount,
      (select count(*) from (select l.date from hm_habit_logs l where l.habit_id = hb.id and l.date >= d.week_start and l.date < d.day
                              group by l.date having sum(l.amount) >= hb.target) x) as week_before
    from hm_habits hb, d
    where hb.household_id = p_hid and not hb.archived
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'name', h.name, 'emoji', h.emoji, 'kind', h.kind, 'amount', h.amount, 'target', h.target,
      'unit', h.unit, 'step', h.step, 'done', h.amount >= h.target,
      'schedule', h.schedule, 'per_week', h.per_week, 'week_done', h.week_before + case when h.amount >= h.target then 1 else 0 end)
    order by h.sort_order, h.created_at), '[]'::jsonb)
  from h, d
  where h.schedule in ('daily', 'weekly')
     or (h.schedule = 'days' and h.days @> to_jsonb(d.dow));
$$;
