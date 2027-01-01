-- Step PA-04: the entries of the Daily Log (Data Design 17, report.daily_log).
-- 1. certainty has the words of the design: reported (told through a client), stated (said or decided by a person in Aidar)
--    and evidenced (a source says it). Every writer names it, so there is no default.
-- 2. occurred_at is the time that the source or the person names. Without one it stays empty, and recorded_at never takes its place.
-- 3. report.log_change writes one entry. business_date is the local day on which Aidar learned of the change.

alter table report.daily_log
  alter column certainty drop default,
  alter column occurred_at drop not null,
  drop constraint daily_log_certainty_check;
alter table report.daily_log no force row level security;
update report.daily_log set certainty = case when certainty <> 'verified' then 'reported' when provenance = 'user' then 'stated' else 'evidenced' end;
alter table report.daily_log force row level security;
alter table report.daily_log add constraint daily_log_certainty_check check (certainty in ('reported', 'stated', 'evidenced'));

create function report.log_change(p_kind text, p_id uuid, p_revision integer, p_change text, p_occurred timestamptz, p_marker uuid) returns void
language sql set search_path = pg_catalog, report, pg_temp as $$
  insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance,
                                certainty, health_subject_id)
  select access.ctx_tenant(), p_kind, p_id, p_revision, p_change, p_occurred, (ops.clock_now() at time zone access.ctx_zone())::date, access.ctx_zone(),
    access.ctx_actor(), case when w.person then 'user' else 'operator' end, case when w.person then 'stated' else 'evidenced' end, p_marker
  from (select access.ctx_kind() = 'user' as person) w
$$;
grant execute on function report.log_change(text, uuid, integer, text, timestamptz, uuid) to aidar_app;

do $$
declare
  r record;
  v_text text;
begin
  for r in select * from (values
      ('knowledge.confirm_correction(jsonb)', 'insert into report\.daily_log .*?v_edge\.health_subject_id\);', $q$perform report.log_change('edge', v_edge.edge_id,
    (select count(*)::integer from knowledge.edge_version v where v.edge_id = v_edge.edge_id and v.origin_version_id is null),
    case when v_expected is null then 'knowledge.recorded' when p ->> 'change_kind' = 'later_change' then 'knowledge.changed' else 'knowledge.corrected' end,
    v_at, v_edge.health_subject_id);$q$),
      ('api.review_claim(jsonb)', 'insert into report\.daily_log .*?c\.health_subject_id\);', $q$perform report.log_change('claim', c.claim_id, c.row_version + 1, 'claim.' || case v_answer
        when 'accept' then 'accepted' when 'correct' then 'corrected' when 'defer' then 'deferred' when 'reject' then 'rejected' else 'reopened' end,
      ops.clock_now(), c.health_subject_id);$q$),
      ('life.propose_series_move(uuid,integer,date,uuid,uuid)', '  v_body   jsonb;', E'  v_body   jsonb;\n  g        record;'),
      ('life.propose_series_move(uuid,integer,date,uuid,uuid)', $q$insert into report\.daily_log [^;]*?values \(access.ctx_tenant\(\), 'proposal', v_id, 1,.*?;$q$,
        $q$perform report.log_change('proposal', v_id, 1, 'proposal.proposed', v_now, v_health);$q$),
      ('life.propose_series_move(uuid,integer,date,uuid,uuid)', $q$with gone as \((.*?)\)\s+insert into report\.daily_log [^;]*?from gone g;$q$,
        $q$for g in \1 loop
    perform report.log_change('proposal', g.proposal_id, g.row_version, 'proposal.withdrawn', v_now, g.health_subject_id);
  end loop;$q$)) t (name, was, becomes) loop
    v_text := pg_get_functiondef(r.name::regprocedure);
    if (select count(*) from regexp_matches(v_text, r.was, 'g')) <> 1 then raise exception '%: % is not in one place', r.name, r.was; end if;
    execute regexp_replace(v_text, r.was, r.becomes);
  end loop;
end $$;
