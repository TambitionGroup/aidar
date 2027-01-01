-- Only on this local branch: life.keep_marked as part A of PA-02 will bring it. Removed when that migration joins.
set local role aidar_ddl;
create function life.keep_marked(p_table regclass, p_record uuid, p_receipt uuid, p_operation text) returns integer
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare v_no integer;
begin
  if p_table = 'life.obligation'::regclass then
    update life.obligation o set row_version = o.row_version + 1 where o.obligation_id = p_record returning o.row_version into strict v_no;
    perform life.keep_item(p_record, 'classified', null, null, p_receipt);
  else
    update life.event e set row_version = e.row_version + 1 where e.event_id = p_record returning e.row_version into strict v_no;
    insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
      select v.tenant_id, v.event_id, v_no, v.title, v.state, v.starts_at, v.ends_at, v.source_zone, v.due_on, v.next_reminder_on, v.fields, 'event.classified', access.ctx_actor(), access.ctx_kind(), p_receipt
      from life.event_version v where v.event_id = p_record and v.version_no = v_no - 1;
  end if;
  perform ops.audit(p_operation, case when p_table = 'life.obligation'::regclass then 'deadline' else 'event' end, p_record, 'committed', null);
  return v_no;
end $$;
grant execute on function life.keep_marked(regclass, uuid, uuid, text) to aidar_app;
