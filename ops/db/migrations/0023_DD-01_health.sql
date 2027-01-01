-- Migration set 5, second part (step DD-01): the versioned health tables with their two views, the kept reports, the
-- medical review and the Apple Health tables (Data Design section 12).

------------------------------------------------------------------------------------------------------------------------
-- The examination chain of 0009: the inherited fields that the working slice did not need
------------------------------------------------------------------------------------------------------------------------

-- New columns of a registered table: the runtime role writes them with a new row, and the export reads them.
create function ops.open_columns(p_table regclass, p_columns text[]) returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare
  v_columns text := (select string_agg(quote_ident(x), ', ') from unnest(p_columns) x);
begin
  execute format('grant insert (%s) on %s to aidar_app', v_columns, p_table);
  execute format('grant select (%s) on %s to aidar_export', v_columns, p_table);
end $$;

alter table health.examination
  add column encounter_ref text check (char_length(encounter_ref) between 1 and 200),
  add column facility_ref  text check (char_length(facility_ref) between 1 and 200);
select ops.open_columns('health.examination', '{encounter_ref, facility_ref}');

alter table health.diagnostic_reports
  add column legacy_instance       text check (char_length(legacy_instance) between 1 and 200),
  add column legacy_id             text check (char_length(legacy_id) between 1 and 200),
  add column ordering_provider_ref text check (char_length(ordering_provider_ref) between 1 and 200),
  add column provider_ref          text check (char_length(provider_ref) between 1 and 200),
  add constraint diagnostic_reports_legacy unique (tenant_id, subject_id, legacy_instance, legacy_id),
  add constraint diagnostic_reports_legacy_pair check ((legacy_instance is null) = (legacy_id is null));
select ops.open_columns('health.diagnostic_reports', '{legacy_instance, legacy_id, ordering_provider_ref, provider_ref}');

-- The words of a report without rows, such as one of imaging. They belong to one revision and are never updated.
alter table health.report_revision
  add column test_type             text check (char_length(test_type) between 1 and 200),
  add column category              text check (char_length(category) between 1 and 200),
  add column modality              text check (char_length(modality) between 1 and 200),
  add column body_region           text check (char_length(body_region) between 1 and 200),
  add column contrast_status       text check (char_length(contrast_status) between 1 and 200),
  add column specimen_type         text check (char_length(specimen_type) between 1 and 200),
  add column specimen_on           date,
  add column indication            text check (char_length(indication) between 1 and 4000),
  add column technique             text check (char_length(technique) between 1 and 4000),
  add column findings              text check (char_length(findings) between 1 and 20000),
  add column measurements          text check (char_length(measurements) between 1 and 4000),
  add column impression            text check (char_length(impression) between 1 and 20000),
  add column comparison            text check (char_length(comparison) between 1 and 4000),
  add column recommendation        text check (char_length(recommendation) between 1 and 4000),
  add column supersedes_report_ref text check (char_length(supersedes_report_ref) between 1 and 200),
  add column dedup_key             text check (char_length(dedup_key) between 1 and 200),
  add column verification_status   text not null default 'source_supported'
    check (verification_status in ('source_supported', 'uncertain_reading', 'conflict', 'entered_in_error')),
  add column assistant_fields      text[] check (array_position(assistant_fields, null) is null),
  add column run_id                uuid,
  add constraint report_revision_wrong check (verification_status <> 'entered_in_error' or status = 'entered_in_error');
-- A foreign key to a table with rows is tested by its owner, whom forced row security would hide them from (Slice note 140).
alter table health.report_revision no force row level security;
alter table ops.run no force row level security;
alter table health.report_revision add foreign key (tenant_id, run_id) references ops.run;
alter table health.report_revision force row level security;
alter table ops.run force row level security;
create index report_revision_run on health.report_revision (tenant_id, run_id) where run_id is not null;
select ops.open_columns('health.report_revision', '{test_type, category, modality, body_region, contrast_status, specimen_type, specimen_on, indication,
  technique, findings, measurements, impression, comparison, recommendation, supersedes_report_ref, dedup_key,
  verification_status, assistant_fields, run_id}');

alter table health.lab_results
  add column test_code           text check (char_length(test_code) between 1 and 100),
  add column result_status       text check (char_length(result_status) between 1 and 200),
  add column flag_source         text check (char_length(flag_source) between 1 and 200),
  add column collected_on        date,
  add column collected_precision text check (collected_precision in ('day', 'month', 'year', 'unknown')),
  -- The fields whose text an assistant wrote itself. Empty: none. Null: not stated, as in every inherited row.
  add column assistant_fields    text[] check (array_position(assistant_fields, null) is null);
select ops.open_columns('health.lab_results', '{test_code, result_status, flag_source, collected_on, collected_precision, assistant_fields}');

