-- XO-02: the marks that a source itself carries (Data Design 09, Urgent notices, rules 1 to 7). Everybody can send a mail that
-- calls itself urgent. So the mark of a mail raises a notice only when the mailbox belongs to one person's health. Elsewhere
-- it is a line without content for the owner of the source, who can also say that the marks of this sender do not count.

set local role aidar_ddl;

alter table source.evidence add column sender_calls_urgent boolean not null default false;
select ops.open_columns('source.evidence', '{sender_calls_urgent}');
grant update (sender_calls_urgent) on source.evidence to aidar_app;

-- sender_key: a digest of the connection and the address. The address itself is stored nowhere.
alter table life.urgent_notice
  add column sender_key text check (sender_key ~ '^[0-9a-f]{64}$'),
  add column sender_domain text check (char_length(sender_domain) between 1 and 253),
  add constraint sender_pair check ((sender_key is null) = (sender_domain is null));
select ops.open_columns('life.urgent_notice', '{sender_key, sender_domain}');

alter table ops.exception
  add column attachment_ref text check (char_length(attachment_ref) between 1 and 200),
  add column sender_key text check (sender_key ~ '^[0-9a-f]{64}$'),
  add column sender_domain text check (char_length(sender_domain) between 1 and 253),
  add constraint sender_pair check ((sender_key is null) = (sender_domain is null)),
  add constraint attachment_of_mail check (attachment_ref is null or sender_key is not null),
  add constraint sender_of_mark check (sender_key is null or kind = 'marked_urgent_unplaced');
select ops.open_columns('ops.exception', '{attachment_ref, sender_key, sender_domain}');

-- One line for each item of a mail, whatever the revision of the reading, and one for each revision of a file.
drop index ops.exception_urgent;
create unique index exception_urgent_mail on ops.exception (tenant_id, connection_id, source_ref, attachment_ref) nulls not distinct
  where kind = 'marked_urgent_unplaced' and sender_key is not null;
create unique index exception_urgent_file on ops.exception (tenant_id, connection_id, source_ref, source_revision)
  where kind = 'marked_urgent_unplaced' and sender_key is null;
drop index ops.exception_reference;
create unique index exception_reference on ops.exception (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision)
  nulls not distinct where state = 'open' and source_ref is not null and kind <> 'marked_urgent_unplaced';

/* Replaces a text that stands exactly once in a function. */
create function ops.swap_text(p_function regprocedure, p_was text, p_now text) returns void language plpgsql as $$
declare v_text text := pg_get_functiondef(p_function);
begin
  if array_length(string_to_array(v_text, p_was), 1) <> 2 then raise exception '% has another text than expected: %', p_function, p_was; end if;
  execute replace(v_text, p_was, p_now);
end $$;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.prosrc like '%where state = ''open'' and source_ref is not null%' loop
    perform ops.swap_text(f, 'where state = ''open'' and source_ref is not null',
      'where state = ''open'' and source_ref is not null and kind <> ''marked_urgent_unplaced''');
  end loop;
end $$;

/* Marked words as plain text: no control, direction or invisible character, and no address that a screen could offer to open. */
create function life.plain_words(p_text text) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp as $$
  select nullif(btrim(left(btrim(regexp_replace(regexp_replace(
    regexp_replace(p_text, U&'[\0001-\0020\007F-\00A0\00AD\034F\061C\115F\1160\17B4\17B5\180B-\180F\2000-\200F\2028-\202F\205F-\206F\2800\3000\3164\FE00-\FE0F\FEFF\FFA0\FFF9-\FFFB\+0E0000-\+0E0FFF]+', ' ', 'g'),
    '([a-z][a-z0-9+.-]*://|www\.)[^ ]+|(mailto|tel|sms|javascript|data):[^ ]+|[^ @<>"(]+@[^ @<>")]+|([a-z0-9-]+\.)+[a-z]{2,}(:[0-9]+)?/[^ ]*', '[address removed]', 'gi'),
    ' +', ' ', 'g')), 500)), '')
$$;

