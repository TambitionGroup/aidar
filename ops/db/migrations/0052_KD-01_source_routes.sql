-- KD-01: the sources of a person, what a choice of folders would do, and the choice itself (API contract 05C, Sources and
-- folders). Only the account that owns a source sees or changes it. A preview does what the change does and takes it back,
-- so the two cannot differ.

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- The list
------------------------------------------------------------------------------------------------------------------------

create function source.describe_source(c source.connection, p_now timestamptz) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with root as materialized (
    select b.*, d.logical_destination, d.subject_id from source.drive_binding b
    left join source.folder_binding d on d.tenant_id = b.tenant_id and d.drive_binding_id = b.drive_binding_id and d.state = 'active'
    where b.connection_id = c.connection_id and b.state <> 'removed'
  ), use as (
    select bool_or(r.knowledge_enabled) as knowledge, bool_or(r.logical_destination is not null) as inbox,
           bool_or(r.logical_destination = 'health') as health from root r
  )
  select jsonb_build_object('source_id', c.connection_id, 'row_version', c.row_version, 'alias', c.account_alias, 'kind', c.kind,
    'provider', c.provider, 'state', c.state, 'state_since', c.state_since, 'concerns', c.health_subject_id,
    'uses', to_jsonb(array_remove(array[case when u.knowledge then 'knowledge' end, case when u.inbox then 'inbox' end,
      case when c.kind = 'mail' then 'mail' end, case when c.kind = 'calendar' then 'calendar' end,
      case when u.health or c.kind = 'wellness' or c.health_subject_id is not null then 'health' end], null)),
    'folders', (select coalesce(jsonb_agg(jsonb_build_object('folder_id', r.drive_binding_id, 'root_ref', r.root_item_ref,
        'drive_ref', r.drive_ref, 'label', r.label, 'knowledge', r.knowledge_enabled, 'destination', r.logical_destination,
        'subject_id', r.subject_id, 'state', r.state, 'last_outcome', k.last_outcome, 'last_outcome_at', k.last_outcome_at,
        'verified_at', k.verified_at) order by r.label collate "C", r.root_item_ref collate "C"), '[]')
      from root r left join source.scan_checkpoint k on k.tenant_id = r.tenant_id and k.drive_binding_id = r.drive_binding_id),
    -- Microsoft Graph names no mark of the Personal Vault, so the line for it claims no more than what is done.
    'exclusions', case when c.provider = 'onedrive' then '[{"exclusion_id": null, "target_ref": null, "drive_ref": null,
        "reason": "personal_vault", "note": null, "mandatory": true, "since": null}]' else '[]' end::jsonb
      || (select coalesce(jsonb_agg(jsonb_build_object('exclusion_id', r.scope_rule_id, 'target_ref', r.target_ref, 'drive_ref', r.drive_ref,
            'reason', r.reason, 'note', r.note, 'mandatory', r.reason = 'personal_vault', 'since', r.effective_from)
            order by r.effective_from, r.target_ref collate "C"), '[]')
          from source.scope_rule r where r.connection_id = c.connection_id and r.kind = 'exclude' and r.ended_at is null),
    'allowed_locations', (select coalesce(jsonb_agg(jsonb_build_object('target_ref', r.target_ref, 'drive_ref', r.drive_ref,
        'since', r.effective_from) order by r.effective_from, r.target_ref collate "C"), '[]')
      from source.scope_rule r where r.connection_id = c.connection_id and r.kind = 'include' and r.ended_at is null),
    'folder_classes', (select coalesce(jsonb_agg(jsonb_build_object('folder_class', v.folder_class, 'mode', v.mode,
        'verified_through', v.verified_through, 'last_outcome', v.last_outcome, 'last_outcome_at', v.last_outcome_at,
        'open_failures', v.open_failures,
        'next_slot', case when v.mode = 'slot' then source.next_slot(c.connection_id, v.folder_class, p_now) end) order by v.folder_class), '[]')
      from source.coverage v where v.connection_id = c.connection_id),
    'limited', coalesce(u.inbox and not u.knowledge, false),
    'backlog', (select sum(cardinality(k.waiting)) from root r join source.scan_checkpoint k
      on k.tenant_id = r.tenant_id and k.drive_binding_id = r.drive_binding_id where k.run_id is not null),
    'errors', (select coalesce(jsonb_agg(distinct j.error_class), '[]') from root r
      join ops.job j on j.tenant_id = r.tenant_id and j.object_id = r.drive_binding_id where j.error_class is not null),
    'question', (select e.exception_id from ops.exception e where e.connection_id = c.connection_id and e.kind = 'unknown_location'
      and e.state = 'open' order by e.first_seen, e.exception_id limit 1),
    'cleanup', (select jsonb_build_object('evidence_withdrawn', count(*), 'derived_to_remove', 0) from source.evidence e
      where e.connection_id = c.connection_id and e.availability = 'revoked' having count(*) > 0))
  from use u