-- The two views are made by one function for every versioned table, health.lab_results included (0009 has the reasons).
create function health.create_version_views(p_name text) returns void
language plpgsql set search_path = pg_catalog, health, pg_temp as $$
declare
  c_ok constant text := $s$exists (select 1 from source.evidence e
      where e.tenant_id = %1$s.tenant_id and e.evidence_id = %1$s.primary_source_id and e.availability = 'available')
    and (%1$s.statement_evidence_id is null or exists (select 1 from source.evidence s
      where s.tenant_id = %1$s.tenant_id and s.evidence_id = %1$s.statement_evidence_id and s.availability = 'available'))$s$;
begin
  execute format($v$create or replace view health.%1$I with (security_invoker = true, security_barrier = true) as
    select l.* from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*
      from health.%2$I r order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l
    where l.verification_status <> 'entered_in_error' and l.superseded_by is null and %3$s$v$,
    p_name || '_current', p_name, format(c_ok, 'l'));
  execute format($v$create or replace view health.%1$I with (security_invoker = true, security_barrier = true) as
    select l.tenant_id, l.subject_id, l.legacy_instance, l.legacy_id, l.row_version, l.recorded_at,
      case when l.verification_status = 'entered_in_error' or l.superseded_by is not null or not l.source_ok then 'no_current_value'
           when l.verification_status = 'uncertain_reading' then 'uncertain'
           when l.verification_status = 'conflict' then 'conflict'
           else 'valid' end as state,
      case when l.verification_status = 'entered_in_error' then 'entered_in_error'
           when l.superseded_by is not null then 'replaced'
           when not l.source_ok then 'source_unavailable' end as reason,
      l.superseded_by as replaced_by
    from (select distinct on (r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id) r.*, %3$s as source_ok
      from health.%2$I r order by r.tenant_id, r.subject_id, r.legacy_instance, r.legacy_id, r.row_version desc) l$v$,
    p_name || '_state', p_name, format(c_ok, 'r'));
  execute format('grant select on health.%I, health.%I to aidar_app', p_name || '_current', p_name || '_state');
end $$;
select health.create_version_views('lab_results');

------------------------------------------------------------------------------------------------------------------------
-- The versioned tables. One function makes the table, its control columns, indexes, policies, grants and views.
------------------------------------------------------------------------------------------------------------------------

-- A column is "name type", and "!" after the type means required. word: up to 200 characters. text: up to 4,000. ref: the
-- identity of another record as instance/ID, without a foreign key, because every version of that record shares it.
-- partial: a date with its precision. one(a,b): a value that Aidar defines. A status word of a source stays a word.
create function health.create_versioned(p_name text, p_key text, p_columns text[]) returns void
language plpgsql set search_path = pg_catalog, health, pg_temp as $$
declare
  v_column text;
  v_name   text;
  v_type   text;
  v_need   text;
  v_lines  text := '';
  v_table  text := format('health.%I', p_name);
