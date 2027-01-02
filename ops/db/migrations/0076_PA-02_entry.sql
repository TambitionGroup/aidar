-- PA-02, Data Design 09, "Records that a person enters" and "Facts that a person states": one way in for every kind. An entry
-- is checked, compared with what Aidar holds, and written with the statement of the person, its first version and its dates.
-- The functions of schema life ask for no route, no receipt and no browser, so part C calls them for a confirmed proposal.
-- The path of an issue starts inside the fields. Each route puts its own beginning before it with life.at_path.

set local role aidar_ddl;

create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The fields of the contract and the columns that hold them
------------------------------------------------------------------------------------------------------------------------

/* most: the longest text, or the decimals of a number. form key: the record itself. An event, a case and an open item have functions of their own. */
create function life.entry_map(p_kind text) returns table (place integer, field text, name text, form text, most integer)
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select x.place, x.field, x.name, x.form, x.most from (values
    ('expense', 1, 'what', 'description', 'text', 500), ('expense', 2, 'on', 'purchased_on', 'day', null), ('expense', 3, 'amount', 'amount', 'money', 4),
    ('expense', 4, 'tax', 'tax', 'number', 4), ('expense', 5, 'paid_by', 'payer', 'text', 200), ('expense', 6, 'service', 'service_code', 'service', null),
    ('expense', 7, 'case', 'case_id', 'record', null),
    ('odometer', 1, 'vehicle', 'vehicle_id', 'record', null), ('odometer', 2, 'km', 'km', 'number', 1), ('odometer', 3, 'on', 'read_on', 'day', null),
    ('points_balance', 1, 'program', 'program', 'text', 200), ('points_balance', 2, 'holder', 'holder', 'text', 200), ('points_balance', 3, 'balance', 'balance', 'signed_number', 4),
    ('points_balance', 4, 'unit', 'unit', 'text', 64), ('points_balance', 5, 'as_of', 'as_of', 'day', null), ('points_balance', 6, 'tier', 'tier', 'text', 200),
    ('points_balance', 7, 'reference', 'member_mask', 'text', 3), ('points_balance', 8, 'expiries', 'expiries', 'rows', 4),
    ('membership', 1, 'issuer', 'issuer', 'text', 200), ('membership', 2, 'program', 'program', 'text', 200), ('membership', 3, 'holder', 'holder', 'text', 200),
    ('membership', 4, 'category', 'category', 'text', 64), ('membership', 5, 'tier', 'tier', 'text', 200), ('membership', 6, 'fee', 'fee', 'money', 4),
    ('membership', 7, 'renews_on', 'renews_on', 'day', null), ('membership', 8, 'expires_on', 'expires_on', 'day', null),
    ('membership', 9, 'how_to_cancel', 'how_to_cancel', 'text', 2000), ('membership', 10, 'reference', 'account_mask', 'text', 3),
    ('contact', 1, 'name', 'name', 'text', 200), ('contact', 2, 'relation', 'relation', 'text', 200), ('contact', 3, 'birthday', 'birth_month', 'birthday', null),
    ('contact', 4, 'keep_in_touch', 'keep_in_touch', 'yes', null), ('contact', 5, 'telephone', 'phone', 'text', 64), ('contact', 6, 'mail', 'mail_address', 'text', 320),
    ('contract', 1, 'counterparty', 'counterparty', 'text', 200), ('contract', 2, 'what', 'subject_matter', 'text', 500), ('contract', 3, 'starts_on', 'starts_on', 'day', null),
    ('contract', 4, 'ends_on', 'ends_on', 'day', null), ('contract', 5, 'rate', 'rate', 'money', 4), ('contract', 6, 'notice_period', 'notice_period', 'text', 200),
    ('contract', 7, 'signed', 'signed', 'word', null),
    ('invoice', 1, 'counterparty', 'counterparty', 'text', 200), ('invoice', 2, 'number', 'invoice_number', 'text', 64), ('invoice', 3, 'issued_on', 'issued_on', 'day', null),
    ('invoice', 4, 'due_on', 'due_on', 'day', null), ('invoice', 5, 'amount', 'amount', 'money', 4), ('invoice', 6, 'tax', 'tax', 'number', 4),
    ('invoice', 7, 'contract', 'contract_id', 'record', null),
    ('vehicle', 1, 'make', 'make', 'text', 100), ('vehicle', 2, 'model', 'model', 'text', 100), ('vehicle', 3, 'year', 'model_year', 'year', null), ('vehicle', 4, 'tag', 'tag', 'text', 40),
    ('trip_purpose', 1, 'trip', 'trip_id', 'key', null), ('trip_purpose', 2, 'purpose', 'purpose', 'text', 500), ('trip_purpose', 3, 'class', 'verified_class', 'word', null),
    -- Their text has the limits of the tables that hold them. What else they name is written by life.enter_event and life.make_item.
    ('event', 1, 'what', 'title', 'text', 300), ('decision', 1, 'what', 'title', 'text', 300), ('review', 1, 'what', 'title', 'text', 300),
    ('experience', 1, 'what', 'title', 'text', 300), ('case', 1, 'what', 'title', 'text', 300), ('deadline', 1, 'what', 'title', 'text', 500), ('deadline', 2, 'amount', 'amount', 'money', 4)
  ) x (kind, place, field, name, form, most) where x.kind = p_kind order by x.place
$$;

