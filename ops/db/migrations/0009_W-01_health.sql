-- Migration set 5, first part: the examination chain that the first working slice needs (Data Design section 12).

-- The policies of a class H table: tenant and permitted subject. No purpose opens a health row.
create function ops.add_health_policies(p_table regclass, p_insert boolean, p_update boolean) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_rule constant text := $r$tenant_id = (select access.ctx_tenant())
    and subject_id = any ((select access.ctx_subjects(%L))::uuid[])$r$;
  v_write text := format(c_rule, 'health.write');
begin
  execute format('create policy health_read on %s for select to aidar_app using (%s)', p_table, format(c_rule, 'health.read'));
  if p_insert then
    execute format('create policy health_insert on %s for insert to aidar_app with check (%s)', p_table, v_write);
  end if;
  if p_update then
    execute format('create policy health_update on %s for update to aidar_app using (%s) with check (%s)', p_table, v_write, v_write);
  end if;
end $$;

-- Every key below the examination carries the subject, so no row can hang under the record of another person.
create table health.examination (
  tenant_id           uuid not null,
  examination_id      uuid not null default gen_random_uuid(),
  subject_id          uuid not null,
  kind                text not null check (kind ~ '^[a-z_]{1,64}$'),
  performed_on        date,
  performed_precision text not null default 'day' check (performed_precision in ('day', 'month', 'year', 'unknown')),
  collected_at        timestamptz,
  facility_label      text check (char_length(facility_label) between 1 and 200),
  facility_zone       text check (char_length(facility_zone) between 1 and 64),
  original_ref        text check (char_length(original_ref) between 1 and 200),
  identity_state      text not null default 'verified' check (identity_state in ('verified', 'ambiguous')),
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, examination_id),
  unique (tenant_id, subject_id, examination_id),
  foreign key (tenant_id, subject_id) references access.subject
);

create table health.diagnostic_reports (            -- the identity of a report
  tenant_id           uuid not null,
  report_id           uuid not null default gen_random_uuid(),
  subject_id          uuid not null,
  examination_id      uuid not null,
  issuer_label        text check (char_length(issuer_label) between 1 and 200),
  report_ref          text check (char_length(report_ref) between 1 and 200),
  current_revision_id uuid,                         -- kept equal to the highest revision
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, report_id),
  unique (tenant_id, subject_id, report_id),
  foreign key (tenant_id, subject_id, examination_id) references health.examination (tenant_id, subject_id, examination_id)
);
create index diagnostic_reports_examination on health.diagnostic_reports (tenant_id, subject_id, examination_id);

create table health.report_revision (
  tenant_id              uuid not null,
  report_revision_id     uuid not null default gen_random_uuid(),
  subject_id             uuid not null,
  report_id              uuid not null,
  revision_no            integer not null check (revision_no >= 1),
  status                 text not null check (status in ('preliminary', 'final', 'corrected', 'amended', 'cancelled', 'entered_in_error')),
  issued_on              date,                      -- as printed. A date never receives a time.
  issued_at              timestamptz,
  evidence_id            uuid not null,
  supersedes_revision_id uuid,
  declared_row_count     integer check (declared_row_count >= 0),
  recorded_at            timestamptz not null default ops.clock_now(),
  row_xid                xid8 not null,
  primary key (tenant_id, report_revision_id),
  unique (tenant_id, subject_id, report_revision_id),
  unique (tenant_id, subject_id, report_id, report_revision_id),
  unique (tenant_id, report_id, revision_no),
  foreign key (tenant_id, subject_id, report_id) references health.diagnostic_reports (tenant_id, subject_id, report_id),
  foreign key (tenant_id, subject_id, report_id, supersedes_revision_id)
    references health.report_revision (tenant_id, subject_id, report_id, report_revision_id),
  foreign key (tenant_id, evidence_id) references source.evidence
);
create index report_revision_report on health.report_revision (tenant_id, subject_id, report_id, supersedes_revision_id);
create index report_revision_evidence on health.report_revision (tenant_id, evidence_id);
alter table health.diagnostic_reports add constraint diagnostic_reports_current_revision
  foreign key (tenant_id, subject_id, report_id, current_revision_id)
  references health.report_revision (tenant_id, subject_id, report_id, report_revision_id) deferrable initially deferred;