begin
  foreach v_column in array p_columns loop
    v_name := split_part(v_column, ' ', 1);
    v_type := rtrim(split_part(v_column, ' ', 2), '!');
    v_need := case when right(v_column, 1) = '!' then ' not null' else '' end;
    v_lines := v_lines || case
      when v_type in ('word', 'ref') then format('%I text%s check (char_length(%1$I) between 1 and 200),', v_name, v_need)
      when v_type = 'text' then format('%I text%s check (char_length(%1$I) between 1 and 4000),', v_name, v_need)
      when v_type = 'partial' then format('%I date, %I text check (%2$I in (''day'', ''month'', ''year'', ''unknown'')),
        check (case when %1$I is null then coalesce(%2$I, ''unknown'') = ''unknown'' else %2$I <> ''unknown'' and %2$I is not null end),',
        v_name, v_name || '_precision')
      when v_type = 'day' then format('%I date%s,', v_name, v_need)
      when v_type = 'at' then format('%I timestamptz%s,', v_name, v_need)
      when v_type = 'flag' then format('%I boolean%s,', v_name, v_need)
      when v_type = 'int' then format('%I integer%s,', v_name, v_need)
      when v_type = 'number' then format('%I numeric%s,', v_name, v_need)
      when v_type = 'money' then format('%I numeric(18, 4)%s,', v_name, v_need)
      when v_type = 'currency' then format('%I text%s check (%1$I ~ ''^[A-Z]{3}$''),', v_name, v_need)
      when v_type = 'list' then format('%I jsonb not null default ''[]'' check (jsonb_typeof(%1$I) = ''array''),', v_name)
      when v_type like 'one(%)' then format('%I text%s check (%1$I = any (%3$L::text[])),', v_name, v_need,
        string_to_array(substr(v_type, 5, length(v_type) - 5), ','))
    end;
    if v_lines is null then raise exception 'unknown column %', v_column; end if;
  end loop;
  execute format($t$create table %1$s (
    tenant_id             uuid not null,
    %2$I                  uuid not null default gen_random_uuid(),
    subject_id            uuid not null,
    legacy_instance       text not null default 'aidar' check (char_length(legacy_instance) between 1 and 200),
    legacy_id             text not null check (char_length(legacy_id) between 1 and 200),
    row_version           integer not null default 1 check (row_version >= 1),
    superseded_by         uuid,
    dedup_key             text check (char_length(dedup_key) between 1 and 200),
    primary_source_id     uuid not null,
    statement_evidence_id uuid,
    assistant_fields      text[] check (array_position(assistant_fields, null) is null),
    verification_status   text not null default 'source_supported' check (verification_status in
                            ('source_supported', 'uncertain_reading', 'conflict', 'entered_in_error', 'reported_by_member')),
    run_id                uuid,
    %3$s
    -- The words of the source for a field whose column cannot hold them, such as a date written as spring 2020.
    as_printed            jsonb not null default '{}' check (jsonb_typeof(as_printed) = 'object'),
    recorded_at           timestamptz not null default ops.clock_now(),
    row_xid               xid8 not null,
    primary key (tenant_id, %2$I),
    unique (tenant_id, subject_id, %2$I),
    unique (tenant_id, subject_id, legacy_instance, legacy_id, row_version),
    foreign key (tenant_id, subject_id) references access.subject,
    foreign key (tenant_id, subject_id, superseded_by) references %1$s (tenant_id, subject_id, %2$I),
    foreign key (tenant_id, primary_source_id) references source.evidence,
    foreign key (tenant_id, statement_evidence_id) references source.evidence,
    foreign key (tenant_id, run_id) references ops.run,
    check (superseded_by <> %2$I))$t$, v_table, p_key, v_lines);
  execute format('create index %I on %s (tenant_id, subject_id, superseded_by) where superseded_by is not null', p_name || '_superseded', v_table);
  execute format('create index %I on %s (tenant_id, primary_source_id)', p_name || '_source', v_table);
  execute format('create index %I on %s (tenant_id, statement_evidence_id) where statement_evidence_id is not null', p_name || '_statement', v_table);
  execute format('create index %I on %s (tenant_id, run_id) where run_id is not null', p_name || '_run', v_table);
  perform ops.register_table(v_table::regclass, 'exported', p_reason => 'a state in it describes the record and takes no right away');
  perform ops.add_health_policies(v_table::regclass, true, false);
  perform ops.grant_app(v_table::regclass);
  perform health.create_version_views(p_name);
end $$;

-- Clinical records
select health.create_versioned('allergies_intolerances', 'allergy_id', array['substance word!', 'reaction text', 'clinical_status word',
  'severity_recorded word', 'noted_on partial', 'medication_ref ref', 'attribution word', 'outcome word', 'record_type word', 'category word',
  'criticality word']);
select health.create_versioned('assessments', 'assessment_id', array['condition_ref ref', 'assessed_on partial', 'stage word', 'status word',
  'symptoms text', 'findings text', 'treatment_response text', 'complications text', 'next_action text', 'author_type word',
  'provider_ref ref', 'assessment_text text', 'uncertainty text', 'assessment_type word']);
select health.create_versioned('conditions', 'condition_id', array['name word!', 'onset_on partial', 'diagnosed_on partial', 'clinical_status word',
  'diagnosis_verification_status word', 'certainty one(confirmed,provisional,differential,ruled_out,self_reported,unknown)', 'provider_ref ref',
  'abated_on partial', 'category word', 'severity word', 'body_site word', 'code word', 'code_system word', 'said_to_be_over flag']);
select health.create_versioned('encounters', 'encounter_id', array['visit_on partial', 'visit_type word', 'encounter_class word', 'specialty word',
  'provider_ref ref', 'organization_ref ref', 'place word', 'chief_complaint text', 'findings text', 'assessment text', 'diagnosis_text text',
  'treatment_plan text', 'appointment_ref ref', 'admitted_on partial', 'discharged_on partial', 'discharge_summary text', 'ended_on partial']);
select health.create_versioned('immunizations', 'immunization_id', array['product_recorded word!', 'given_on partial', 'dose_number word',
  'provider_ref ref', 'organization_ref ref', 'place word', 'status word', 'lot_number word', 'route word', 'site word']);
select health.create_versioned('medical_devices', 'device_id', array['device_name word!', 'device_type word', 'implanted_on partial',
  'removed_on partial', 'status word', 'provider_ref ref', 'procedure_ref ref', 'place word', 'device_detail text']);
select health.create_versioned('observations', 'observation_id', array['observation_type word!', 'observed_on partial', 'taken_at at',
  'since_on partial', 'measurement_context one(clinic,home,other)', 'raw_value text', 'numeric_value number', 'comparator one(<,<=,>,>=)', 'unit word',
  'context text', 'reporter word', 'method word', 'medicine word', 'category word', 'code word', 'code_system word', 'body_site word',
  'encounter_ref ref']);
alter table health.observations add column report_revision_id uuid,
  add foreign key (tenant_id, subject_id, report_revision_id) references health.report_revision (tenant_id, subject_id, report_revision_id);