/* What is wrong with the input of submit_event as a mark. Null: nothing. It is asked before anything is stored. */
create function life.check_mark(p_input jsonb, p_kind text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare
  v_mark  constant jsonb := nullif(p_input -> 'urgent_mark', 'null');
  v_event constant boolean := nullif(p_input -> 'event', 'null') is not null;
begin
  if v_event and v_mark is not null then return ops.issue('["urgent_mark"]', 'issue.mark_apart');
  elsif not v_event and v_mark is null then return ops.issue('["event"]', 'issue.missing');
  elsif p_kind <> 'mail' and p_input -> 'source' ->> 'attachment_ref' is not null then
    return ops.issue('["source", "attachment_ref"]', 'issue.not_allowed');
  elsif v_mark is null then return null;
  elsif p_kind = 'mail' and v_mark ->> 'marked_by' is null then return ops.issue('["urgent_mark", "marked_by"]', 'issue.missing');
  elsif p_kind = 'mail' and v_mark ->> 'marked_by' !~ '^[^[:space:]@<>"]{1,64}@[A-Za-z0-9.-]{1,253}$' then
    return ops.issue('["urgent_mark", "marked_by"]', 'issue.bad_format');
  elsif num_nonnulls(v_mark -> 'locator' ->> 'page', v_mark -> 'locator' ->> 'position', v_mark -> 'locator' ->> 'label') = 0 then
    return ops.issue('["urgent_mark", "locator"]', 'issue.missing');
  elsif life.plain_words(v_mark ->> 'source_words') is null then return ops.issue('["urgent_mark", "source_words"]', 'issue.bad_format');
  elsif (v_mark ->> 'issued_at')::timestamptz > ops.clock_now() + interval '5 minutes' then
    return ops.issue('["urgent_mark", "issued_at"]', 'issue.out_of_range');
  end if;
  return null;
end $$;

-- The senders whose marks do not count: one setting each, of the account that owns the connection.
create function source.sender_muted(p_connection uuid, p_sender text) returns boolean
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select exists (select 1 from ops.config x where x.key = 'urgent.muted_sender' and x.scope_ref = p_connection || '/' || p_sender
    and x.value -> 'muted' = 'true')
$$;
/* Later marks of this sender raise nothing. False: 200 senders of the connection are muted, and nothing was changed. */
create function source.mute_sender(p_connection uuid, p_sender text, p_domain text) returns boolean
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare c source.connection;
begin
  perform pg_advisory_xact_lock(hashtextextended('muted/' || p_connection, 0));
  if source.sender_muted(p_connection, p_sender) then return true; end if;
  if (select count(*) from ops.config x where x.key = 'urgent.muted_sender' and x.scope_ref like p_connection || '/%'
      and x.value -> 'muted' = 'true') >= 200 then
    return false;
  end if;
  select * into strict c from source.connection x where x.connection_id = p_connection;
  update ops.config x set value = jsonb_build_object('domain', p_domain, 'muted', true), row_version = x.row_version + 1, updated_at = ops.clock_now()
  where x.key = 'urgent.muted_sender' and x.scope_ref = p_connection || '/' || p_sender;
  if not found then
    insert into ops.config (tenant_id, account_id, key, scope_ref, value, health_subject_id)
      values (access.ctx_tenant(), c.owner_account_id, 'urgent.muted_sender', p_connection || '/' || p_sender,
              jsonb_build_object('domain', p_domain, 'muted', true), c.health_subject_id);
  end if;
  return true;
end $$;

/* Takes a mark that stands alone. The caller holds the lock of the item, knows its evidence and has checked the input. */
create function life.record_mark(p jsonb, c source.connection, p_evidence uuid, p_marker uuid, p_usable boolean, p_business bytea) returns jsonb
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  c_operation constant text := 'submit_event';
  v_source   constant jsonb := p -> 'input' -> 'source';
  v_mark     constant jsonb := p -> 'input' -> 'urgent_mark';
  v_kind     constant text := v_mark ->> 'kind';
  v_mail     constant boolean := c.kind = 'mail';
  v_ref      constant text := v_source ->> 'message_ref';
  v_item     constant text := v_source ->> 'attachment_ref';
  v_writable constant uuid[] := access.ctx_subjects('health.write');
  v_receipt  constant uuid := gen_random_uuid();
  v_address  text;
  v_domain   text;
  v_sender   text;
  v_file     uuid;                                     -- the file and the place of this revision among its revisions
  v_no       integer;
  v_reason   text;
  v_notice   uuid;
  v_new      boolean;
  v_locator  uuid;
  v_key      text;
  v_result   jsonb;
begin
  if not p_usable then
    perform ops.audit(c_operation, 'request', null, 'held', 'source_unavailable', p_marker);
    return ops.keep_receipt(c_operation, p, v_receipt, 'held',
      '{"event_id": null, "row_version": null, "disposition": "held", "reason": "source_unavailable", "resend": null}', p_marker);
  end if;
  if v_mail then
    v_address := lower(v_mark ->> 'marked_by');
    v_domain := split_part(v_address, '@', 2);
    v_sender := encode(sha256(convert_to(c.connection_id || '/' || v_address, 'utf8')), 'hex');
  else
    select r.drive_item_id, r.revision_no into strict v_file, v_no from source.evidence e
    join source.item_revision r on r.item_revision_id = e.item_revision_id where e.evidence_id = p_evidence;
  end if;

  if v_mail and source.sender_muted(c.connection_id, v_sender) then
    update source.evidence e set sender_calls_urgent = true where e.evidence_id = p_evidence and not e.sender_calls_urgent;
    v_reason := 'muted_sender';
  else
    -- The owner of a mailbox is not the person of its mails: the result of a child or a parent comes to the same mailbox.
    v_reason := case
      when v_kind = 'vehicle_safety' then 'owner_needed'
      when p_marker is null or v_mail and p_marker is distinct from c.health_subject_id then
        case when cardinality(v_writable) = 0 then 'no_health_right' else 'owner_needed' end
      when p_marker <> all (v_writable) then 'no_health_right' end;
  end if;

  if v_reason in ('owner_needed', 'no_health_right') then
    -- A line says that something was marked urgent and nothing else. It has no marker, so only its owner finds it.
    if p_marker <> all (v_writable) then p_marker := null; end if;
    if v_mail then
      insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, source_revision, attachment_ref, evidence_id, reason,
                                 next_action, owner_account_id, sender_key, sender_domain)
        values (access.ctx_tenant(), 'marked_urgent_unplaced', 'message', c.connection_id, v_ref, v_source ->> 'revision', v_item, p_evidence, v_reason,
                'review.' || v_reason, c.owner_account_id, v_sender, v_domain) on conflict do nothing;
    elsif not exists (select 1 from ops.exception x join source.evidence e on e.evidence_id = x.evidence_id
        join source.item_revision r on r.item_revision_id = e.item_revision_id
        where x.kind = 'marked_urgent_unplaced' and r.drive_item_id = v_file and r.revision_no >= v_no) then
      update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'replaced'
      from source.evidence e join source.item_revision r on r.item_revision_id = e.item_revision_id
      where e.evidence_id = x.evidence_id and x.kind = 'marked_urgent_unplaced' and x.state = 'open' and r.drive_item_id = v_file;
      insert into ops.exception (tenant_id, kind, object_kind, connection_id, source_ref, source_revision, evidence_id, reason, next_action, owner_account_id)
        values (access.ctx_tenant(), 'marked_urgent_unplaced', 'file', c.connection_id, v_ref, v_source ->> 'revision', p_evidence, v_reason,
                'review.' || v_reason, c.owner_account_id) on conflict do nothing;
    end if;
    perform ops.audit(c_operation, 'request', null, 'held', v_reason, p_marker);
    return ops.keep_receipt(c_operation, p, v_receipt, 'held', jsonb_build_object('event_id', null, 'row_version', null, 'disposition', 'held',
      'reason', v_reason, 'resend', null), p_marker);
  end if;

  if v_reason is null then
    v_key := concat_ws('/', v_kind, c.connection_id, encode(sha256(convert_to(
      jsonb_build_array(v_ref, v_item, case when not v_mail then v_source ->> 'revision' end)::text, 'utf8')), 'hex'));
    select n.notice_id into v_notice from life.urgent_notice n where n.notice_key = v_key and n.health_subject_id = p_marker;
    if v_notice is null and not v_mail then
      -- A revision that comes late raises nothing when a newer one carries the mark.
      select n.notice_id into v_notice from life.urgent_notice n join source.evidence e on e.evidence_id = n.evidence_id
      join source.item_revision r on r.item_revision_id = e.item_revision_id
      where r.drive_item_id = v_file and r.revision_no > v_no and n.kind = v_kind and n.health_subject_id = p_marker
      order by r.revision_no desc limit 1;
    end if;
    v_new := v_notice is null;
    v_notice := coalesce(v_notice, gen_random_uuid());
  end if;
  v_result := ops.keep_receipt(c_operation, p, v_receipt, 'committed',
    jsonb_build_object('event_id', null, 'row_version', null, 'disposition', 'noted')
      || case when v_notice is null then '{}'::jsonb else jsonb_build_object('notice_id', v_notice) end, p_marker);

  if v_new then
    if not v_mail then
      with old as (
        update life.urgent_notice n set state = 'replaced', row_version = n.row_version + 1
        from source.evidence e join source.item_revision r on r.item_revision_id = e.item_revision_id
        where e.evidence_id = n.evidence_id and r.drive_item_id = v_file and n.kind = v_kind and n.state = 'open' and n.health_subject_id = p_marker
        returning n.notice_id)
      insert into life.urgent_notice_event (tenant_id, notice_id, event_no, kind, from_state, to_state, actor, actor_kind, evidence_id)
        select access.ctx_tenant(), o.notice_id, (select max(x.event_no) + 1 from life.urgent_notice_event x where x.notice_id = o.notice_id),
          'replaced', 'open', 'replaced', access.ctx_actor(), access.ctx_kind(), p_evidence from old o;
    end if;
    insert into source.locator (tenant_id, evidence_id, page, position, label)
      values (access.ctx_tenant(), p_evidence, (v_mark -> 'locator' ->> 'page')::integer, v_mark -> 'locator' ->> 'position', v_mark -> 'locator' ->> 'label')
      returning locator_id into v_locator;
    insert into life.urgent_notice (tenant_id, notice_id, notice_key, kind, source_words, marked_by_kind, marked_by_name, evidence_id, locator_id,
                                    record_kind, record_id, issued_at, receipt_id, health_subject_id, sender_key, sender_domain)
      values (access.ctx_tenant(), v_notice, v_key, v_kind, life.plain_words(v_mark ->> 'source_words'), case when v_mail then 'sender' else 'source' end,
              case when v_mail then left(v_domain, 200) else left(life.plain_words(v_mark ->> 'marked_by'), 200) end, p_evidence, v_locator,
              'evidence', p_evidence, (v_mark ->> 'issued_at')::timestamptz, v_receipt, p_marker, v_sender, v_domain);
    insert into life.urgent_notice_event (tenant_id, notice_id, event_no, kind, to_state, actor, actor_kind, evidence_id)
      values (access.ctx_tenant(), v_notice, 1, 'raised', 'open', access.ctx_actor(), access.ctx_kind(), p_evidence);
  end if;
  if v_notice is not null then
    update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'filed'
    where x.kind = 'marked_urgent_unplaced' and x.state = 'open' and x.connection_id = c.connection_id and x.source_ref = v_ref
      and x.attachment_ref is not distinct from v_item and (v_mail or x.source_revision = v_source ->> 'revision');
  end if;
  insert into source.source_event (tenant_id, connection_id, message_ref, message_revision, attachment_ref, occurrence, receipt_id, health_subject_id)
    values (access.ctx_tenant(), c.connection_id, v_ref, v_source ->> 'revision', v_item, 'mark:' || v_kind, v_receipt, p_marker)
    on conflict do nothing;
  update ops.exception x set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'committed_later'
  where x.state = 'open' and x.kind = 'refused_write' and x.business_key = p_business and x.health_subject_id is not distinct from p_marker;
  perform ops.audit(c_operation, case when v_notice is null then 'request' else 'urgent_notice' end, v_notice, 'committed',
    coalesce(v_reason, 'urgent_mark'), p_marker);
  return v_result;