/* The columns that the given fields fill. Null empties a column, and where a column has a value for that, it takes this one. */
create function life.entry_values(p_kind text, p_fields jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce(jsonb_object_agg(c.key, c.value), '{}') from life.entry_map(p_kind) m
  cross join lateral (select nullif(p_fields -> m.field, 'null') as v) f
  cross join lateral jsonb_each(case m.form
    when 'money' then jsonb_build_object(m.name, f.v -> 'amount', 'currency', f.v -> 'currency')
    when 'birthday' then jsonb_build_object('birth_month', f.v -> 'month', 'birth_day', f.v -> 'day', 'birth_year', f.v -> 'year')
    when 'rows' then jsonb_build_object(m.name, coalesce(f.v, '[]'))
    when 'yes' then jsonb_build_object(m.name, coalesce(f.v, 'false'))
    else jsonb_build_object(m.name, case when m.name = 'signed' then coalesce(f.v, '"not_said"') else f.v end) end) c
  where p_fields ? m.field and m.form <> 'key'
$$;

create function life.at_path(p_answer jsonb, p_prefix jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_answer ? 'issues' then jsonb_set(p_answer, '{issues}', (select jsonb_agg(case when i #>> '{path,0}' in ('link_to', 'id', 'action') then i
    else jsonb_set(i, '{path}', p_prefix || (i -> 'path')) end order by n) from jsonb_array_elements(p_answer -> 'issues') with ordinality x (i, n))) else p_answer end
$$;

/* The kind under which a record is found: every entry of the log is an event. */
create function life.kind_word(p_kind text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_kind in ('decision', 'review', 'experience') then 'event' else p_kind end
$$;
create function life.table_of(p_kind text) returns regclass
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select k.table_name::regclass from life.marked_kinds() k where k.kind = life.kind_word(p_kind)
$$;

------------------------------------------------------------------------------------------------------------------------
-- Whose health an entry concerns, and what it is refused for
------------------------------------------------------------------------------------------------------------------------

/* {"persons": [...]}: those that were named, those of the records that the entry names, and the person of an entry for Health. Else the refusal. */
create function life.entry_persons(p_kind text, p_fields jsonb, p_persons uuid[]) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  c_named constant uuid[] := ops.marker_key(null, p_persons);
  v_all   uuid[] := c_named;
  v_row   jsonb;
  r       record;
begin
  for r in select * from (values (1, 'case', 'knowledge."case"', 'case_id'), (2, 'vehicle', 'life.vehicle', 'vehicle_id'), (3, 'contract', 'life.contract', 'contract_id'),
      (4, 'trip', 'life.trip', 'trip_id')) x (place, field, name, key) where p_fields ->> x.field is not null order by x.place loop
    execute format('select jsonb_build_object(''persons'', ops.marker_key(t.health_subject_id, t.health_also), ''state'', %s) from %s t where t.%I = $1',
      case r.field when 'case' then '(select e.state from life.event e where e.event_id = t.case_id)' else 'case when life.fact_support(t.evidence_id, t.support) is not null then t.state end' end,
      r.name, r.key) into v_row using (p_fields ->> r.field)::uuid;
    if v_row ->> 'state' is null then return '{"outcome": "not_found"}'; end if;
    if v_row ->> 'state' = 'withdrawn' then return ops.issue(jsonb_build_array(r.field), 'issue.withdrawn'); end if;
    if v_row -> 'persons' <> '[]' and exists (select 1 from unnest(v_all) x where not v_row -> 'persons' ? x::text) then
      return ops.issue(jsonb_build_array(r.field), 'issue.two_persons');
    end if;
    v_all := ops.marker_key(null, v_all || array(select x::uuid from jsonb_array_elements_text(v_row -> 'persons') x));
  end loop;
  if p_fields ->> 'service' = 'SVC-05' and v_all = '{}' then
    if p_fields ->> 'person' is null then return ops.issue('["service"]', 'issue.person_needed'); end if;
    v_all := array[(p_fields ->> 'person')::uuid];
  end if;
  if not v_all <@ ops.full_rights() then return '{"outcome": "denied"}'; end if;
  return jsonb_build_object('persons', to_jsonb(v_all));
end $$;

/* What supports a fact now: a document, a statement, or nothing that the caller may still read. */
create function life.fact_support(p_evidence uuid, p_support jsonb) returns text
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when bool_or(e.kind <> 'user_statement') then 'document' when count(*) > 0 then 'statement' end from source.evidence e
  where e.availability in ('available', 'unverified') and (e.evidence_id = p_evidence or p_support <> '{}' and e.evidence_id::text in (select value from jsonb_each_text(p_support)))
$$;

/* A number that its column cannot hold, or a text that is empty or too long for it. */
create function life.refuse_sizes(p_kind text, p_fields jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, life, pg_temp as $$
declare
  m record;
  n record;
begin
  for m in select * from life.entry_map(p_kind) x where p_fields ->> x.field is not null order by x.place loop
    if m.form = 'text' then
      if btrim(p_fields ->> m.field) = '' then return ops.issue(jsonb_build_array(m.field), 'issue.missing'); end if;
      if char_length(p_fields ->> m.field) > m.most then return ops.issue(jsonb_build_array(m.field), 'issue.out_of_range'); end if;
    end if;
    for n in select x -> 'path' as path, (x ->> 'value')::numeric as value from jsonb_array_elements(case
        when m.form = 'money' then jsonb_build_array(jsonb_build_object('path', jsonb_build_array(m.field, 'amount'), 'value', p_fields #> array[m.field, 'amount']))
        when m.form in ('number', 'signed_number') then jsonb_build_array(jsonb_build_object('path', jsonb_build_array(m.field), 'value', p_fields -> m.field))
        when m.form = 'rows' then (select coalesce(jsonb_agg(jsonb_build_object('path', jsonb_build_array(m.field, e.no - 1, 'amount'), 'value', e.v -> 'amount')), '[]')
          from jsonb_array_elements(p_fields -> m.field) with ordinality e (v, no))
        else '[]' end) x loop
      -- Money that came back is an expense below zero, and a balance can be below zero. Nothing else can.
      if n.value <> round(n.value, m.most) or abs(n.value) >= (case when p_kind = 'odometer' then 1e11 else 1e14 end) or n.value < 0 and m.form <> 'signed_number' and (p_kind, m.field) <> ('expense', 'amount') then
        return ops.issue(n.path, 'issue.out_of_range');
      end if;
    end loop;
  end loop;
  return null;
end $$;

/* Null, or why this entry cannot stand. p_but: the record itself when it is corrected. */
create function life.refuse_fields(p_kind text, p_fields jsonb, p_persons uuid[], p_but uuid) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  f       constant jsonb := p_fields;
  c_today constant date := life.today();
  v       jsonb;
  v_day   date;
  t       life.trip;
begin
  v := life.refuse_sizes(p_kind, f);
  if v is not null then return v; end if;
  v := life.entry_persons(p_kind, f, p_persons);
  if v ? 'outcome' then return v; end if;
  if f ->> 'person' is not null and not exists (select 1 from access.subject s where s.subject_id = (f ->> 'person')::uuid and s.state = 'active') then
    return ops.issue('["person"]', 'issue.not_allowed');
  end if;
  if f ->> 'case_part' is not null and f ->> 'case' is null then return ops.issue('["case_part"]', 'issue.part_needs_case'); end if;

  if p_kind = 'deadline' then
    if f ->> 'type' = 'health' then return ops.issue('["type"]', 'issue.use_health'); end if;
    if (f ->> 'remind_on')::date < c_today or (f ->> 'remind_on')::date > (f ->> 'due')::date then return ops.issue('["remind_on"]', 'issue.out_of_range'); end if;
    if f ->> 'repeats' is not null and f ->> 'due' is null then return ops.issue('["repeats"]', 'issue.due_needed'); end if;
  elsif p_kind = 'odometer' then
    if (f ->> 'on')::date > c_today then return ops.issue('["on"]', 'issue.date_in_future'); end if;
  elsif p_kind = 'points_balance' then
    if (f ->> 'as_of')::date > c_today then return ops.issue('["as_of"]', 'issue.date_in_future'); end if;
    if exists (select 1 from life.reward_statement s where s.state = 'entered' and s.reward_statement_id is distinct from p_but and life.plain_name(s.program) = life.plain_name(f ->> 'program')
        and life.plain_name(s.unit) <> life.plain_name(f ->> 'unit') and life.fact_support(s.evidence_id, s.support) is not null) then
      return ops.issue('["unit"]', 'issue.program_unit_differs');
    end if;
  elsif p_kind = 'contact' and f ->> 'birthday' is not null then
    -- Without a year the 29th of February is a day like any other.
    v_day := make_date(coalesce((f #>> '{birthday,year}')::integer, 2000), (f #>> '{birthday,month}')::integer, 1);
    if (f #>> '{birthday,day}')::integer > extract(day from v_day + interval '1 month' - interval '1 day')
        or f #>> '{birthday,year}' is not null and v_day + (f #>> '{birthday,day}')::integer - 1 > c_today then
      return ops.issue('["birthday"]', 'issue.out_of_range');
    end if;
  elsif p_kind = 'contract' then
    if (f ->> 'ends_on')::date < (f ->> 'starts_on')::date then return ops.issue('["ends_on"]', 'issue.out_of_range'); end if;
  elsif p_kind = 'trip_purpose' then
    select * into strict t from life.trip x where x.trip_id = (f ->> 'trip')::uuid;
    if t.support ? 'purpose' then return ops.issue('["purpose"]', 'issue.document_linked'); end if;
    if t.support ? 'verified_class' then return ops.issue('["class"]', 'issue.document_linked'); end if;
  end if;
  return null;
end $$;
create function life.refuse_entry(p_kind text, p_fields jsonb, p_persons uuid[]) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$ select life.refuse_fields(p_kind, p_fields, p_persons, null) $$;

------------------------------------------------------------------------------------------------------------------------
-- What may be the same
------------------------------------------------------------------------------------------------------------------------

create function life.similar_days() returns integer
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select coalesce((select (c.value #>> '{}')::integer from ops.config c where c.tenant_id = access.ctx_tenant() and c.key = 'similar.expense_days'
    and c.account_id is null and c.device_class is null and c.scope_ref is null), 3)
$$;

/* At most five records that may be the same as an entry with these fields: open items by life.similar_items, all others by what makes two of their kind the same. */
create function life.similar_records(p_kind text, p_fields jsonb, p_persons uuid[], p_but uuid default null) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  f           constant jsonb := p_fields;
  c_word      constant text := life.kind_word(p_kind);
  c_threshold constant real := life.name_threshold();
  c_zone      constant text := access.ctx_zone();
  v_persons   uuid[];
  v_day       date;
  v_same      text;       -- t: the record. $1: the fields. $2: the threshold of names.
  v_score     text := '0';
  v_on        text := 'null::date';
  v_amount    text := 'null::numeric';
  v_answer    jsonb;
begin
  -- An entry into a case, or for Health, concerns more persons than those that were named.
  v_answer := life.entry_persons(p_kind, f, p_persons);
  v_persons := case when v_answer ? 'persons' then array(select x::uuid from jsonb_array_elements_text(v_answer -> 'persons') x) else ops.marker_key(null, p_persons) end;
  if p_kind = 'deadline' then return life.similar_items(f ->> 'what', p_but, v_persons); end if;

  if c_word in ('event', 'case') then
    v_day := case when f ->> 'when' ~ '^\d{4}-\d\d-\d\d$' then (f ->> 'when')::date else ((f ->> 'when')::timestamptz at time zone c_zone)::date end;
    select coalesce(jsonb_agg(jsonb_build_object('kind', c_word, 'id', s.event_id, 'title', life.case_title(s.title, s.persons), 'date', s.day, 'amount', null, 'evidence', s.support)
        order by s.likeness desc, s.day desc nulls last, s.event_id), '[]') into v_answer
    from (select e.event_id, v.title, d.day, a.likeness, ops.marker_key(e.health_subject_id, e.health_also) as persons, u.support
      from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      left join knowledge."case" k on k.case_id = e.event_id
      cross join lateral (select case p_kind when 'case' then k.opened_on else life.entry_day(e.kind, v, c_zone) end as day) d
      cross join lateral (select coalesce(life.alike(life.plain_name(v.title), life.plain_name(f ->> 'what'), c_threshold), 0) as likeness) a
      cross join lateral (select case when exists (select 1 from life.event_evidence x join source.evidence s on s.evidence_id = x.evidence_id and s.kind <> 'user_statement'
        and s.availability in ('available', 'unverified') where x.event_id = e.event_id) then 'document' when e.person_wrote then 'statement' end as support) u
      where e.kind = p_kind and e.for_item_id is null and e.state <> 'withdrawn' and e.event_id is distinct from p_but and u.support is not null
        and (v_persons = '{}' or e.health_subject_id is null or ops.marker_key(e.health_subject_id, e.health_also) && v_persons)
        and case p_kind when 'case' then k.state = 'open' and a.likeness > 0
          -- One person, one service and one day. What was not said fits with every value.
          else (e.subject_id = (f ->> 'person')::uuid) is not false and (e.service_code = f ->> 'service') is not false and (d.day = v_day) is not false end
      order by a.likeness desc, d.day desc nulls last, e.event_id limit 5) s;
    return v_answer;
  end if;

  case p_kind
    when 'expense' then
      v_same := $q$t.currency = $1 #>> '{amount,currency}' and t.amount = ($1 #>> '{amount,amount}')::numeric and abs(t.purchased_on - ($1 ->> 'on')::date) <= life.similar_days()$q$;
      v_score := $q$-abs(t.purchased_on - ($1 ->> 'on')::date)$q$; v_on := 't.purchased_on'; v_amount := 't.amount';
    when 'odometer' then
      v_same := $q$t.vehicle_id = ($1 ->> 'vehicle')::uuid and t.read_on = ($1 ->> 'on')::date$q$; v_on := 't.read_on';
    when 'points_balance' then
      v_score := $q$life.likeness(t.program, $1 ->> 'program', $2)$q$; v_on := 't.as_of';
      v_same := v_score || $q$ > 0 and t.as_of = ($1 ->> 'as_of')::date and (life.likeness(t.holder, $1 ->> 'holder', $2) > 0) is not false$q$;
    when 'membership' then
      v_same := $q$life.likeness(t.issuer, $1 ->> 'issuer', $2) > 0$q$; v_on := 'coalesce(t.renews_on, t.expires_on)'; v_amount := 't.fee';
      v_score := $q$10 * life.likeness(t.program, $1 ->> 'program', $2) + life.likeness(t.issuer, $1 ->> 'issuer', $2)$q$;
    when 'contact' then
      v_score := $q$life.likeness(t.name, $1 ->> 'name', $2)$q$; v_same := v_score || ' > 0';
    when 'contract' then
      v_score := $q$life.likeness(t.counterparty, $1 ->> 'counterparty', $2)$q$; v_on := 't.starts_on'; v_amount := 't.rate';
      v_same := v_score || $q$ > 0 and (t.starts_on = ($1 ->> 'starts_on')::date) is not false$q$;
    when 'invoice' then
      v_score := $q$life.likeness(t.counterparty, $1 ->> 'counterparty', $2)$q$; v_on := 't.issued_on'; v_amount := 't.amount';
      v_same := v_score || $q$ > 0 and (life.plain_name(t.invoice_number) = life.plain_name($1 ->> 'number')
        or t.issued_on = ($1 ->> 'issued_on')::date and t.currency = $1 #>> '{amount,currency}' and t.amount = ($1 #>> '{amount,amount}')::numeric)$q$;
    when 'vehicle' then
      v_same := $q$(lower(t.tag) = lower($1 ->> 'tag') or life.plain_name(t.make) = life.plain_name($1 ->> 'make') and life.plain_name(t.model) = life.plain_name($1 ->> 'model')
        and (t.model_year = ($1 ->> 'year')::integer) is not false)$q$;
    when 'trip_purpose' then
      v_same := $q$t.trip_id = ($1 ->> 'trip')::uuid and num_nonnulls(t.purpose, t.verified_class) > 0$q$; v_on := 't.starts_on';
    else raise exception 'no search for records like a %', p_kind using errcode = '22023';
  end case;
  execute format($q$
    select coalesce(jsonb_agg(jsonb_build_object('kind', %1$L, 'id', s.id, 'title', life.case_title(left(life.record_title(%1$L, s.id), 500), s.persons), 'date', s.day,
      'amount', case when s.persons = '{}' and s.amount is not null then jsonb_build_object('amount', life.money_text(s.amount), 'currency', s.currency) end,
      'evidence', s.support) order by s.score desc, s.day desc nulls last, s.id), '[]')
    from (select t.%2$I as id, %3$s as score, %4$s as day, %5$s as amount, %6$s as currency, m.persons, u.support from %7$s t
      cross join lateral (select ops.marker_key(t.health_subject_id, t.health_also) as persons) m
      cross join lateral (select life.fact_support(t.evidence_id, %8$s) as support) u
      where t.state = 'entered' and t.%2$I is distinct from $3 and ($4 = '{}' or m.persons = '{}' or m.persons && $4) and (%9$s) and u.support is not null
      order by score desc, day desc nulls last, id limit 5) s$q$,
    p_kind, ops.key_column(life.table_of(p_kind)), v_score, v_on, v_amount, case when v_amount like 'null%' then 'null::text' else 't.currency' end, life.table_of(p_kind),
    case p_kind when 'odometer' then $q$'{}'$q$ else 't.support' end, v_same) into v_answer using f, c_threshold, p_but, v_persons;
  return v_answer;
end $$;

/* How alike two names are: null when one was not said, 0 when they are not alike. */
create function life.likeness(p_name text, p_other text, p_threshold real) returns real
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_name is not null and p_other is not null then coalesce(life.alike(life.plain_name(p_name), life.plain_name(p_other), p_threshold), 0) end
$$;

/* Whether a reading does not fit with another one of the same vehicle: fewer kilometres later, or two counts for one day. Neither counts then. */
create function life.odometer_conflict(p_reading uuid) returns boolean
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select exists (select 1 from life.odometer_reading r join life.odometer_reading x on x.vehicle_id = r.vehicle_id and x.reading_id <> r.reading_id and x.state = 'entered'
    where r.reading_id = p_reading and r.state = 'entered' and life.fact_support(x.evidence_id, '{}') is not null
      and (x.read_on = r.read_on and x.km <> r.km or x.read_on < r.read_on and x.km > r.km or x.read_on > r.read_on and x.km < r.km))
$$;

------------------------------------------------------------------------------------------------------------------------
-- The dates of a fact (Facts, rule 6, N315)
------------------------------------------------------------------------------------------------------------------------

/* The days of a period that a contract names, such as "90 days" or "3 months". Null when the text names none, or more than one. */
create function life.period_days(p_text text) returns integer
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select case when count(*) = 1 then min(x.m[1]::integer * case when x.m[2] ~ '^(w|周|星)' then 7 when x.m[2] ~ '^(m|个|月)' then 31 else 1 end) end
  from regexp_matches(lower(p_text), '(?<![\d.,])(\d{1,3})[\s-]*(days?|weeks?|months?|天|日|周|星期|个月|月)', 'g') x (m)
$$;

/* The dates that the values of a fact give, whether they have passed or not. leads: how many days before each reminder comes. */
create function life.fact_dates(p_kind text, r jsonb) returns table (type text, due date, title text, amount numeric, currency text, leads integer[], first_on date, every integer, unit text, counts_from text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select distinct 'points', (x ->> 'on')::date, concat_ws(', ', r ->> 'program', r ->> 'holder'), null::numeric, null, '{90}'::integer[], null::date, null::integer, null, null
  from jsonb_array_elements(r -> 'expiries') x where p_kind = 'points_balance'
  union all
  select 'birthday', life.yearly_day(b.day, life.today()), r ->> 'name', null, null, '{7}', b.day, 1, 'year', 'due'
  from (select make_date(2000, (r ->> 'birth_month')::integer, (r ->> 'birth_day')::integer) as day) b where p_kind = 'contact' and r ->> 'birth_month' is not null
  union all
  select 'contact', life.today() + (r ->> 'cadence_days')::integer, r ->> 'name', null, null, '{0}', null, (r ->> 'cadence_days')::integer, 'day', 'done'
  where p_kind = 'contact' and (r ->> 'keep_in_touch')::boolean
  union all
  select 'bill', (r ->> 'renews_on')::date, r ->> 'program', (r ->> 'fee')::numeric, r ->> 'currency', case when r ->> 'fee' is null then '{30}' else '{30,7}' end::integer[], null, null, null, null
  where p_kind = 'membership' and r ->> 'renews_on' is not null
  union all
  select 'contract', (r ->> 'expires_on')::date, r ->> 'program', null, null, '{60}', null, null, null, null
  where p_kind = 'membership' and r ->> 'renews_on' is null and r ->> 'expires_on' is not null
  union all
  select 'contract', (r ->> 'ends_on')::date, left(concat_ws(', ', r ->> 'counterparty', r ->> 'subject_matter'), 500), null, null,
    array[greatest(60, coalesce(life.period_days(r ->> 'notice_period') + 30, 60))], null, null, null, null
  where p_kind = 'contract' and r ->> 'ends_on' is not null
$$;

/* The days of the reminders. When all of them lie behind, today is the one. A birthday comes again, so its day is never moved. */
create function life.reminders_before(p_type text, p_due date, p_leads integer[]) returns date[]
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when p_type = 'birthday' then array[p_due - p_leads[1]]
    else coalesce((select array_agg(p_due - x order by x desc) from unnest(p_leads) x where p_due - x >= life.today()), array[life.today()]) end
$$;

/* One open item for each date of a fact that has not passed. p_only: these dates and no others, each as its type and its day. One that stands already for the same thing on the same day is named and not made again. What another record
   made is a date of that record, however alike the names are. Only the statements of one program speak of the same points. */
create function life.make_dates(p_kind text, p_id uuid, p_row jsonb, p_persons uuid[], p_evidence uuid, p_receipt uuid, p_only text[] default null) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_threshold constant real := life.name_threshold();
  v_answer    jsonb := '[]';
  v_days      date[];
  v_id        uuid;
  v_made      boolean;
  d           record;
begin
  for d in select * from life.fact_dates(p_kind, p_row) x where x.due >= life.today() and (p_only is null or x.type || x.due = any (p_only)) order by x.due, x.type loop
    select o.obligation_id into v_id from life.item o where o.state in ('open', 'waiting', 'pending_approval') and o.kind = d.type and life.local_day(o.due_on, o.due_at) = d.due
      and ops.marker_key(o.health_subject_id, o.health_also) = ops.marker_key(null, p_persons) and life.likeness(o.title, d.title, c_threshold) > 0
      and (o.made_from_id is null or p_kind = 'points_balance' and exists (select 1 from life.reward_statement s where s.reward_statement_id = o.made_from_id
        and life.plain_name(s.program) = life.plain_name(p_row ->> 'program') and life.plain_name(s.holder) is not distinct from life.plain_name(p_row ->> 'holder')))
    order by life.likeness(o.title, d.title, c_threshold) desc, o.obligation_id limit 1;
    v_made := not found;
    if v_made then
      v_days := life.reminders_before(d.type, d.due, d.leads);
      v_id := life.make_item(jsonb_build_object('title', d.title, 'kind', d.type, 'due_on', d.due, 'remind_on', v_days[1], 'amount', d.amount, 'currency', d.currency, 'repeat_every', d.every,
        'repeat_unit', d.unit, 'repeat_from', d.counts_from, 'repeat_anchor', d.first_on, 'made_from_id', p_id, 'made_from_kind', p_kind), p_persons, p_evidence, p_receipt);
      insert into life.reminder (tenant_id, obligation_id, for_date, lead_days, remind_on) select access.ctx_tenant(), v_id, d.due, d.due - x, x from unnest(v_days[2:]) x;
    end if;
    v_answer := v_answer || jsonb_build_object('id', v_id, 'type', d.type, 'due', d.due, 'made', v_made);
  end loop;
  return v_answer;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- Writing an entry
------------------------------------------------------------------------------------------------------------------------

/* What the signed-in person said, as the evidence of a record. */
create function life.state_it(p_record uuid, p_persons uuid[]) returns uuid
language sql set search_path = pg_catalog, life, pg_temp as $$
  insert into source.evidence (tenant_id, kind, stated_by, source_at, health_subject_id, health_also, written_for)
  select access.ctx_tenant(), 'user_statement', access.ctx_actor(), ops.clock_now(), k[1], nullif(k[2:], '{}'), p_record from (select ops.marker_key(null, p_persons)) x (k)
  returning evidence_id
$$;

-- What a statement said beside the values of a record stands in the version that it made, in the words of the contract.
-- The statement of a person names its item before the item is written.
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'subject_id,quiet}', 'subject_id,quiet,item_id}');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', 'subject_id uuid, quiet boolean)', 'subject_id uuid, quiet boolean, item_id uuid)');
select ops.swap_text('life.make_item(jsonb, uuid[], uuid, uuid)', '  v_due := life.local_day(v.due_on, v.due_at);', E'  v_id := coalesce(v.item_id, v_id);\n  v_due := life.local_day(v.due_on, v.due_at);');
select ops.swap_text('life.keep_version(regclass, text, jsonb, text, text, uuid)', $q$where f.key = any ($q$, $q$where f.key in ('said', 'remind_on') or f.key = any ($q$);

/* An entry of the log or a case. An instant is its start. A day without a time is its first and last day (N317). */
create function life.enter_event(p_kind text, p_fields jsonb, p_persons uuid[], p_id uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  f       constant jsonb := p_fields;
  c_day   constant boolean := f ->> 'when' ~ '^\d{4}-\d\d-\d\d$';
  c_start constant timestamptz := case when not c_day then f ->> 'when' end;
  c_first constant text := case when c_day then f ->> 'when' end;
  v_row   jsonb;
begin
  insert into life.event (tenant_id, event_id, subject_id, domain, kind, service_code, state, health_subject_id, health_also)
  values (access.ctx_tenant(), p_id, (f ->> 'person')::uuid, case when p_persons <> '{}' then 'health' else 'personal' end, p_kind, f ->> 'service', 'confirmed', p_persons[1], nullif(p_persons[2:], '{}'));
  insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, source_zone, fields, change_key, actor, actor_kind, receipt_id)
  values (access.ctx_tenant(), p_id, 1, f ->> 'what', 'confirmed', c_start, case when c_start is not null then access.ctx_zone() end,
    jsonb_strip_nulls(jsonb_build_object('first', c_first, 'last', c_first, 'note', f -> 'note')), 'event.created', access.ctx_actor(), access.ctx_kind(), p_receipt);
  insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), p_id, p_evidence, 'support', p_receipt);
  if p_kind = 'case' then
    insert into knowledge."case" (tenant_id, case_id, opened_on) values (access.ctx_tenant(), p_id, coalesce(c_first::date, (c_start at time zone access.ctx_zone())::date));
    execute format('select %s from knowledge."case" t where t.case_id = $1', ops.row_json('knowledge."case"')) into strict v_row using p_id;
    perform life.keep_version('knowledge."case"', 'case', v_row || jsonb_build_object('evidence_id', p_evidence), 'entered', null, p_receipt);
  elsif f ->> 'case' is not null then
    insert into knowledge.case_link (tenant_id, case_id, part, event_id, relation)
    values (access.ctx_tenant(), (f ->> 'case')::uuid, coalesce(f ->> 'case_part', case p_kind when 'decision' then 'decision' else 'timeline' end), p_id, 'entry');
  end if;
  perform report.log_change('event', p_id, 1, 'event.created', ops.clock_now(), p_persons[1]);
  perform ops.audit(p_operation, life.kind_word(p_kind), p_id, 'committed', 'entered', p_persons[1]);
end $$;

/* The fields in which a statement differs from the record that it was added to, in the order of the page. */
create function life.entry_differs(p_kind text, p_id uuid, p_fields jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  f       constant jsonb := p_fields;
  c_table constant regclass := life.table_of(p_kind);
  v_row   jsonb;
  v_said  jsonb;
  v_new   text[];
begin
  if p_kind = 'deadline' then
    v_new := array(select jsonb_object_keys(life.new_changes(p_id, f - 'person'))) || array(select 'person' from life.item o where o.obligation_id = p_id and (f ->> 'person')::uuid <> coalesce(o.subject_id, o.health_subject_id, gen_random_uuid()));
  elsif life.kind_word(p_kind) in ('event', 'case') then
    v_new := array(select x.field from life.event e join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      cross join lateral (values ('what', f ->> 'what' is distinct from v.title), ('person', (f ->> 'person')::uuid is distinct from e.subject_id), ('service', f ->> 'service' is distinct from e.service_code),
        ('when', case when f ->> 'when' ~ '^\d{4}-\d\d-\d\d$' then (f ->> 'when')::date is distinct from life.entry_day(e.kind, v, access.ctx_zone()) else (f ->> 'when')::timestamptz is distinct from v.starts_at end),
        ('note', f ->> 'note' is distinct from v.fields ->> 'note'),
        ('case', not exists (select 1 from knowledge.case_link l where l.event_id = e.event_id and l.case_id = (f ->> 'case')::uuid and l.decision = 'confirmed'))) x (field, differs)
      where e.event_id = p_id and x.differs and f ->> x.field is not null);
  else
    execute format('select %s from %s t where t.%I = $1', ops.row_json(c_table), c_table, ops.key_column(c_table)) into strict v_row using p_id;
    execute format('select to_jsonb(jsonb_populate_record(null::%s, $1))', c_table) into v_said using life.entry_values(p_kind, f);
    return (select coalesce(jsonb_agg(m.field order by m.place), '[]') from life.entry_map(p_kind) m where m.form <> 'key' and f ? m.field
      and exists (select 1 from jsonb_object_keys(life.entry_values(p_kind, jsonb_build_object(m.field, f -> m.field))) k where v_said -> k is distinct from v_row -> k));
  end if;
  return (select coalesce(jsonb_agg(x.field order by x.no), '[]') from unnest('{what,type,when,due,person,service,remind_on,amount,note,case,repeats}'::text[]) with ordinality x (field, no) where x.field = any (v_new));
end $$;

/* The statement is added to a record that stands. It makes the next version and changes no value there (N316). */
create function life.link_statement(p_kind text, p_fields jsonb, p_persons uuid[], p_link uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_word     constant text := life.kind_word(p_kind);
  c_table    constant regclass := life.table_of(p_kind);
  c_where    constant text := format('t.%I = $1', ops.key_column(c_table));
  v_persons  uuid[];
  v_person   uuid;
  v_marked   jsonb;
  v_evidence uuid;
  v_version  integer;
  v_row      jsonb;
  v_differs  jsonb;
  v          life.event_version;
begin
  select r.persons into v_persons from life.find_record(c_word, p_link::text) r;
  if not found then return '{"outcome": "not_found"}'; end if;
  if v_persons <> '{}' and not p_persons <@ v_persons then return ops.issue('["link_to"]', 'issue.two_persons'); end if;
  if not v_persons <@ ops.full_rights() then return '{"outcome": "denied"}'; end if;
  -- The record is marked before the words about the health of somebody stand in it.
  if v_persons = '{}' then
    foreach v_person in array p_persons loop
      v_marked := ops.mark_health(c_table, p_link, v_person);
      if v_marked ->> 'outcome' <> 'done' then return jsonb_build_object('outcome', v_marked -> 'outcome'); end if;
    end loop;
    v_persons := p_persons;
  end if;
  execute format('select t.row_version from %s t where %s for update', c_table, c_where) into v_version using p_link;
  if v_version is null then return '{"outcome": "not_found"}'; end if;
  v_evidence := coalesce(p_evidence, life.state_it(p_link, v_persons));
  v_differs := life.entry_differs(p_kind, p_link, p_fields);

  if c_word in ('event', 'case') then
    update life.event e set row_version = v_version + 1 where e.event_id = p_link;
    select * into strict v from life.event_version x where x.event_id = p_link and x.version_no = v_version;
    insert into life.event_version (tenant_id, event_id, version_no, title, state, starts_at, ends_at, source_zone, due_on, next_reminder_on, fields, change_key, actor, actor_kind, receipt_id)
    values (v.tenant_id, p_link, v_version + 1, v.title, v.state, v.starts_at, v.ends_at, v.source_zone, v.due_on, v.next_reminder_on, v.fields || jsonb_build_object('said', p_fields), 'event.linked',
      access.ctx_actor(), access.ctx_kind(), p_receipt);
    insert into life.event_evidence (tenant_id, event_id, evidence_id, role, receipt_id) values (access.ctx_tenant(), p_link, v_evidence, 'support', p_receipt);
  else
    if c_word = 'deadline' then
      perform life.keep_first(p_link);
    elsif not exists (select 1 from life.record_version x where x.record_kind = c_word and x.record_id = p_link and x.version_no = v_version) then
      execute format('select %s from %s t where %s', ops.row_json(c_table), c_table, c_where) into strict v_row using p_link;
      perform life.keep_version(c_table, c_word, v_row, 'found', null, null);
    end if;
    execute format('update %s t set row_version = $2 where %s', c_table, c_where) using p_link, v_version + 1;
    execute format('select %s from %s t where %s', ops.row_json(c_table), c_table, c_where) into strict v_row using p_link;
    if c_word = 'deadline' then v_row := v_row || jsonb_build_object('remind_on', life.next_reminder(p_link)); end if;
    perform life.keep_version(c_table, c_word, v_row || jsonb_build_object('evidence_id', v_evidence, 'said', p_fields), 'linked', null, p_receipt);
  end if;
  perform ops.audit(p_operation, c_word, p_link, 'committed', 'linked', v_persons[1]);
  return jsonb_build_object('kind', c_word, 'id', p_link, 'row_version', v_version + 1, 'disposition', 'linked', 'differs', v_differs, 'dates', '[]'::jsonb,
    'conflict', p_kind = 'odometer' and life.odometer_conflict(p_link));
end $$;

/* Writes an entry that life.refuse_entry let through, or adds it to p_link. p_evidence null: the statement of the signed-in person is written here.
   A record with exactly the same key gives held_already, and nothing of the entry stays. */
create function life.enter_record(p_kind text, p_fields jsonb, p_persons uuid[], p_link uuid, p_evidence uuid, p_receipt uuid, p_operation text) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  f          constant jsonb := p_fields;
  c_word     constant text := life.kind_word(p_kind);
  c_table    constant regclass := life.table_of(p_kind);
  v_persons  uuid[];
  v_id       uuid := gen_random_uuid();
  v_evidence uuid;
  v_version  integer := 1;
  v_dates    jsonb := '[]';
  v_row      jsonb;
  t          life.trip;
begin
  v_row := life.entry_persons(p_kind, f, p_persons);
  if v_row ? 'outcome' then return v_row; end if;
  v_persons := array(select x::uuid from jsonb_array_elements_text(v_row -> 'persons') x);
  if p_link is not null then return life.link_statement(p_kind, f, v_persons, p_link, p_evidence, p_receipt, p_operation); end if;
  begin
    if p_kind = 'trip_purpose' then v_id := f ->> 'trip'; end if;
    v_evidence := coalesce(p_evidence, life.state_it(v_id, v_persons));
    if c_word in ('event', 'case') then
      perform life.enter_event(p_kind, f, v_persons, v_id, v_evidence, p_receipt, p_operation);
    elsif p_kind = 'deadline' then
      perform life.make_item(jsonb_build_object('item_id', v_id, 'title', f -> 'what', 'kind', f -> 'type', 'due_on', f -> 'due', 'remind_on', f -> 'remind_on', 'amount', f #> '{amount,amount}',
        'currency', f #> '{amount,currency}', 'case_id', f -> 'case', 'subject_id', f -> 'person', 'repeat_every', f #> '{repeats,every}', 'repeat_unit', f #> '{repeats,unit}',
        'repeat_from', f #> '{repeats,from}'), v_persons, v_evidence, p_receipt);
      perform ops.audit(p_operation, 'deadline', v_id, 'committed', 'entered', v_persons[1]);
    elsif p_kind = 'trip_purpose' then
      select * into strict t from life.trip x where x.trip_id = v_id for update;
      v_version := life.write_version(c_table, p_kind, v_id, t.row_version, life.entry_values(p_kind, f), case when num_nonnulls(t.purpose, t.verified_class) = 0 then 'entered' else 'corrected' end,
        null, v_evidence, p_receipt, p_operation);
    else
      perform life.write_version(c_table, p_kind, v_id, null, life.entry_values(p_kind, f) || jsonb_build_object('health_subject_id', v_persons[1], 'health_also', nullif(v_persons[2:], '{}')),
        'entered', null, v_evidence, p_receipt, p_operation);
      execute format('select %s from %s t where t.%I = $1', ops.row_json(c_table), c_table, ops.key_column(c_table)) into strict v_row using v_id;
      v_dates := life.make_dates(p_kind, v_id, v_row, v_persons, v_evidence, p_receipt);
    end if;
  exception when unique_violation then
    return ops.issue(jsonb_build_array(case p_kind when 'vehicle' then 'tag' else (select m.field from life.entry_map(p_kind) m where m.place = 1) end), 'issue.held_already');
  end;
  return jsonb_build_object('kind', c_word, 'id', v_id, 'row_version', v_version, 'disposition', 'created', 'differs', '[]'::jsonb, 'dates', v_dates,
    'conflict', p_kind = 'odometer' and life.odometer_conflict(v_id));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The routes
------------------------------------------------------------------------------------------------------------------------

/* p: kind, fields, concerns_health_of. */
create function api.similar_records(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_persons constant uuid[] := array_remove(array[(p ->> 'concerns_health_of')::uuid], null);
  v_answer  jsonb;
begin
  perform access.require_route('rest:findSimilarRecords');
  v_answer := life.at_path(life.refuse_entry(p ->> 'kind', p -> 'fields', c_persons), '["fields"]');
  if v_answer is not null then return v_answer; end if;
  return ops.frame(ops.clock_now(), jsonb_build_object('similar', life.similar_records(p ->> 'kind', p -> 'fields', c_persons)));
end $$;

/* A receipt holds no value (section 07). So it keeps the version of each date that the answer names, and not its day. */
create function life.kept_answer(p_answer jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select p_answer || jsonb_build_object('dates', (select coalesce(jsonb_agg(d.value - 'due' || jsonb_build_object('version', o.row_version) order by d.ordinality), '[]')
    from jsonb_array_elements(p_answer -> 'dates') with ordinality d join life.item o on o.obligation_id = (d.value ->> 'id')::uuid))
$$;

/* The answer of a receipt with the days of its dates, read from the versions that it names. An item that was never changed has none yet. One that the caller may not read any more is left out. A birthday has its day from the time of the answer on. */
create function life.record_answer(p_answer jsonb) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_set(p_answer, '{data,dates}', (select coalesce(jsonb_agg(d.value - 'version' || jsonb_build_object('due', x.due) order by d.ordinality), '[]')
    from jsonb_array_elements(p_answer #> '{data,dates}') with ordinality d
    join life.item o on o.obligation_id = (d.value ->> 'id')::uuid
    left join life.record_version v on v.record_kind = 'deadline' and v.record_id = o.obligation_id and v.version_no = (d.value ->> 'version')::integer
    cross join lateral (select case when v.version_no is null then life.local_day(o.due_on, o.due_at)
      when d.value ->> 'type' = 'birthday' then life.yearly_day((v.fields ->> 'repeat_anchor')::date, life.local_day(null, (p_answer #>> '{data,committed_at}')::timestamptz))
      else life.local_day((v.fields ->> 'due_on')::date, (v.fields ->> 'due_at')::timestamptz) end as due) x
    where x.due is not null))
$$;

/* p: request_key, fingerprint, kind, fields, concerns_health_of, similar_seen, link_to. */
create function api.create_record(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'create_record';
  c_kind      constant text := p ->> 'kind';
  c_persons   constant uuid[] := array_remove(array[(p ->> 'concerns_health_of')::uuid], null);
  c_receipt   constant uuid := gen_random_uuid();
  v_answer    jsonb;
  v_similar   jsonb;
begin
  perform access.require_route('rest:createRecord');
  v_answer := ops.earlier_receipt(c_operation, p);
  if v_answer ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_answer is not null then return life.record_answer(v_answer); end if;
  -- Two entries of one kind come one after the other, so the second one sees the first.
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array('records', access.ctx_tenant(), life.kind_word(c_kind))::text, 0));
  v_answer := life.refuse_entry(c_kind, p -> 'fields', c_persons);
  if v_answer is null then
    v_similar := life.similar_records(c_kind, p -> 'fields', c_persons);
    if exists (select 1 from jsonb_array_elements(v_similar) x where not coalesce(p -> 'similar_seen', '[]') ? (x ->> 'id')) then
      return ops.stale(1, jsonb_build_object('similar', v_similar));
    end if;
    if p ->> 'link_to' is not null and not exists (select 1 from jsonb_array_elements(v_similar) x where x ->> 'id' = p ->> 'link_to') then
      return ops.issue('["link_to"]', 'issue.not_allowed');
    end if;
    v_answer := life.enter_record(c_kind, p -> 'fields', c_persons, (p ->> 'link_to')::uuid, null, c_receipt, c_operation);
  end if;
  if v_answer ->> 'outcome' = 'denied' then return ops.not_changeable(c_operation, life.kind_word(c_kind)); end if;
  if v_answer ? 'outcome' then return life.at_path(v_answer, '["fields"]'); end if;
  return life.record_answer(ops.keep_receipt(c_operation, p, c_receipt, 'committed', life.kept_answer(v_answer) || '{"ended_changes": []}',
    (select r.persons[1] from life.find_record(v_answer ->> 'kind', v_answer ->> 'id') r)));
end $$;

/* p: kind, search. The records that a field of an entry can name: the open ones first, then the newest. One that the caller may not read is left out without a word. */
create function api.record_choices(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_kind   constant text := p ->> 'kind';
  c_today  constant date := life.today();
  c_search constant text := life.plain_name(p ->> 'search');
  v_rows   jsonb;
begin
  perform access.require_route('rest:findRecordChoices');
  select jsonb_agg(jsonb_build_object('kind', c_kind, 'id', s.id, 'title', life.case_title(s.title, s.persons), 'state', s.state, 'date', s.day, 'about_health', s.persons <> '{}')
    order by s.state desc, s.day desc nulls last, s.title, s.id) into v_rows
  from (select x.id, left(x.title, 500) as title, case when x.closed then 'closed' else 'open' end as state, x.day, x.persons from (
      select v.vehicle_id as id, coalesce(v.tag, concat_ws(' ', v.make, v.model, v.model_year)) as title, false as closed, null::date as day, ops.marker_key(v.health_subject_id, v.health_also) as persons
      from life.vehicle v where c_kind = 'vehicle' and v.state = 'entered' and life.fact_support(v.evidence_id, v.support) is not null
      union all
      select c.contract_id, c.counterparty, coalesce(c.ends_on < c_today, false), c.starts_on, ops.marker_key(c.health_subject_id, c.health_also)
      from life.contract c where c_kind = 'contract' and c.state = 'entered' and life.fact_support(c.evidence_id, c.support) is not null
      union all
      select t.trip_id, coalesce(nullif(concat_ws(' - ', t.origin_label, t.destination), ''), t.traveller, t.starts_on::text), false, t.starts_on, ops.marker_key(t.health_subject_id, t.health_also)
      from life.trip t where c_kind = 'trip' and t.state = 'entered' and life.fact_support(t.evidence_id, t.support) is not null
      union all
      select k.case_id, v.title, k.state = 'closed', k.opened_on, ops.marker_key(e.health_subject_id, e.health_also)
      from knowledge."case" k join life.event e on e.event_id = k.case_id and e.state <> 'withdrawn' join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
      where c_kind = 'case') x
    where c_search is null or c_search = '' or strpos(life.plain_name(x.title), c_search) > 0
    order by state desc, x.day desc nulls last, title, x.id limit 51) s;
  return ops.frame(ops.clock_now(), jsonb_build_object('choices', coalesce(v_rows - 50, '[]'), 'more', coalesce(jsonb_array_length(v_rows), 0) > 50));
end $$;

select ops.swap_text('access.marking_routes()', $q$'rest:changeItem'$q$, $q$'rest:changeItem', 'rest:createRecord'$q$);

grant execute on function life.entry_map(text), life.entry_values(text, jsonb), life.at_path(jsonb, jsonb), life.table_of(text), life.kind_word(text), life.entry_persons(text, jsonb, uuid[]),
  life.fact_support(uuid, jsonb), life.refuse_sizes(text, jsonb), life.refuse_fields(text, jsonb, uuid[], uuid), life.refuse_entry(text, jsonb, uuid[]), life.similar_days(),
  life.similar_records(text, jsonb, uuid[], uuid), life.likeness(text, text, real), life.odometer_conflict(uuid), life.period_days(text), life.fact_dates(text, jsonb),
  life.reminders_before(text, date, integer[]), life.make_dates(text, uuid, jsonb, uuid[], uuid, uuid, text[]), life.state_it(uuid, uuid[]),
  life.enter_event(text, jsonb, uuid[], uuid, uuid, uuid, text), life.entry_differs(text, uuid, jsonb), life.link_statement(text, jsonb, uuid[], uuid, uuid, uuid, text),
  life.enter_record(text, jsonb, uuid[], uuid, uuid, uuid, text), life.kept_answer(jsonb), life.record_answer(jsonb), api.similar_records(jsonb), api.create_record(jsonb), api.record_choices(jsonb) to aidar_app;

drop function ops.swap_text(regprocedure, text, text);