create index observations_revision on health.observations (tenant_id, subject_id, report_revision_id) where report_revision_id is not null;
select ops.open_columns('health.observations', '{report_revision_id}');
select health.create_version_views('observations');
select health.create_versioned('procedures', 'procedure_id', array['procedure_text word!', 'encounter_ref ref', 'performed_on partial', 'site word',
  'place word', 'provider_ref ref', 'outcome text', 'device_detail text']);
-- No number of a health card or of any government document has a place here. The write function accepts a list of types only.
select health.create_versioned('subject_attributes', 'attribute_id', array['attribute_type word!', 'value_text word', 'normalized_value word',
  'value_unit word', 'original_calendar word', 'effective_on partial', 'as_of partial', 'subject_alias_ref ref', 'contact_relationship word',
  'permission_ref ref']);

-- Medicines
select health.create_versioned('medications', 'medication_id', array['name word!', 'generic_name word', 'strength word', 'form word',
  'din_if_known word']);
select health.create_versioned('medication_use', 'use_id', array['medication_ref ref', 'medicine word', 'started_on partial', 'stopped_on partial',
  'reported_dose word', 'unit word', 'frequency word', 'route word', 'status word', 'change_reason text', 'reporter word', 'decided_by word']);
alter table health.medication_use add check (medication_ref is not null or medicine is not null),
  -- A month or a year begins before the day on which a medicine was started in it, so only two whole days are compared.
  add check (started_on_precision <> 'day' or stopped_on_precision <> 'day' or stopped_on >= started_on);
select health.create_versioned('prescriptions', 'prescription_id', array['medication_ref ref', 'prescriber_ref ref', 'prescribed_on partial',
  'prescribed_dose word', 'unit word', 'frequency word', 'route word', 'indication text', 'status word', 'duration word', 'quantity word',
  'refills word', 'ended_on partial', 'instructions_text text']);
select health.create_versioned('dispensations', 'dispense_id', array['prescription_ref ref', 'medication_ref ref', 'dispensed_on partial',
  'pharmacy_ref ref', 'quantity word', 'days_supply number']);
-- A check that a pharmacist, a clinician or a named source made. Aidar makes none, and an assistant is no possible checker.
select health.create_versioned('interaction_check', 'check_id', array['checked_on day!', 'checked_by one(pharmacist,clinician,named_source)!',
  'checker_name word!', 'source_edition word', 'medicines list', 'complete flag!', 'outcome one(mentions,no_mention,failed)!', 'words text']);

-- Care
select health.create_versioned('providers', 'provider_id', array['name word!', 'role word', 'specialty word', 'status word', 'main_doctor flag']);
select health.create_versioned('organizations', 'organization_id', array['name word!', 'organization_type word', 'address text', 'website word']);
select health.create_versioned('affiliations', 'affiliation_id', array['provider_ref ref!', 'organization_ref ref!', 'effective_from partial',
  'effective_to partial']);
select health.create_versioned('contacts', 'contact_id', array['owner_ref ref', 'owner_type word', 'contact_name word', 'relation word',
  'contact_role word', 'contact_type word', 'value_text word!', 'last_verified_on partial']);
select health.create_versioned('appointments', 'appointment_id', array['starts_on partial', 'starts_at at', 'ends_at at', 'time_zone word',
  'appointment_type word', 'provider_ref ref', 'organization_ref ref', 'location text', 'status word', 'booking_reference word',
  'preparation_instructions text', 'received_at at', 'calendar_ref ref', 'calendar_event_ref ref', 'series_ref ref', 'occurrence_ref ref',
  'calendar_observed_at at', 'calendar_version word']);
select health.create_versioned('appointment_events', 'appointment_event_id', array['appointment_ref ref', 'event_type word!', 'effective_on partial',
  'source_message_ref ref', 'revision word', 'previous_start at', 'new_start at', 'received_at at', 'time_zone word', 'status word',
  'instructions text', 'appointment_reference word', 'source_ref ref', 'calendar_event_ref ref', 'occurrence_ref ref', 'calendar_version word',
  'observation_channel word']);
select health.create_versioned('care_plans', 'plan_record_id', array['service_type word', 'last_on partial', 'next_on partial', 'basis text',
  'status word', 'condition_ref ref', 'test_type word', 'interval_recorded word', 'provider_ref ref', 'plan_type word', 'recurrence_basis text']);
select health.create_versioned('inbound_messages', 'inbound_id', array['message_ref ref', 'revision word', 'received_at at', 'source_ref ref',
  'appointment_reference word', 'event_type word', 'scheduled_start at', 'time_zone word', 'provider word', 'organization word', 'status word',
  'instructions text', 'match_result word', 'source_channel word', 'thread_ref ref', 'source_document_ref ref']);
select health.create_versioned('orders_referrals', 'order_id', array['order_type word', 'test_type word', 'condition_ref ref', 'encounter_ref ref',
  'referrer_ref ref', 'destination_ref ref', 'status word', 'requested_on partial', 'ordered_on partial', 'scheduled_on partial',
  'completed_on partial', 'reviewed_on partial', 'report_ref ref']);