end $$;

select ops.swap_text('life.record_event(jsonb)', $was$  v_receipt  uuid := gen_random_uuid();$was$, $now$  v_mark     boolean := nullif(p -> 'input' -> 'urgent_mark', 'null') is not null;
  v_receipt  uuid := gen_random_uuid();$now$);
select ops.swap_text('life.record_event(jsonb)', $was$  -- The marker comes first, so that$was$, $now$  if v_mark then
    v_business := sha256(convert_to(jsonb_build_array('urgent_mark', v_source ->> 'binding', v_source ->> 'message_ref', v_source ->> 'attachment_ref')::text, 'utf8'));
  end if;
  -- The marker comes first, so that$now$);
select ops.swap_text('life.record_event(jsonb)', $was$    -- A file is known from the sweep of its drive.$was$, $now$    if v_mark then perform pg_advisory_xact_lock(hashtextextended('message/' || c.connection_id || '/' || (v_source ->> 'message_ref'), 0)); end if;
    -- A file is known from the sweep of its drive.$now$);
select ops.swap_text('life.record_event(jsonb)', $was$  if v_evidence is null and c.kind = 'mail' then
    insert$was$, $now$  v_result := life.check_mark(p -> 'input', c.kind);
  if v_result is not null then return v_result; end if;
  if v_mark and v_evidence is null and v_marker is not null and v_marker <> all (access.ctx_subjects('health.write')) then
    perform ops.audit(c_operation, 'connection', null, 'denied', 'no_health_right');
    return '{"outcome": "denied"}';
  end if;

  if v_evidence is null and c.kind = 'mail' then
    insert$now$);
