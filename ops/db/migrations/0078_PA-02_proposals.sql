-- PA-02 part C: where a proposal stands. Which attempt counts, what each change of an approved revision came to, and the
-- counts of Home that follow from it (Data Design 09, Proposals, revisions and lists; Ending a change). BRD ACT-04, ACT-06,
-- ACT-09 to ACT-11.

create function ops.swap_text(p_function regprocedure, p_was text, p_now text, p_places integer default 1) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if (length(v_text) - length(replace(v_text, p_was, ''))) / length(p_was) <> p_places then raise exception '% does not hold this text % times: %', p_function, p_places, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Columns
------------------------------------------------------------------------------------------------------------------------

-- The client through which a person said something. Null for a statement that they made in Aidar itself.
alter table source.evidence no force row level security;
alter table access.client_grant no force row level security;
alter table source.evidence add column reported_through uuid,
  add constraint evidence_reported_through check (reported_through is null or kind = 'user_statement'),
  add foreign key (tenant_id, reported_through) references access.client_grant (tenant_id, client_grant_id);
create index evidence_reported_through on source.evidence (tenant_id, reported_through) where reported_through is not null;
select ops.open_columns('source.evidence', '{reported_through}');
select ops.open_to_closure('source.evidence');
alter table source.evidence force row level security;
alter table access.client_grant force row level security;
update ops.export_object set marker_path = jsonb_set(marker_path, '{not,reported_through}', '"the client that reported it"') where table_name = 'source.evidence'::regclass;

-- What an entry is, and why one waits although the switch of its kind is on.
alter table life.proposal add column entry_type text check (entry_type ~ '^[a-z_]{1,64}$'),
  add column waits_because text check (waits_because in ('changes_record', 'similar', 'differs', 'health', 'amount', 'completion_rule_or_calendar', 'repeats', 'missing_field', 'not_covered')),
  add constraint proposal_entry_type check (kind = 'entry' or entry_type is null and waits_because is null);
select ops.open_columns('life.proposal', '{entry_type, waits_because}');

-- The persons of the marker under which the text of a revision was made. An approval after another marking would send words to
-- a provider that were written before it.
alter table life.proposal_revision add column made_under uuid[];
alter table life.proposal no force row level security;
alter table life.proposal_revision no force row level security;
update life.proposal_revision r set made_under = ops.marker_key(p.health_subject_id, p.health_also) from life.proposal p where p.tenant_id = r.tenant_id and p.proposal_id = r.proposal_id;
alter table life.proposal force row level security;
alter table life.proposal_revision force row level security;
alter table life.proposal_revision alter column made_under set not null;
update ops.export_object set marker_path = marker_path || '{"not": {"made_under": "the persons of the marker when the words were written"}}' where table_name = 'life.proposal_revision'::regclass;
select ops.open_columns('life.proposal_revision', '{made_under}');
create function life.keep_made_under() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  new.made_under := coalesce((select ops.marker_key(p.health_subject_id, p.health_also) from life.proposal p where p.tenant_id = new.tenant_id and p.proposal_id = new.proposal_id), '{}');
  return new;
end $$;
grant execute on function life.keep_made_under() to aidar_app;
create trigger made_under before insert on life.proposal_revision for each row execute function life.keep_made_under();

-- False: the operator found the intended state at the provider before it wrote anything.
alter table life.effect add column wrote boolean;
select ops.open_columns('life.effect', '{wrote}');
grant update (wrote) on life.effect to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The changes of the approved revision
------------------------------------------------------------------------------------------------------------------------

-- The revision that a person approved last. A correction that waits leaves it as it is.
create function life.approved_revision(p_proposal uuid) returns integer
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select d.revision_no from life.proposal_decision d where d.proposal_id = p_proposal and d.decision = 'approve' order by d.decision_no desc limit 1
$$;

-- One row for each change: a single one has item_no 0, a list has one for each item. Its latest attempt with the latest check,
-- and what the change came to, tested from the top.
create view life.approved_change with (security_invoker = true) as
select c.tenant_id, c.proposal_id, c.revision_no, c.item_no, c.effect_id, c.external_target_id, c.attempt_no, c.writeback_kind, c.state, c.error_class, c.wrote, c.attempted_action,
  c.provider_readback, c.recorded_at, c.since, c.ended_at, c.ended_as, c.ended_decision_no, c.late_open, k.check_no, k.asked_at, k.checked_at, k.outcome, k.readback as check_readback,
  case when c.late_open then 'written_late' when c.ended_as = 'moved' then 'needs_approval' when c.ended_as is not null then c.ended_as
    when c.state = 'verified' then case when c.wrote is false then 'already_done' else 'written' end
    when c.state in ('hold', 'failed') then 'blocked' when c.state = 'uncertain' then 'outcome_unknown' else 'waiting' end as result