select health.create_versioned('tasks', 'task_id', array['task_type word!', 'related_table word', 'related_record_ref ref', 'due_on partial',
  'status word', 'priority word', 'completion_evidence text', 'task_provider word', 'tasklist_ref ref', 'provider_task_ref ref',
  'provider_parent_task_ref ref', 'provider_status word', 'provider_due_raw word', 'provider_observed_at at', 'provider_version word']);

-- Dental care, rehabilitation and vision
select health.create_versioned('dental_findings', 'dental_finding_id', array['encounter_ref ref', 'found_on partial', 'provider_ref ref',
  'tooth_number word', 'numbering_system word', 'findings text', 'procedure_text text', 'plan text', 'dental_visit_ref ref']);
select health.create_versioned('dental_tooth_register', 'tooth_id', array['position_ref word', 'original_notation word', 'numbering_system word',
  'dentition word', 'entity_type word', 'placed_on partial', 'removed_on partial', 'lifecycle_status word', 'encounter_ref ref']);
select health.create_versioned('dental_treatment_events', 'dental_event_id', array['encounter_ref ref', 'appointment_ref ref', 'provider_ref ref',
  'event_on partial', 'event_state word', 'procedure_ref ref', 'finding_ref ref', 'target_kind word', 'target_refs list', 'location text',
  'basis text']);
select health.create_versioned('dental_expense_links', 'dental_expense_link_id', array['expense_ref ref!', 'dental_event_ref ref', 'tooth_ref ref',
  'allocation_kind word', 'allocated_amount money', 'currency currency', 'allocation_evidence text']);
select health.create_versioned('rehab_sessions', 'session_id', array['encounter_ref ref', 'session_on partial', 'provider_ref ref',
  'body_region word', 'assessment text', 'pain_score_recorded word', 'rom text', 'function_text text', 'treatment text', 'response text',
  'goals text', 'home_program_recorded text']);
select health.create_versioned('vision_measurements', 'vision_record_id', array['encounter_ref ref', 'measured_on partial', 'provider_ref ref',
  'eye word', 'measurement_type word', 'measurement_unit word', 'visual_acuity word', 'iop word', 'sph word', 'cyl word', 'axis word',
  'add_power word', 'retinal_findings text', 'oct_findings text', 'visual_field text', 'other_parameters text']);

-- Health finance. Every amount stands in the currency of its row, and nothing is converted.
select health.create_versioned('coverage_plans', 'plan_id', array['insurer_ref ref', 'insurer word', 'plan_label word', 'effective_from partial',
  'effective_to partial', 'currency currency', 'coverage_order int']);
-- The amount used is only what the insurer states, with the date and the evidence of that statement.
select health.create_versioned('benefits', 'benefit_id', array['plan_ref ref!', 'category word', 'coverage_rate word', 'limit_amount money',
  'limit_currency currency', 'limit_text text', 'deductible money', 'period_from partial', 'period_to partial', 'deadline_on partial',
  'used_stated money', 'used_currency currency', 'used_stated_on day']);
alter table health.benefits add column used_evidence_id uuid, add foreign key (tenant_id, used_evidence_id) references source.evidence,
  add check (used_stated is null or (used_currency is not null and used_stated_on is not null and used_evidence_id is not null));
create index benefits_used_evidence on health.benefits (tenant_id, used_evidence_id) where used_evidence_id is not null;
select ops.open_columns('health.benefits', '{used_evidence_id}');
select health.create_version_views('benefits');
select health.create_versioned('expenses', 'expense_id', array['encounter_ref ref', 'service_on partial', 'category word', 'currency currency',
  'invoice_amount money', 'discount money', 'service_country word', 'patient_service_location word', 'provider_service_location word',
  'service_jurisdiction word', 'invoice_reference word']);
select health.create_versioned('claims', 'claim_id', array['plan_ref ref', 'expense_ref ref', 'submitted_on partial', 'decided_on partial',
  'claimed_amount money', 'approved_amount money', 'currency currency', 'status word', 'claim_sequence int', 'parent_claim_ref ref']);
select health.create_versioned('payments', 'payment_id', array['paid_on partial', 'amount money', 'currency currency', 'expense_ref ref',
  'claim_ref ref', 'payer_type word', 'recipient_type word', 'payment_type word']);
-- choice is what a person decided in Aidar. selection_status keeps the word of an inherited row.
select health.create_versioned('tax_claim_selections', 'tax_record_id', array['expense_ref ref!', 'choice one(use,do_not_use,not_chosen)',
  'claimed_tax_year int', 'selection_status word', 'eligibility_status word', 'eligible_amount money', 'basis text', 'claim_period_from partial',
  'claim_period_to partial', 'claimed_by word']);
alter table health.tax_claim_selections add check (choice is distinct from 'use' or claimed_tax_year is not null),
  add check (choice is distinct from 'do_not_use' or claimed_tax_year is null);

