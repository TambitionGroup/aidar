-- Finding N10 of the slice review: the neutral title of a marked event follows its kind. Only a calendar entry is an
-- appointment. A policy renewal, or any other event, from a source of somebody's health is a follow-up.

set local role aidar_ddl;

create function life.neutral_title(p_event uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('neutral_key', case e.kind when 'calendar_entry' then 'title.health_appointment'
                                                       else 'title.health_follow_up' end)
  from life.event e where e.event_id = p_event
$$;
grant execute on function life.neutral_title(uuid) to aidar_app;

-- Three readers named the title themselves. Only that expression changes, in the definition that the database holds, so
-- that no other change of these functions is taken back. A definition without exactly one such place stops the migration.
do $$
declare
  r record;
  v_text text;
begin
  for r in select * from (values
      ('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$'{"neutral_key": "title.health_appointment"}'$q$, 'life.neutral_title(p_id)'),
      ('life.event_detail(uuid, timestamptz, text)', $q$'{"neutral_key": "title.health_appointment"}'::jsonb$q$, 'life.neutral_title(e.event_id)'),
      ('life.next_appointment(timestamptz, text, jsonb)', $q$'{"neutral_key": "title.health_appointment"}'::jsonb$q$, 'life.neutral_title(t.event_id)')) x (name, was, becomes)
  loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if array_length(string_to_array(v_text, r.was), 1) <> 2 then raise exception '%: the title is not in one place', r.name; end if;
    execute replace(v_text, r.was, r.becomes);
  end loop;
end $$;
