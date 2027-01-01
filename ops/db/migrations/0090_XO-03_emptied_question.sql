-- XO-03, review of PR 24, delivery 5, MF-1. A person answers the question about an emptied calendar for the entries that the page
-- counted. A later reading changes the same open line, so that line gets a new version when other entries would end. An answer
-- about the earlier reading is then STALE_VERSION and ends nothing.

set local role aidar_ddl;

do $$
declare
  c_was constant text := $t$jsonb_build_object('would_end', v_left)$t$;
  v_text text := pg_get_functiondef('life.settle_gone(source.coverage, boolean)'::regprocedure);
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'life.settle_gone has another text than expected'; end if;
  -- Which entries, and not only how many: another reading can miss as many others.
  execute replace(v_text, c_was, $t$jsonb_build_object('would_end', v_left, 'which', (select md5(string_agg(y.external_target_id::text, ',' order by y.external_target_id))
      from life.external_target y where y.target_ref = v.connection_id::text and y.purpose = 'calendar' and y.state = 'active' and y.gone_at is not null))$t$);
end $$;

-- As in 0035, with the first branch new.
create or replace function ops.guard_exception() returns trigger language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  if new.kind = 'calendar_emptied' and old.state = 'open' and new.state = 'open' and old.detail ? 'would_end'
      and (new.detail -> 'would_end', new.detail -> 'which') is distinct from (old.detail -> 'would_end', old.detail -> 'which') then
    new.row_version := old.row_version + 1;
  end if;
  if (new.state, new.closed_reason, new.closed_note) is not distinct from (old.state, old.closed_reason, old.closed_note) then
    return new;
  end if;
  new.row_version := old.row_version + 1;
  if new.state = old.state then
    if old.closed_by is null or old.closed_reason in ('filed', 'replaced') then
      raise exception 'this line was not closed by a person' using errcode = '23514';
    elsif access.ctx_kind() is distinct from 'user' then
      raise exception 'only a person gives another reason' using errcode = '42501';
    end if;
  elsif new.kind = 'marked_urgent_unplaced' then
    if new.state = 'open' then
      raise exception 'a closed line is not opened again' using errcode = '23514';
    elsif access.ctx_kind() <> 'user' and new.closed_reason not in ('filed', 'replaced') then
      raise exception 'only a person closes this line' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