-- Links between records, and the same label in another language
select health.create_versioned('record_links', 'link_id', array['from_table word', 'from_ref ref!', 'to_table word!', 'to_ref ref!',
  'relationship_type word!', 'basis text', 'evidence_on partial', 'asserted_by word', 'confidence word']);
select health.create_versioned('label_equivalence', 'equivalence_id', array['target_table word', 'target_ref ref', 'original_label word!',
  'original_language word', 'equivalent_label word!', 'equivalent_language word', 'basis text', 'translation_status word', 'applicability text']);

-- What Aidar adds: a statement that nothing is known, tests and topics that a person follows, and the family exclusions
select health.create_versioned('absence_statement', 'absence_id', array[
  'field_key one(allergies,reactions,medicines,conditions,implants,procedures,family_history)!', 'statement text!', 'reporter word!',
  'stated_on day!']);
select health.create_versioned('tracked_test', 'tracked_test_id', array['test_label word!', 'normalized_test_id word', 'state one(tracked,ended)!']);
select health.create_versioned('topic', 'topic_id', array['topic_key word!', 'title word!', 'state one(active,merged,stopped)!', 'merged_into ref',
  'reason text']);
alter table health.topic add check ((state = 'merged') = (merged_into is not null));
select health.create_versioned('topic_page', 'topic_page_id', array['topic_key word!', 'records list', 'pieces list', 'as_of_at at!']);
alter table health.topic_page add check (jsonb_array_length(pieces) <= 20);
select health.create_versioned('question_sheet', 'sheet_id', array['topic_ref ref', 'visit_ref ref', 'language word!', 'items list']);
alter table health.question_sheet add check (num_nonnulls(topic_ref, visit_ref) = 1);
select health.create_versioned('family_exclusion', 'exclusion_id', array['words text!', 'state one(active,ended)!']);
drop function health.create_versioned(text, text, text[]);
drop function health.create_version_views(text);

------------------------------------------------------------------------------------------------------------------------
-- Kept reports and the medical review
------------------------------------------------------------------------------------------------------------------------

create table health.report_edition (                -- one row for each edition. Its records are read again at each opening.
  tenant_id           uuid not null,
  edition_id          uuid not null default gen_random_uuid(),
  subject_id          uuid not null,
  kind                text not null check (kind in ('dated_report', 'summary', 'translation', 'combined_review')),
  scope_kind          text not null check (scope_kind in ('everything', 'topic', 'domain', 'document_revision')),
  scope_ref           text check (char_length(scope_ref) between 1 and 200),
  title               text check (char_length(title) between 1 and 200),
  language            text not null check (char_length(language) between 2 and 35),
  as_of               timestamptz not null,
  previous_edition_id uuid,
  records             jsonb not null check (jsonb_typeof(records) = 'array'),      -- kind, ID and version of each. No value.
  coverage            jsonb not null default '{}' check (jsonb_typeof(coverage) = 'object'),
  gaps                jsonb not null default '[]' check (jsonb_typeof(gaps) = 'array'),
  pieces              jsonb not null default '[]' check (jsonb_typeof(pieces) = 'array'), -- the text of an assistant
  account_id          uuid not null,                -- who kept it
  recorded_at         timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, edition_id),
  unique (tenant_id, subject_id, edition_id),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, subject_id, previous_edition_id) references health.report_edition (tenant_id, subject_id, edition_id),
  foreign key (tenant_id, account_id) references access.membership,
  check ((scope_kind = 'everything') = (scope_ref is null)),
  check ((kind = 'translation') = (scope_kind = 'document_revision'))
);
create index report_edition_list on health.report_edition (tenant_id, subject_id, kind, as_of);
create index report_edition_previous on health.report_edition (tenant_id, subject_id, previous_edition_id) where previous_edition_id is not null;
create index report_edition_account on health.report_edition (tenant_id, account_id);

create table health.review (
  tenant_id            uuid not null,
  review_id            uuid not null default gen_random_uuid(),
  subject_id           uuid not null,
  mode                 text not null check (mode ~ '^[a-z_]{1,64}$'),
  locale               text not null check (char_length(locale) between 2 and 35),
  cutoff               timestamptz not null,
  policy_version       text not null check (char_length(policy_version) between 1 and 64),
  manifest             jsonb not null check (jsonb_typeof(manifest) = 'object'), -- evidence IDs with revisions, and the pinned figures
  manifest_hash        bytea not null check (octet_length(manifest_hash) = 32),
  state                text not null default 'prepared' check (state in ('prepared', 'awaiting_assistant', 'partial', 'returned',
                         'sources_verified', 'superseded', 'blocked', 'cancelled')),
  state_reason         text check (state_reason ~ '^[a-z_]{1,64}$'),
  lease_generation     bigint not null default 0 check (lease_generation >= 0), -- a result of an older one comes too late
  supersedes_review_id uuid,
  receipt_id           uuid,
  account_id           uuid not null,
  row_version          integer not null default 1 check (row_version >= 1),
  created_at           timestamptz not null default ops.clock_now(),
  row_xid              xid8 not null,
  primary key (tenant_id, review_id),
  unique (tenant_id, subject_id, review_id),
  foreign key (tenant_id, subject_id) references access.subject,
  foreign key (tenant_id, subject_id, supersedes_review_id) references health.review (tenant_id, subject_id, review_id),
  foreign key (tenant_id, receipt_id) references ops.receipt,
  foreign key (tenant_id, account_id) references access.membership,
  check (state <> 'blocked' or state_reason is not null)
);
create index review_list on health.review (tenant_id, subject_id, created_at);
create index review_supersedes on health.review (tenant_id, subject_id, supersedes_review_id) where supersedes_review_id is not null;
create index review_receipt on health.review (tenant_id, receipt_id) where receipt_id is not null;
create index review_account on health.review (tenant_id, account_id);