create index diagnostic_reports_current on health.diagnostic_reports (tenant_id, subject_id, report_id, current_revision_id);

create table health.panel (
  tenant_id             uuid not null,
  panel_id              uuid not null default gen_random_uuid(),
  subject_id            uuid not null,
  report_revision_id    uuid not null,
  original_heading      text not null check (char_length(original_heading) between 1 and 200),
  normalized_panel_code text check (char_length(normalized_panel_code) between 1 and 64),
  display_order         integer not null check (display_order >= 1),
  row_xid               xid8 not null,
  primary key (tenant_id, panel_id),
  unique (tenant_id, subject_id, report_revision_id, panel_id),
  unique (tenant_id, report_revision_id, display_order),
  foreign key (tenant_id, subject_id, report_revision_id) references health.report_revision (tenant_id, subject_id, report_revision_id)
);

create table health.lab_results (                   -- a version chain. A row is never updated.
  tenant_id             uuid not null,
  result_id             uuid not null default gen_random_uuid(),
  subject_id            uuid not null,
  legacy_instance       text not null default 'aidar' check (char_length(legacy_instance) between 1 and 200),
  legacy_id             text not null check (char_length(legacy_id) between 1 and 200),
  row_version           integer not null default 1 check (row_version >= 1),
  superseded_by         uuid,                       -- a different record that replaces this one, never the next version
  dedup_key             text check (char_length(dedup_key) between 1 and 200),
  primary_source_id     uuid not null,
  statement_evidence_id uuid,
  verification_status   text not null default 'source_supported'
                        check (verification_status in ('source_supported', 'uncertain_reading', 'conflict', 'entered_in_error')),
  run_id                uuid,
  report_revision_id    uuid not null,
  panel_id              uuid,
  seq                   integer not null check (seq >= 1),
  test_label            text not null check (char_length(test_label) between 1 and 200),
  normalized_test_id    text check (char_length(normalized_test_id) between 1 and 100),
  value_kind            text not null check (value_kind in ('numeric', 'limit', 'qualitative', 'text', 'missing')),
  value_text            text check (char_length(value_text) between 1 and 4000), -- as printed
  value_num             numeric,
  comparator            text check (comparator in ('<', '<=', '>', '>=')),
  unit_original         text check (char_length(unit_original) between 1 and 200),
  reference_low         numeric,
  reference_high        numeric,
  reference_text        text check (char_length(reference_text) between 1 and 200),
  source_flag           text check (char_length(source_flag) between 1 and 200), -- of the laboratory. Aidar computes none.
  interpretation_class  text check (char_length(interpretation_class) between 1 and 64),
  method                text check (char_length(method) between 1 and 200),
  specimen              text check (char_length(specimen) between 1 and 200),
  missing_reason        text check (char_length(missing_reason) between 1 and 500),
  locator_id            uuid,
  recorded_at           timestamptz not null default ops.clock_now(),
  row_xid               xid8 not null,
  primary key (tenant_id, result_id),
  unique (tenant_id, subject_id, result_id),
  unique (tenant_id, subject_id, legacy_instance, legacy_id, row_version),
  foreign key (tenant_id, subject_id, superseded_by) references health.lab_results (tenant_id, subject_id, result_id),
  foreign key (tenant_id, primary_source_id) references source.evidence,
  foreign key (tenant_id, statement_evidence_id) references source.evidence,
  foreign key (tenant_id, run_id) references ops.run,
  foreign key (tenant_id, subject_id, report_revision_id) references health.report_revision (tenant_id, subject_id, report_revision_id),
  foreign key (tenant_id, subject_id, report_revision_id, panel_id)
    references health.panel (tenant_id, subject_id, report_revision_id, panel_id),
  foreign key (tenant_id, locator_id) references source.locator,
  -- A limit keeps its comparator apart. A missing value is empty and never zero. Words are never a number.
  check (case value_kind
    when 'numeric' then value_text is not null and value_num is not null and comparator is null
    when 'limit' then value_text is not null and value_num is not null and comparator is not null
    when 'missing' then value_text is null and value_num is null and comparator is null
    else value_text is not null and value_num is null and comparator is null end)
);
create index lab_results_revision on health.lab_results (tenant_id, subject_id, report_revision_id, panel_id, seq);
create index lab_results_series on health.lab_results (tenant_id, subject_id, normalized_test_id);
create index lab_results_superseded on health.lab_results (tenant_id, subject_id, superseded_by) where superseded_by is not null;
create index lab_results_source on health.lab_results (tenant_id, primary_source_id);
create index lab_results_statement on health.lab_results (tenant_id, statement_evidence_id) where statement_evidence_id is not null;
create index lab_results_run on health.lab_results (tenant_id, run_id) where run_id is not null;
create index lab_results_locator on health.lab_results (tenant_id, locator_id);