$$;

create function api.list_sources(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare v_now timestamptz := ops.clock_now();
begin
  perform access.require_route('rest:listSources');
  return ops.frame(v_now, jsonb_build_object('sources', (
    select coalesce(jsonb_agg(source.describe_source(c, v_now) order by c.account_alias), '[]') from source.connection c
    where c.owner_account_id = access.ctx_actor() and c.state <> 'removed')));
end $$;

------------------------------------------------------------------------------------------------------------------------
-- A choice before anything is done with it
------------------------------------------------------------------------------------------------------------------------

-- What cannot be a choice for this source, with its places. An empty list: it can be weighed.
create function source.choice_issues(c source.connection, p jsonb) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with list (rank, name) as (values (2, 'folders'), (3, 'exclusions'), (4, 'allowed_locations')),
  entry as (
    select l.rank, l.name, n - 1 as place, x, x ->> 'drive_ref' as drive_ref, coalesce(x ->> 'root_ref', x ->> 'target_ref') as ref,
           row_number() over (partition by l.name, x ->> 'drive_ref', coalesce(x ->> 'root_ref', x ->> 'target_ref') order by n) as again
    from list l cross join jsonb_array_elements(p -> l.name) with ordinality e (x, n)
  ), issue (rank, place, path, reason) as (
    select 1, 0, '["state"]'::jsonb, 'issue.reconnect_needed'  -- the account is connected at its provider, not here
    where c.state = 'disconnected' and p ->> 'state' <> 'disconnected'
       or c.state in ('expired', 'suspended', 'unverified') and p ->> 'state' = 'paused'
    union all
    select l.rank, 0, jsonb_build_array(l.name), case c.kind when 'drive' then 'issue.missing' else 'issue.not_allowed' end
    from list l where (c.kind = 'drive') <> (p ? l.name)
    union all
    select 2, 0, '["folders"]', 'issue.reconnect_needed'
    where c.kind = 'drive' and c.state = 'disconnected' and p ->> 'state' = 'disconnected' and p -> 'folders' <> '[]'
    union all
    select e.rank, e.place, jsonb_build_array(e.name, e.place), 'issue.not_allowed' from entry e
    where c.kind = 'drive' and (e.again > 1 or e.name <> 'folders' and e.ref = e.drive_ref
      or e.name = 'allowed_locations' and exists (select 1 from entry o where o.name = 'exclusions' and (o.drive_ref, o.ref) = (e.drive_ref, e.ref)))
    union all
    select 2, e.place, jsonb_build_array('folders', e.place, 'subject_id'),
           case when e.x ->> 'subject_id' is null then 'issue.missing' else 'issue.not_allowed' end
    from entry e where c.kind = 'drive' and e.name = 'folders'
      and coalesce(e.x ->> 'destination' = 'health', false) <> (e.x ->> 'subject_id' is not null)
  )
  select coalesce(jsonb_agg(jsonb_build_object('path', i.path, 'reason', i.reason) order by i.rank, i.place), '[]')
  from (select * from issue order by rank, place limit 20) i
$$;

-- One folder of a choice. chain: the folders above it, the nearest first. again: it stands already, for other people or
-- for nobody's health, and starts anew as a folder of its own, so that no older file changes its mark.
create type source.chosen as (place integer, root_ref text, drive_ref text, label text, knowledge boolean, destination text,
  subject_id uuid, marker uuid, binding_id uuid, again boolean, unverified boolean, asks boolean, chain text[], reason text);

-- p: choice, and found, once the provider was asked: root_ref, drive_ref, chain and failure for each folder that was
-- looked at. A chain that ends at an excluded folder ends there because nothing more was asked for.
create function source.judge(c source.connection, p jsonb) returns source.chosen[]
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  with shut as (
    select x ->> 'drive_ref' as drive_ref, x ->> 'target_ref' as ref, x ->> 'reason' = 'personal_vault' as vault
    from jsonb_array_elements(p #> '{choice,exclusions}') x
    union
    select r.drive_ref, r.target_ref, true from source.scope_rule r
    where r.connection_id = c.connection_id and r.reason = 'personal_vault' and r.ended_at is null
  ), folder as (
    select n::integer - 1 as place, y.*, s as found, b.drive_binding_id, b.state, b.root_chain, b.health_subject_id,
           coalesce(y.subject_id, c.health_subject_id) as marker,
           (b.label, b.knowledge_enabled, d.logical_destination, d.subject_id) is distinct from (y.label, y.knowledge, y.destination, y.subject_id) as changed,
           array(select jsonb_array_elements_text(s -> 'chain')) as seen
    from jsonb_array_elements(p #> '{choice,folders}') with ordinality f (x, n)
    cross join lateral jsonb_to_record(x) y (root_ref text, drive_ref text, label text, knowledge boolean, destination text, subject_id uuid)
    left join source.drive_binding b on b.connection_id = c.connection_id and b.drive_ref = y.drive_ref and b.root_item_ref = y.root_ref
      and b.state <> 'removed'
    left join source.folder_binding d on d.tenant_id = b.tenant_id and d.drive_binding_id = b.drive_binding_id and d.state = 'active'
    left join lateral (select o from jsonb_array_elements(p -> 'found') o
                       where (o ->> 'root_ref', o ->> 'drive_ref') = (y.root_ref, y.drive_ref)) as look (s) on true
  ), way as (
    select f.*, case when f.found is not null and (f.drive_binding_id is null or f.found ->> 'failure' is null) then f.seen else f.root_chain end as chain
    from folder f
  ), judged as (
    select w.*, case
      when w.root_ref = w.drive_ref then 'whole_drive'
      when exists (select 1 from shut s where s.vault and s.drive_ref = w.drive_ref and s.ref = any (w.root_ref || w.chain)) then 'protected'
      when exists (select 1 from shut s where s.drive_ref = w.drive_ref and s.ref = any (w.root_ref || w.chain)) then 'inside_exclusion'
      when w.destination = 'health' and (w.drive_binding_id is null or w.changed) and not (w.subject_id = any (access.ctx_subjects('health.read')) and w.subject_id = any (access.ctx_subjects('health.write')))
        -- It stands already for somebody whose health the caller may not read, or may not write for.
        or w.drive_binding_id is null and w.root_ref = any (source.ruled(c.tenant_id, c.connection_id, w.drive_ref, 'selected'))
        or w.changed and w.health_subject_id <> all (access.ctx_subjects('health.write')) then 'health_not_allowed'
      when w.drive_binding_id is null then w.found ->> 'failure' end as reason,
      w.drive_binding_id is null or w.state = 'unverified' and not exists (select 1 from ops.exception e
        where e.kind = 'unknown_location' and e.state = 'open' and e.object_id = w.drive_binding_id) as asks
    from way w
  )
  select coalesce(array_agg(row(j.place, j.root_ref, j.drive_ref, j.label, j.knowledge, j.destination, j.subject_id, j.marker, j.drive_binding_id,
      j.drive_binding_id is not null and j.reason is null and j.health_subject_id is distinct from j.marker, coalesce(j.state = 'unverified', false),
      j.asks and j.reason is null, j.chain,
      -- A new folder that nobody has looked at is not accepted.
      coalesce(j.reason, case when j.drive_binding_id is null and p ? 'found' and j.found is null then 'not_checked' end))::source.chosen
    order by j.place), '{}')
  from judged j
$$;

------------------------------------------------------------------------------------------------------------------------
-- The choice, done
------------------------------------------------------------------------------------------------------------------------

-- Makes the source what the choice says, except for refused folders, and answers with the preview: what that did. New
-- purposes and folders come before the ones that end, so that nothing is withdrawn that the choice keeps.
create function source.apply_choice(c source.connection, p jsonb, f source.chosen[]) returns jsonb
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  v_choice    jsonb := p -> 'choice';
  v_drive     constant boolean := c.kind = 'drive';
  v_ends      constant boolean := p #>> '{choice,state}' = 'disconnected';
  v_before    bigint;
  v_after     bigint;
  v_labels    bigint := 0;
  v_folders   jsonb := '[]';
  v_rules     jsonb := '[]';
  v_locations jsonb := '[]';
  v_confirm   jsonb := '[]';
  v_out       jsonb;
begin
  select count(*) into v_before from source.evidence e where e.connection_id = c.connection_id and e.availability in ('available', 'unverified');
  if v_drive then
    select coalesce(jsonb_agg(jsonb_build_object('root_ref', b.root_item_ref, 'drive_ref', b.drive_ref, 'label', b.label)
        order by b.drive_ref collate "C", b.root_item_ref collate "C"), '[]') into v_folders
    from source.drive_binding b where b.connection_id = c.connection_id and b.state <> 'removed'
      and (v_ends or not exists (select 1 from unnest(f) x where x.binding_id = b.drive_binding_id));
    select coalesce(jsonb_agg(jsonb_build_object('target_ref', r.target_ref, 'drive_ref', r.drive_ref, 'reason', r.reason, 'note', r.note)
        order by r.drive_ref collate "C", r.target_ref collate "C") filter (where r.kind = 'exclude'), '[]'),
      coalesce(jsonb_agg(jsonb_build_object('target_ref', r.target_ref, 'drive_ref', r.drive_ref)
        order by r.drive_ref collate "C", r.target_ref collate "C") filter (where r.kind = 'include'), '[]') into v_rules, v_locations
    from source.scope_rule r where r.connection_id = c.connection_id and r.ended_at is null and r.reason is distinct from 'personal_vault'
      and not exists (select 1 from jsonb_array_elements(v_choice -> case r.kind when 'exclude' then 'exclusions' else 'allowed_locations' end) x
                      where (x ->> 'target_ref', x ->> 'drive_ref') = (r.target_ref, r.drive_ref));

    -- The rules. One with another reason or note ends, and the new one takes its place.
    update source.scope_rule r set ended_at = ops.clock_now()
    where r.connection_id = c.connection_id and r.ended_at is null and r.kind <> 'selected' and r.reason is distinct from 'personal_vault'
      and not exists (select 1 from jsonb_array_elements(v_choice -> case r.kind when 'exclude' then 'exclusions' else 'allowed_locations' end) x
        where (x ->> 'target_ref', x ->> 'drive_ref') = (r.target_ref, r.drive_ref) and (x ->> 'reason', x ->> 'note') is not distinct from (r.reason, r.note));
    insert into source.scope_rule (tenant_id, connection_id, kind, drive_ref, target_ref, reason, note)
    select c.tenant_id, c.connection_id, k.kind, x ->> 'drive_ref', x ->> 'target_ref', x ->> 'reason', x ->> 'note'
    from (values ('exclude', 'exclusions'), ('include', 'allowed_locations')) k (kind, name)
    cross join jsonb_array_elements(v_choice -> k.name) x on conflict do nothing;
  end if;

  if v_drive and not v_ends then
    insert into source.drive_binding (tenant_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled, health_subject_id, root_chain)
    select c.tenant_id, c.connection_id, x.drive_ref, x.root_ref, x.label, x.knowledge, x.marker, x.chain
    from unnest(f) x where x.reason is null and x.binding_id is null;
    -- A folder that was stopped and whose way up is in order again.
    update source.drive_binding b set state = 'active', root_chain = x.chain from unnest(f) x
    where b.drive_binding_id = x.binding_id and x.unverified and x.asks
      and exists (select 1 from jsonb_array_elements(p -> 'found') o where (o ->> 'root_ref', o ->> 'drive_ref') = (x.root_ref, x.drive_ref) and o ->> 'failure' is null);
    update source.drive_binding b set label = x.label from unnest(f) x
    where b.drive_binding_id = x.binding_id and x.reason is null and not x.again and b.label <> x.label;
    get diagnostics v_labels = row_count;
    update source.drive_binding b set knowledge_enabled = true from unnest(f) x
    where b.drive_binding_id = x.binding_id and x.reason is null and not x.again and x.knowledge and not b.knowledge_enabled;
    -- One statement, so that an Inbox with another destination is never without one.
    with wanted as (
      select b.drive_binding_id, x.destination, x.subject_id, x.marker from unnest(f) x
      join source.drive_binding b on b.connection_id = c.connection_id and b.drive_ref = x.drive_ref and b.root_item_ref = x.root_ref and b.state <> 'removed'
      where x.reason is null and not x.again
    ), ended as (
      update source.folder_binding d set state = 'removed', state_since = ops.clock_now() from wanted w
      where d.drive_binding_id = w.drive_binding_id and d.state = 'active' and (d.logical_destination, d.subject_id) is distinct from (w.destination, w.subject_id)
      returning d.drive_binding_id
    )
    insert into source.folder_binding (tenant_id, connection_id, drive_binding_id, logical_destination, subject_id, health_subject_id)
    select c.tenant_id, c.connection_id, w.drive_binding_id, w.destination, w.subject_id, w.marker
    from wanted w left join ended e using (drive_binding_id)
    where w.destination is not null and (e.drive_binding_id is not null or not exists (
      select 1 from source.folder_binding d where d.drive_binding_id = w.drive_binding_id and d.state = 'active'));
    update source.drive_binding b set knowledge_enabled = false from unnest(f) x
    where b.drive_binding_id = x.binding_id and x.reason is null and not x.again and not x.knowledge and b.knowledge_enabled;

    -- What ends, in one statement, so that a folder inside another one that ends too is not excluded for it. A folder that
    -- starts anew takes its place at once.
    with gone as (
      update source.drive_binding b set state = 'removed', knowledge_enabled = false
      where b.connection_id = c.connection_id and b.state <> 'removed' and not exists (
        select 1 from unnest(f) x where (x.drive_ref, x.root_ref) = (b.drive_ref, b.root_item_ref) and not x.again)
      returning b.drive_binding_id, b.root_chain
    )
    insert into source.drive_binding (tenant_id, connection_id, drive_ref, root_item_ref, label, knowledge_enabled, health_subject_id, root_chain)
    select c.tenant_id, c.connection_id, x.drive_ref, x.root_ref, x.label, x.knowledge, x.marker, g.root_chain
    from gone g join unnest(f) x on x.binding_id = g.drive_binding_id and x.again;
    insert into source.folder_binding (tenant_id, connection_id, drive_binding_id, logical_destination, subject_id, health_subject_id)
    select c.tenant_id, c.connection_id, b.drive_binding_id, x.destination, x.subject_id, x.marker from unnest(f) x
    join source.drive_binding b on b.connection_id = c.connection_id and b.drive_ref = x.drive_ref and b.root_item_ref = x.root_ref and b.state <> 'removed'
    where x.again and x.destination is not null;
    update source.folder_binding d set state = 'removed', state_since = ops.clock_now()
    where d.connection_id = c.connection_id and d.state = 'active'
      and exists (select 1 from source.drive_binding b where b.tenant_id = d.tenant_id and b.drive_binding_id = d.drive_binding_id and b.state = 'removed');
  end if;

  -- A source that the provider or a restore has stopped is not started by a choice that says active.
  update source.connection x set account_alias = coalesce(v_choice ->> 'alias', x.account_alias), state = y.state,
    state_since = case when x.state = y.state then x.state_since else ops.clock_now() end
  from (select case when v_choice ->> 'state' = 'active' and c.state in ('expired', 'suspended', 'unverified') then c.state
                    else v_choice ->> 'state' end as state) y
  where x.connection_id = c.connection_id and (x.account_alias, x.state) is distinct from (coalesce(v_choice ->> 'alias', x.account_alias), y.state);
  if v_labels > 0 then
    update source.connection x set row_version = x.row_version + 1 where x.connection_id = c.connection_id and x.row_xid <> pg_current_xact_id();
  end if;

  select count(*) into v_after from source.evidence e where e.connection_id = c.connection_id and e.availability in ('available', 'unverified');
  if v_folders <> '[]' or v_rules <> '[]' then v_confirm := '[{"code": "removed", "folder": null}]'; end if;
  -- Neither provider marks everything that has to stay out, so the person says it for each new folder.
  select v_confirm || coalesce(jsonb_agg(jsonb_build_object('code', k.code, 'folder', jsonb_build_object('root_ref', x.root_ref, 'drive_ref', x.drive_ref))
      order by x.place, k.code), '[]') into v_confirm
  from unnest(f) x join (values ('google_drive', 'mobile_sync'), ('google_drive', 'photo_collections'), ('onedrive', 'private_folders')) k (provider, code)
    on k.provider = c.provider
  where x.reason is null and x.binding_id is null;

  v_out := jsonb_build_object('row_version', c.row_version,
    'folders', (select coalesce(jsonb_agg(jsonb_build_object('root_ref', x.root_ref, 'drive_ref', x.drive_ref,
        'result', case when x.reason is null then 'accepted' else 'refused' end, 'reason', x.reason) order by x.place), '[]') from unnest(f) x),
    'overlaps', (select coalesce(jsonb_agg(jsonb_build_object('drive_ref', b.drive_ref, 'outer', o.ref, 'inner', b.root_item_ref)
        order by b.drive_ref collate "C", b.root_item_ref collate "C"), '[]')
      from source.drive_binding b cross join lateral (
        select a.ref from unnest(b.root_chain) with ordinality a (ref, n)
        where exists (select 1 from source.drive_binding u where u.connection_id = c.connection_id and u.drive_ref = b.drive_ref
                      and u.root_item_ref = a.ref and u.state <> 'removed') order by a.n limit 1) o
      where b.connection_id = c.connection_id and b.state <> 'removed'),
    'removed', jsonb_build_object('folders', v_folders, 'exclusions', v_rules, 'allowed_locations', v_locations,
      'former_folders', (select coalesce(jsonb_agg(jsonb_build_object('target_ref', r.target_ref, 'drive_ref', r.drive_ref)
          order by r.drive_ref collate "C", r.target_ref collate "C"), '[]')
        from source.scope_rule r where r.connection_id = c.connection_id and r.reason = 'former_folder' and r.ended_at is null
          and r.row_xid = pg_current_xact_id() and r.drive_binding_id is not null)),
    'withdraws', v_before - v_after, 'to_confirm', v_confirm,
    'mandatory', (select coalesce(jsonb_agg(jsonb_build_object('target_ref', r.target_ref, 'drive_ref', r.drive_ref, 'reason', r.reason, 'note', r.note)
        order by r.drive_ref collate "C", r.target_ref collate "C"), '[]')
      from source.scope_rule r where r.connection_id = c.connection_id and r.reason = 'personal_vault' and r.ended_at is null));
  return v_out || jsonb_build_object('digest',
    encode(sha256(convert_to(jsonb_build_array(v_choice, p -> 'found', v_out)::text, 'UTF8')), 'hex'));
end $$;

-- Why the choice cannot be stored as it is, with its places.
create function source.choice_refusals(c source.connection, p jsonb, f source.chosen[], p_out jsonb) returns jsonb
language sql stable set search_path = pg_catalog, source, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('path', i.path, 'reason', i.reason) order by i.rank, i.place), '[]') from (
    select 1 as rank, x.place, jsonb_build_array('folders', x.place) as path, 'issue.folder_refused' as reason from unnest(f) x where x.reason is not null
    union all
    -- A folder that ends for somebody whose health the caller may not write for would silently stay.
    select 2, 0, '["folders"]', 'issue.not_allowed' where p #>> '{choice,state}' <> 'disconnected' and exists (
      select 1 from jsonb_array_elements(p_out #> '{removed,folders}') x join source.drive_binding b on b.connection_id = c.connection_id
        and (b.root_item_ref, b.drive_ref) = (x ->> 'root_ref', x ->> 'drive_ref') and b.state <> 'removed')
    union all
    select 3, 0, '["exclusions"]', 'issue.mandatory' where c.kind = 'drive' and exists (
      select 1 from source.scope_rule r where r.connection_id = c.connection_id and r.reason = 'personal_vault' and r.ended_at is null
        and not exists (select 1 from jsonb_array_elements(p #> '{choice,exclusions}') x
          where (x ->> 'target_ref', x ->> 'drive_ref', x ->> 'reason') = (r.target_ref, r.drive_ref, r.reason) and x ->> 'note' is not distinct from r.note))
    union all
    select 4, 0, '["confirmed"]', 'issue.not_confirmed' where exists (
      select 1 from jsonb_array_elements(p_out -> 'to_confirm') x where not p -> 'confirmed' ? (x ->> 'code'))) i
$$;

-- p: id, choice, found. For a change also expected_version, digest and confirmed. Answers with not_found, invalid, look
-- (the folders whose place the provider has to be asked for), preview, stale_version, or done with the new version.
create function source.weigh(p jsonb, p_change boolean) returns jsonb
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
declare
  c        source.connection;
  f        source.chosen[] := '{}';
  v_issues jsonb;
  v_out    jsonb;
  v_answer jsonb;
  v_rule   text;
begin
  -- The source is locked first, as a sweep does it.
  select * into c from source.connection x where x.connection_id = (p ->> 'id')::uuid and x.owner_account_id = access.ctx_actor()
    and x.state <> 'removed' for update;
  if not found then return '{"outcome": "not_found"}'; end if;
  v_issues := source.choice_issues(c, p -> 'choice');
  if v_issues <> '[]' then return jsonb_build_object('outcome', 'invalid', 'issues', v_issues); end if;

  if c.kind = 'drive' and p #>> '{choice,state}' <> 'disconnected' then
    f := source.judge(c, p);
    if not p ? 'found' and exists (select 1 from unnest(f) x where x.asks) then
      return jsonb_build_object('outcome', 'look', 'provider', c.provider, 'connection_id', c.connection_id,
        -- known: a sweep or an earlier choice has reached the root of this drive.
        'folders', (select jsonb_agg(jsonb_build_object('root_ref', x.root_ref, 'drive_ref', x.drive_ref, 'new', x.binding_id is null,
            'known', exists (select 1 from source.drive_binding b where b.connection_id = c.connection_id and b.drive_ref = x.drive_ref)) order by x.place)
          from unnest(f) x where x.asks),
        'denied', (select coalesce(jsonb_agg(jsonb_build_object('target_ref', d.ref, 'drive_ref', d.drive_ref)), '[]') from (
          select x ->> 'target_ref' as ref, x ->> 'drive_ref' as drive_ref from jsonb_array_elements(p #> '{choice,exclusions}') x
          union select r.target_ref, r.drive_ref from source.scope_rule r
          where r.connection_id = c.connection_id and r.reason = 'personal_vault' and r.ended_at is null) d));
    end if;
  end if;

  begin
    v_out := source.apply_choice(c, p, f);
    if not p_change then
      v_answer := jsonb_build_object('outcome', 'preview', 'preview', v_out);
    elsif (p ->> 'expected_version')::bigint <> c.row_version or p ->> 'digest' <> v_out ->> 'digest' then
      v_answer := jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', c.row_version, 'fields', '{}'::jsonb),
        'preview', v_out);
    else
      v_issues := source.choice_refusals(c, p, f, v_out);
      if v_issues <> '[]' then v_answer := jsonb_build_object('outcome', 'invalid', 'issues', v_issues); end if;
    end if;
    if v_answer is not null then raise exception 'taken back' using errcode = 'AD900'; end if;
  exception
    when sqlstate 'AD900' then return v_answer;
    when unique_violation then             -- also the name of a source that the caller cannot see
      get stacked diagnostics v_rule = constraint_name;
      if v_rule <> 'connection_tenant_id_account_alias_key' then raise; end if;
      return ops.issue('["alias"]', 'issue.not_allowed');
  end;
  return jsonb_build_object('outcome', 'done', 'health', c.health_subject_id, 'result', jsonb_build_object('source_id', c.connection_id,
    'row_version', (select x.row_version from source.connection x where x.connection_id = c.connection_id), 'evidence_withdrawn', v_out -> 'withdraws'));
end $$;

create function api.preview_source(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare v jsonb;
begin
  perform access.require_route('rest:previewSource');
  v := source.weigh(p, false);
  if v ->> 'outcome' <> 'preview' then return v; end if;
  return ops.frame(ops.clock_now(), v -> 'preview');
end $$;

create function api.change_source(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare v jsonb;
begin
  perform access.require_route('rest:changeSource');
  v := ops.earlier_receipt('change_source', p);
  if v ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v is not null then return v; end if;
  v := source.weigh(p, true);
  if v ->> 'outcome' <> 'done' then return v; end if;
  perform ops.audit('change_source', 'connection', (v #>> '{result,source_id}')::uuid, 'committed', null, (v ->> 'health')::uuid);
  return ops.keep_receipt('change_source', p, gen_random_uuid(), 'committed', v -> 'result', (v ->> 'health')::uuid);
end $$;

grant execute on function source.describe_source(source.connection, timestamptz), source.choice_issues(source.connection, jsonb),
  source.judge(source.connection, jsonb), source.apply_choice(source.connection, jsonb, source.chosen[]),
  source.choice_refusals(source.connection, jsonb, source.chosen[], jsonb), source.weigh(jsonb, boolean),
  api.list_sources(jsonb), api.preview_source(jsonb), api.change_source(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The order of the sweeps
------------------------------------------------------------------------------------------------------------------------

-- Folders of an Inbox come first, and then the one that has waited longest (Data Design section 08, rule 8). The role
-- that hands out jobs sees for that only which folder has an Inbox purpose, and nothing about it.
grant select (tenant_id, drive_binding_id, state) on source.folder_binding to aidar_ctx;
create policy ctx_read on source.folder_binding for select to aidar_ctx using (true);
grant usage on schema source to aidar_ctx;
grant create on schema ops to aidar_ctx;                                  -- only until the end of this migration

set local role aidar_ctx;
do $$
declare
  v_text text := pg_get_functiondef('ops.claim_jobs(integer, integer)'::regprocedure);
  c_was constant text := 'order by d.due_at, d.job_id) as place';
begin
  if array_length(string_to_array(v_text, c_was), 1) <> 2 then raise exception 'ops.claim_jobs: the order is not in one place'; end if;
  execute replace(v_text, c_was, $q$order by not exists (select 1 from source.folder_binding f where f.tenant_id = d.tenant_id
        and f.drive_binding_id = d.object_id and f.state = 'active'), d.due_at, d.job_id) as place$q$);
end $$;
set local role aidar_ddl;
revoke create on schema ops from aidar_ctx;