create table health.review_result (                 -- a new answer to a section is a new version
  tenant_id       uuid not null,
  result_id       uuid not null default gen_random_uuid(),
  subject_id      uuid not null,
  review_id       uuid not null,
  section_code    text not null check (section_code ~ '^MR-(0[1-9]|1[0-2])$'),
  version_no      integer not null check (version_no >= 1),
  content_class   text not null check (content_class ~ '^[a-z_]{1,64}$'),
  content         jsonb not null,
  source_refs     jsonb not null default '[]' check (jsonb_typeof(source_refs) = 'array'),
  stale           boolean not null default false,
  client_grant_id uuid,                             -- of the assistant that returned it. Null: Aidar itself
  receipt_id      uuid,
  recorded_at     timestamptz not null default ops.clock_now(),
  row_xid         xid8 not null,
  primary key (tenant_id, result_id),
  unique (tenant_id, subject_id, review_id, section_code, version_no),
  foreign key (tenant_id, subject_id, review_id) references health.review (tenant_id, subject_id, review_id),
  foreign key (tenant_id, client_grant_id) references access.client_grant,
  foreign key (tenant_id, receipt_id) references ops.receipt
);
create index review_result_grant on health.review_result (tenant_id, client_grant_id) where client_grant_id is not null;
create index review_result_receipt on health.review_result (tenant_id, receipt_id) where receipt_id is not null;

------------------------------------------------------------------------------------------------------------------------
-- Apple Health, through a Shortcut on the paired phone
------------------------------------------------------------------------------------------------------------------------

-- A row below names the person of its binding, never another one.
alter table access.device_binding add constraint device_binding_subject unique (tenant_id, subject_id, binding_id);

create table health.sync_slot (                     -- when an upload is expected. A definition, not a row for each day.
  tenant_id       uuid not null,
  sync_slot_id    uuid not null default gen_random_uuid(),
  subject_id      uuid not null,
  binding_id      uuid not null,
  slot_local_time time not null,
  grace_minutes   integer not null check (grace_minutes between 0 and 1440),
  days            smallint[] not null default '{1,2,3,4,5,6,7}'
                  check (cardinality(days) between 1 and 7 and days <@ '{1,2,3,4,5,6,7}'), -- ISO weekdays
  policy_version  text not null check (char_length(policy_version) between 1 and 64),
  valid_from      timestamptz not null,
  valid_to        timestamptz check (valid_to > valid_from),
  row_xid         xid8 not null,
  primary key (tenant_id, sync_slot_id),
  unique (tenant_id, subject_id, binding_id, slot_local_time, valid_from),
  foreign key (tenant_id, subject_id, binding_id) references access.device_binding (tenant_id, subject_id, binding_id)
);

create table health.health_batch (
  tenant_id        uuid not null,
  batch_id         uuid not null default gen_random_uuid(),
  subject_id       uuid not null,
  binding_id       uuid not null,
  request_key      text not null check (char_length(request_key) between 1 and 200),
  content_digest   bytea not null check (octet_length(content_digest) = 32),
  window_start     timestamptz not null,
  window_end       timestamptz not null check (window_end >= window_start),
  zone             text not null check (char_length(zone) between 1 and 64),
  device_time      timestamptz not null,
  slot_local_date  date,
  slot_local_time  time,
  lock_state       text not null default 'unknown' check (lock_state in ('locked', 'unlocked', 'unknown')),
  item_count       integer not null check (item_count >= 0),
  state            text not null check (state in ('accepted', 'duplicate', 'held', 'rejected')),
  coverage_through timestamptz,
  type_states      jsonb not null default '{}' check (jsonb_typeof(type_states) = 'object'), -- as the phone reported them, by type
  receipt_id       uuid,
  received_at      timestamptz not null default ops.clock_now(),
  row_xid          xid8 not null,
  primary key (tenant_id, batch_id),
  unique (tenant_id, subject_id, binding_id, batch_id),
  foreign key (tenant_id, subject_id, binding_id) references access.device_binding (tenant_id, subject_id, binding_id),
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check ((slot_local_date is null) = (slot_local_time is null))
);
create index health_batch_slot on health.health_batch (tenant_id, subject_id, binding_id, slot_local_date, slot_local_time);
create index health_batch_receipt on health.health_batch (tenant_id, receipt_id) where receipt_id is not null;