from (
  select f.*, row_number() over (partition by f.tenant_id, f.proposal_id, f.item_no order by f.attempt_no desc, f.effect_id) as newest,
    min(f.recorded_at) over (partition by f.tenant_id, f.proposal_id, f.item_no) as since
  from life.effect f where f.proposal_id is not null and f.revision_no = (select d.revision_no from life.proposal_decision d
    where d.tenant_id = f.tenant_id and d.proposal_id = f.proposal_id and d.decision = 'approve' order by d.decision_no desc limit 1)) c
left join lateral (select x.check_no, x.asked_at, x.checked_at, x.outcome, x.readback from life.effect_check x
  where x.tenant_id = c.tenant_id and x.effect_id = c.effect_id order by x.check_no desc limit 1) k on true
where c.newest = 1;

-- What no provider has confirmed yet and nobody has ended. An attempt without a proposal is a change by itself.
create or replace view life.open_change with (security_invoker = true) as
select c.tenant_id, c.proposal_id, c.revision_no, c.item_no, c.effect_id, c.external_target_id, c.attempt_no, c.writeback_kind, c.state, c.attempted_action, c.recorded_at, c.since
from life.approved_change c where c.ended_at is null and c.state <> 'verified'
union all
select f.tenant_id, f.proposal_id, f.revision_no, f.item_no, f.effect_id, f.external_target_id, f.attempt_no, f.writeback_kind, f.state, f.attempted_action, f.recorded_at, f.recorded_at
from life.effect f where f.proposal_id is null and f.ended_at is null and f.state <> 'verified';
grant select on life.approved_change to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Who would write it
------------------------------------------------------------------------------------------------------------------------

-- Why no client of this account would get a change for these persons now, or null. XO-05 adds the calendar or the task list.
grant create on schema access to aidar_ctx;
set local role aidar_ctx;
create function access.effect_writer_missing(p_persons uuid[]) returns text
language sql stable security definer set search_path = pg_catalog, access, pg_temp as $$
  select case when w.client_grant_id is null then 'no_writer' when g.client_grant_id is null or g.revoked_at is not null or not 'aidar.effects' = any (g.scopes) then 'client_paused'
    when not (p_persons <@ coalesce(g.health_read_subject_ids, '{}') and p_persons <@ coalesce(g.health_write_subject_ids, '{}')) then 'no_health_right' end
  from (select 1) one
  left join access.writer_role w on w.tenant_id = access.ctx_tenant() and w.account_id = access.ctx_actor() and w.function = 'effects'
  left join access.client_grant g on g.tenant_id = w.tenant_id and g.client_grant_id = w.client_grant_id
$$;
revoke execute on function access.effect_writer_missing(uuid[]) from public;
grant execute on function access.effect_writer_missing(uuid[]) to aidar_app;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

------------------------------------------------------------------------------------------------------------------------
-- The stage of a proposal
------------------------------------------------------------------------------------------------------------------------

-- Its sources are gone and no person ever approved it, so nobody gets its words (section 08, folder rule 16).
create function life.proposal_hidden(p life.proposal) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select not exists (select 1 from life.proposal_decision d where d.proposal_id = p.proposal_id and d.decision = 'approve') and source.on_hold(life.proposal_sources(p.proposal_id))
$$;