select ops.swap_text('life.record_event(jsonb)', $was$  -- Only an event with the same marker is taken:$was$, $now$  if v_mark then return life.record_mark(p, c, v_evidence, v_marker, v_usable, v_business); end if;

  -- Only an event with the same marker is taken:$now$);
select ops.swap_text('life.record_event(jsonb)', $was$message_ref, message_revision, occurrence, event_id$was$, $now$message_ref, message_revision, attachment_ref, occurrence, event_id$now$);
select ops.swap_text('life.record_event(jsonb)', $was$v_source ->> 'revision', left(encode(v_business, 'hex'), 32)$was$, $now$v_source ->> 'revision', v_source ->> 'attachment_ref', left(encode(v_business, 'hex'), 32)$now$);

-- In the counts of a reading that a person asked for, a mark is no entry, and one that is held is a thing of its own.
select ops.swap_text('api.submit_event(jsonb)', $was$  v_mark := source.read_mark(v_binding, p -> 'input' -> 'source' ->> 'message_ref', v_new ->> 'kind', v_new ->> 'instance_ref', v_new ->> 'term_end');$was$,
  $now$  v_mark := case when nullif(v_new, 'null') is null
    then source.read_mark(v_binding, p -> 'input' -> 'source' ->> 'message_ref', 'urgent_mark', p -> 'input' -> 'source' ->> 'attachment_ref')
    else source.read_mark(v_binding, p -> 'input' -> 'source' ->> 'message_ref', v_new ->> 'kind', v_new ->> 'instance_ref', v_new ->> 'term_end') end;$now$);