-- Samples and period totals are never added together. The highest revision of an identity counts, and no pointer names it.
create table health.health_sample (
  tenant_id      uuid not null,
  sample_id      uuid not null default gen_random_uuid(),
  subject_id     uuid not null,
  binding_id     uuid not null,
  metric         text not null check (metric ~ '^[a-z0-9_]{1,64}$'),
  sample_key     text not null check (char_length(sample_key) between 1 and 200),
  revision_no    integer not null check (revision_no >= 1),
  value          numeric not null,
  unit_original  text not null check (char_length(unit_original) between 1 and 64),
  start_at       timestamptz not null,
  end_at         timestamptz not null check (end_at >= start_at),
  origin         text not null check (char_length(origin) between 1 and 200),
  content_digest bytea not null check (octet_length(content_digest) = 32),
  batch_id       uuid not null,
  row_xid        xid8 not null,
  primary key (tenant_id, sample_id),
  unique (tenant_id, subject_id, binding_id, metric, sample_key, revision_no),
  foreign key (tenant_id, subject_id, binding_id, batch_id) references health.health_batch (tenant_id, subject_id, binding_id, batch_id)
);
create index health_sample_time on health.health_sample (tenant_id, subject_id, metric, start_at);
create index health_sample_batch on health.health_sample (tenant_id, subject_id, binding_id, batch_id);

create table health.health_period (
  tenant_id      uuid not null,
  period_id      uuid not null default gen_random_uuid(),
  subject_id     uuid not null,
  binding_id     uuid not null,
  metric         text not null check (metric ~ '^[a-z0-9_]{1,64}$'),
  origin         text not null check (char_length(origin) between 1 and 200),
  grain          text not null check (grain in ('hour', 'day', 'week', 'month', 'year')),
  zone           text not null check (char_length(zone) between 1 and 64),
  period_start   timestamptz not null,
  period_end     timestamptz not null check (period_end > period_start),
  revision_no    integer not null check (revision_no >= 1),
  value          numeric not null,
  unit_original  text not null check (char_length(unit_original) between 1 and 64),
  content_digest bytea not null check (octet_length(content_digest) = 32),
  batch_id       uuid not null,
  row_xid        xid8 not null,
  primary key (tenant_id, period_id),
  unique (tenant_id, subject_id, binding_id, metric, origin, grain, zone, period_start, period_end, revision_no),
  foreign key (tenant_id, subject_id, binding_id, batch_id) references health.health_batch (tenant_id, subject_id, binding_id, batch_id)
);
create index health_period_time on health.health_period (tenant_id, subject_id, metric, period_start);
create index health_period_batch on health.health_period (tenant_id, subject_id, binding_id, batch_id);

------------------------------------------------------------------------------------------------------------------------
-- The registers of the older evidence books. Loaded once and read as history. Nothing of Aidar writes here.
------------------------------------------------------------------------------------------------------------------------

create table health.historical_evidence (
  tenant_id     uuid not null,
  historical_id uuid not null default gen_random_uuid(),
  subject_id    uuid not null,
  instance      text not null check (char_length(instance) between 1 and 200),
  register      text not null check (register in ('source_documents', 'data_quality_issues', 'evidence_provenance', 'corrections_register',
                                                  'knowledge_manifest')),
  native_key    text not null check (char_length(native_key) between 1 and 200),
  fields        jsonb not null check (jsonb_typeof(fields) = 'object'),
  recorded_at   timestamptz not null default ops.clock_now(),
  row_xid       xid8 not null,
  primary key (tenant_id, historical_id),
  unique (tenant_id, subject_id, instance, register, native_key),
  foreign key (tenant_id, subject_id) references access.subject
);

do $$
declare
  v_table text;
begin
  foreach v_table in array array['report_edition', 'review', 'review_result', 'sync_slot', 'health_batch', 'health_sample', 'health_period',
                                 'historical_evidence'] loop
    perform ops.register_table(format('health.%I', v_table)::regclass, 'exported',
      p_reason => 'a state in it describes the record and takes no right away');
    perform ops.add_health_policies(format('health.%I', v_table)::regclass, v_table <> 'historical_evidence',
      v_table in ('review', 'review_result', 'sync_slot', 'health_batch'));
    if v_table <> 'historical_evidence' then perform ops.grant_app(format('health.%I', v_table)::regclass); end if;
  end loop;
end $$;
grant select on health.historical_evidence to aidar_app;
grant update (state, state_reason, lease_generation, receipt_id, row_version) on health.review to aidar_app;
grant update (stale) on health.review_result to aidar_app;
grant update (valid_to) on health.sync_slot to aidar_app;
grant update (state, coverage_through, receipt_id) on health.health_batch to aidar_app;