select ops.register_table('health.examination', 'exported');
select ops.register_table('health.diagnostic_reports', 'exported');
select ops.register_table('health.report_revision', 'exported', p_reason => 'status is the state of the report, not a restriction');
select ops.register_table('health.panel', 'exported');
select ops.register_table('health.lab_results', 'exported');

select ops.add_health_policies('health.examination', true, false);
select ops.add_health_policies('health.diagnostic_reports', true, true);
select ops.add_health_policies('health.report_revision', true, false);
select ops.add_health_policies('health.panel', true, false);
select ops.add_health_policies('health.lab_results', true, false);

grant select, insert (tenant_id, examination_id, subject_id, kind, performed_on, performed_precision, collected_at, facility_label,
                      facility_zone, original_ref, identity_state) on health.examination to aidar_app;
grant select, insert (tenant_id, report_id, subject_id, examination_id, issuer_label, report_ref), update (current_revision_id)
  on health.diagnostic_reports to aidar_app;
grant select, insert (tenant_id, report_revision_id, subject_id, report_id, revision_no, status, issued_on, issued_at, evidence_id,
                      supersedes_revision_id, declared_row_count) on health.report_revision to aidar_app;
grant select, insert (tenant_id, panel_id, subject_id, report_revision_id, original_heading, normalized_panel_code, display_order)
  on health.panel to aidar_app;
grant select, insert (tenant_id, result_id, subject_id, legacy_instance, legacy_id, row_version, superseded_by, dedup_key,
                      primary_source_id, statement_evidence_id, verification_status, run_id, report_revision_id, panel_id, seq,
                      test_label, normalized_test_id, value_kind, value_text, value_num, comparator, unit_original, reference_low,
                      reference_high, reference_text, source_flag, interpretation_class, method, specimen, missing_reason, locator_id)
  on health.lab_results to aidar_app;

-- The current row of an identity: take the highest version first, then decide whether it may be shown. Never the other
-- way round, or a value that a later version withdrew would come back.
create view health.lab_results_current with (security_invoker = true, security_barrier = true) as
select l.*
from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*
      from health.lab_results r
      order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l
where l.verification_status <> 'entered_in_error'
  and l.superseded_by is null
  and exists (select 1 from source.evidence e
              where e.tenant_id = l.tenant_id and e.evidence_id = l.primary_source_id and e.availability = 'available')
  and (l.statement_evidence_id is null
       or exists (select 1 from source.evidence s
                  where s.tenant_id = l.tenant_id and s.evidence_id = l.statement_evidence_id and s.availability = 'available'));

-- The state of every identity without any clinical value, so that "no current value" is never read as "not recorded".
create view health.lab_results_state with (security_invoker = true, security_barrier = true) as
select l.tenant_id, l.subject_id, l.legacy_instance, l.legacy_id, l.row_version, l.recorded_at,
       case when l.verification_status = 'entered_in_error' or l.superseded_by is not null or not l.source_ok then 'no_current_value'
            when l.verification_status = 'uncertain_reading' then 'uncertain'
            when l.verification_status = 'conflict' then 'conflict'
            else 'valid' end as state,
       case when l.verification_status = 'entered_in_error' then 'entered_in_error'
            when l.superseded_by is not null then 'replaced'
            when not l.source_ok then 'source_unavailable' end as reason,
       l.superseded_by as replaced_by
from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*,
             exists (select 1 from source.evidence e
                     where e.tenant_id = r.tenant_id and e.evidence_id = r.primary_source_id and e.availability = 'available')
             and (r.statement_evidence_id is null
                  or exists (select 1 from source.evidence s
                             where s.tenant_id = r.tenant_id and s.evidence_id = r.statement_evidence_id
                               and s.availability = 'available')) as source_ok
      from health.lab_results r
      order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l;
grant select on health.lab_results_current, health.lab_results_state to aidar_app;