select ops.swap_text('api.submit_event(jsonb)', $was$<> 'unchanged'$was$, $now$not in ('unchanged', 'noted')$now$);

-- The answer of the person: the line is closed, and with sender_counts false later marks of this sender raise nothing.
select ops.swap_text('api.close_exception(jsonb)', $was$  update ops.exception e set state = 'resolved', closed_at = coalesce$was$, $now$  if p ->> 'sender_counts' is not null then
    if x.sender_key is null or p ->> 'reason' not in ('not_urgent', 'no_mark_in_source') then return ops.issue('["sender_counts"]', 'issue.not_allowed'); end if;
    if not (p ->> 'sender_counts')::boolean then
      if exists (select 1 from source.connection c where c.connection_id = x.connection_id and c.health_subject_id is not null
          and c.health_subject_id <> all (access.ctx_subjects('health.write'))) then
        return ops.issue('["sender_counts"]', 'issue.not_allowed');
      elsif not source.mute_sender(x.connection_id, x.sender_key, x.sender_domain) then
        return ops.issue('["sender_counts"]', 'issue.out_of_range');
      end if;
    end if;
  end if;
  update ops.exception e set state = 'resolved', closed_at = coalesce$now$);

create function api.unmute_sender(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_earlier jsonb;
  c source.connection;
begin
  perform access.require_route('rest:unmuteSender');
  v_earlier := ops.earlier_receipt('unmute_sender', p);
  if v_earlier ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_earlier is not null then return v_earlier; end if;
  select * into c from source.connection x where x.connection_id::text = p ->> 'id' and x.owner_account_id = access.ctx_actor();
  if not found then return '{"outcome": "not_found"}'; end if;
  perform pg_advisory_xact_lock(hashtextextended('muted/' || c.connection_id, 0));
  update ops.config x set value = jsonb_set(x.value, '{muted}', 'false'), row_version = x.row_version + 1, updated_at = ops.clock_now()
  where x.key = 'urgent.muted_sender' and x.scope_ref = c.connection_id || '/' || (p ->> 'key') and x.value -> 'muted' = 'true';
  if not found then return '{"outcome": "not_found"}'; end if;
  perform ops.audit('unmute_sender', 'connection', c.connection_id, 'committed', null, c.health_subject_id);
  return ops.keep_receipt('unmute_sender', p, gen_random_uuid(), 'committed',
    jsonb_build_object('source_id', c.connection_id, 'key', p ->> 'key'), c.health_subject_id);
end $$;

select ops.swap_text('source.describe_source(source.connection, timestamptz)', $was$    'limited', coalesce(u.inbox and not u.knowledge, false),$was$,
  $now$    'limited', coalesce(u.inbox and not u.knowledge, false))
    || case when c.kind = 'mail' then jsonb_build_object('muted_senders', (select coalesce(jsonb_agg(jsonb_build_object(
        'key', split_part(x.scope_ref, '/', 2), 'domain', x.value -> 'domain', 'since', x.updated_at) order by x.updated_at desc, x.scope_ref), '[]')
      from ops.config x where x.key = 'urgent.muted_sender' and x.scope_ref like c.connection_id || '/%' and x.value -> 'muted' = 'true')) else '{}' end
    || jsonb_build_object($now$);

/* Home shows the three oldest lines of the mails of one connection, and the others as their number. The lists and counts hold all. */
create function ops.home_urgent() returns jsonb
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  with line as (
    select u.one, u.place, x.connection_id, c.account_alias,
      case when x.sender_key is not null then row_number() over (partition by x.connection_id, x.sender_key is null order by x.first_seen, x.exception_id) end as age
    from jsonb_array_elements(ops.unfiled_urgent()) with ordinality u (one, place)
    join ops.exception x on x.exception_id = (u.one ->> 'exception_id')::uuid
    join source.connection c on c.connection_id = x.connection_id
  ), more as (
    select l.connection_id, l.account_alias, count(*) as n from line l where l.age > 3 group by 1, 2
  )
  select case when exists (select 1 from line) then jsonb_build_object('unfiled_urgent',
      (select jsonb_agg(l.one order by l.place) from line l where l.age is null or l.age <= 3)) else '{}' end
    || case when exists (select 1 from more) then jsonb_build_object('unfiled_urgent_more',
      (select jsonb_agg(jsonb_build_object('source_id', m.connection_id, 'source_alias', m.account_alias, 'count', m.n)
        order by m.account_alias collate "C", m.connection_id) from more m)) else '{}' end
$$;
select ops.swap_text('api.home(jsonb)', $was$  v_urgent := ops.unfiled_urgent();$was$, $now$  v_urgent := ops.home_urgent();$now$);
select ops.swap_text('api.home(jsonb)', $was$case when v_urgent is null then '{}'::jsonb else jsonb_build_object('unfiled_urgent', v_urgent) end$was$, $now$v_urgent$now$);

-- The evidence of a record: a mail by the day it was received, everything else by the date that it names.
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $was$x.linked_at, s.kind, r.name_label,$was$, $now$x.linked_at, s.kind, s.source_at, s.sender_calls_urgent, r.name_label,$now$);
select ops.swap_text('life.event_detail(uuid, timestamptz, text)', $was$'revision', l -> 'file_revision', 'available', l -> 'available')$was$, $now$'revision', l -> 'file_revision', 'available', l -> 'available')
        || case when l ->> 'kind' = 'mail_reference' then jsonb_build_object('received_at', l -> 'source_at') else jsonb_build_object('document_date', l -> 'document_date') end
        || case when (l ->> 'sender_calls_urgent')::boolean then '{"sender_calls_urgent": true}'::jsonb else '{}' end$now$);

grant execute on function life.plain_words(text), life.check_mark(jsonb, text), source.sender_muted(uuid, text), source.mute_sender(uuid, text, text),
  life.record_mark(jsonb, source.connection, uuid, uuid, boolean, bytea), api.unmute_sender(jsonb), ops.home_urgent() to aidar_app;

drop function ops.swap_text(regprocedure, text, text);