-- Every proposal that the caller may see, or only these, with its stage (tested from the top) and its place in the lists.
create function life.proposal_states(p_at timestamptz, p_ids uuid[] default null)
returns table (proposal_id uuid, stage text, part text, held_by text, said boolean, private boolean, private_entry boolean, decides boolean, drops_at timestamptz, since timestamptz, closed_at timestamptz)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with change as materialized (
    select c.proposal_id, bool_or(c.late_open) as late, bool_or(c.ended_at is null and c.state = 'failed') as failed, bool_or(c.ended_at is null and c.state = 'uncertain') as unknown,
      bool_or(c.ended_at is null and c.state = 'hold') as held, bool_or(c.ended_at is null and c.state = 'prepared') as prepared, max(coalesce(c.ended_at, c.recorded_at)) as last_at
    from life.approved_change c where p_ids is null or c.proposal_id = any (p_ids) group by 1
  ), one as (
    select p.*, c.late, c.failed, c.unknown, c.held, c.prepared, c.last_at, c.proposal_id is not null as written, d.approved, d.by_client, d.last_decided,
      p.state = 'proposed' and p.expires_at <= p_at as expired,
      case when p.changes_provider and (p.state = 'proposed' or p.state = 'approved' and c.prepared) then coalesce(
        case when r.made_under <> ops.marker_key(p.health_subject_id, p.health_also) then 'text_needed' end, access.effect_writer_missing(ops.marker_key(p.health_subject_id, p.health_also))) end as held_by,
      exists (select 1 from life.proposal_revision v join source.evidence e on e.evidence_id = v.evidence_id
        where v.proposal_id = p.proposal_id and e.reported_through is not null and e.stated_by = access.ctx_actor()) as said
    from life.proposal p join life.proposal_revision r on r.proposal_id = p.proposal_id and r.revision_no = p.current_revision_no
    left join change c on c.proposal_id = p.proposal_id
    left join lateral (select bool_or(x.decision = 'approve') as approved, bool_or(x.decision = 'approve' and x.actor_kind = 'client') as by_client, max(x.decided_at) as last_decided
      from life.proposal_decision x where x.proposal_id = p.proposal_id) d on true
    where (p_ids is null or p.proposal_id = any (p_ids)) and not life.proposal_hidden(p)
  ), staged as (
    select o.*, case when o.late then 'written_late' when o.state = 'approved' and o.failed then 'failed' when o.state = 'approved' and o.unknown then 'outcome_unknown'
      when o.state = 'proposed' and o.approved then 'correction_waits' when o.expired then 'dropped' when o.state = 'proposed' then 'awaits_you'
      when o.state = 'approved' and (o.held or o.held_by is not null) then 'cannot_be_written' when o.state = 'approved' and o.prepared then 'approved'
      when o.state = 'approved' and o.written then 'confirmed' when o.state = 'approved' and o.by_client then 'counted_at_once' when o.state = 'approved' then 'recorded' else o.state end as stage
    from one o
  )
  select s.proposal_id, s.stage, case when s.stage in ('written_late', 'failed') then 'failed' when s.stage in ('outcome_unknown', 'correction_waits', 'awaits_you', 'cannot_be_written', 'approved') then 'waiting' else 'closed' end,
    s.held_by, s.said, s.health_subject_id is not null, s.health_subject_id is not null and s.kind in ('entry', 'rule'), s.stage in ('outcome_unknown', 'correction_waits', 'awaits_you'),
    case when s.state = 'proposed' and not coalesce(s.approved, false) then s.expires_at end, s.first_proposed_at,
    case when s.expired then s.expires_at else greatest(s.last_decided, s.last_at, s.first_proposed_at) end
  from staged s
$$;

------------------------------------------------------------------------------------------------------------------------
-- The counts of Home and the reason that stands beside a change
------------------------------------------------------------------------------------------------------------------------

select ops.swap_text('life.record_buckets(timestamptz, text)', $q$and x.holds and not life.is_held(p)
  union all$q$, $q$and x.holds and not life.is_held(p)
  union all
  -- An approved change that nobody ended, and one that the provider may hold although it was ended. A list is one object, and
  -- one change is in one of the two counts only.
  select 'proposal', c.proposal_id, case when bool_or(c.late_open or c.state = 'failed') then 'processing_failures' else 'pending_writeback' end
  from life.approved_change c join life.proposal p on p.proposal_id = c.proposal_id
  where p.state <> 'proposed' and (c.late_open or p.state = 'approved' and c.ended_at is null and c.state <> 'verified') group by c.proposal_id
  union all$q$);
select ops.swap_text('life.describe_record(text, uuid, text[], bigint, timestamptz, text)', $q$    v_why := 'why.proposed_change';
    v_action := 'action.review_change';$q$, $q$    v_why := case v_top when 'processing_failures' then 'why.change_failed' when 'pending_writeback' then 'why.change_pending' else 'why.proposed_change' end;
    v_action := case v_top when 'approval_needed' then 'action.review_change' else 'action.open' end;$q$);

grant execute on function life.approved_revision(uuid), life.proposal_hidden(life.proposal), life.proposal_states(timestamptz, uuid[]) to aidar_app;
drop function ops.swap_text(regprocedure, text, text, integer);
