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
create view life.open_change with (security_invoker = true, security_barrier = true) as
  select e.tenant_id, e.proposal_id, e.revision_no, e.item_no, e.effect_id, e.external_target_id, e.attempt_no, e.writeback_kind, e.state, e.attempted_action, e.recorded_at
  from life.effect e join life.proposal p on p.tenant_id = e.tenant_id and p.proposal_id = e.proposal_id and p.state = 'approved'
  where e.ended_at is null and e.state <> 'verified' and not exists (select 1 from life.effect n where n.tenant_id = e.tenant_id and n.proposal_id = e.proposal_id
    and n.revision_no = e.revision_no and n.item_no = e.item_no and n.attempt_no > e.attempt_no);
grant select on life.open_change to aidar_app;
