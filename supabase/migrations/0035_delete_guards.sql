-- hm_delete: expenses only by their owner; to-dos only by their owner (or anyone for
-- household to-dos without an owner). Shared to-dos can be ticked by others, not deleted.
create or replace function hm_delete(p_token text, p_table text, p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hid uuid := hm_household_for(p_token);
begin
  if v_hid is null then raise exception 'Please sign in again'; end if;
  if not exists (select 1 from hm_data_tables where name = p_table) then
    raise exception 'Unknown table %', p_table;
  end if;
  execute format('delete from %I where household_id = $1 and id = any($2)%s', p_table,
    case p_table when 'hm_expenses' then ' and owner_id = $3'
                 when 'hm_todos' then ' and (owner_id is null or owner_id = $3)' else '' end)
    using v_hid, p_ids, hm_account_for(p_token);
end;
$$;
