-- Step DD-04: what the daily run removes (Data Design 04, 07 "What the daily run removes" and "Generations of a projection").
-- 1. One list says which rows leave and when. The policies of aidar_eraser are made from it, and ops.expire_rows deletes by
--    it, so neither can take a row that the other one would keep.
-- 2. Under this kind and route the eraser reads the key, time and state columns of these tables in full. A table that
--    another rule looks at must be seen in full, or a row that still counts would look as if it were gone (N253).
-- 3. Receipts and audit rows do not leave before the Owner has set a period (DD-O2).

-- The daily run, and nothing in any other context.
create function ops.expiring() returns boolean
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select coalesce(c ->> 'kind' = 'job_service' and c ->> 'route' = 'service:expire', false) from access.ctx() c
$$;
grant execute on function ops.expiring(), ops.marker_key(uuid, uuid[]) to aidar_eraser;

-- rule stands in the policy for DELETE. asked is a further question of the function: about the same table, or about one whose
-- own rule looks back, which a policy cannot ask. Without a rule a table is only read. A later table adds its line here and
-- calls ops.open_to_expiry again.
create function ops.expiry_rules() returns table (place integer, table_name text, reads text[], most integer, rule text, asked text)
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$
  values
    (1, 'access.widget_grant', '{session_id,expires_at,revoked_at}'::text[], 1000,
      $r$least(expires_at, revoked_at) < (select ops.clock_now()) - interval '30 days'$r$, null::text),
    (2, 'access.session', '{idle_expires_at,absolute_expires_at,revoked_at}', 1000,
      $r$least(idle_expires_at, absolute_expires_at, revoked_at) < (select ops.clock_now()) - interval '30 days'
        and not exists (select 1 from access.widget_grant w where w.session_id = session.session_id)
        and not exists (select 1 from access.device_binding d where d.paired_session_id = session.session_id)$r$, null),
    -- Until then the second use of a replaced token still ends its grant.
    (3, 'access.client_token', '{expires_at,used_at,revoked_at}', 1000,
      $r$least(expires_at, used_at, revoked_at) < (select ops.clock_now()) - interval '90 days'$r$, null),
    -- Its row holds no other end. An export that was closed earlier leaves at most a day later than it could.
    (4, 'access.export_request', '{ready_until}', 1000, $r$ready_until < (select ops.clock_now()) - interval '30 days'$r$, null),
    (5, 'family.join_link', '{expires_at,used_at,ended_at}', 1000,
      $r$least(expires_at, used_at, ended_at) < (select ops.clock_now()) - interval '30 days'$r$, null),
    (6, 'source.upload', '{ended_at}', 1000, $r$ended_at < (select ops.clock_now()) - interval '30 days'$r$, null),
    (7, 'ops.outbox', '{ended_at}', 1000, $r$ended_at < (select ops.clock_now()) - interval '30 days'$r$, null),
    (8, 'ops.job', '{kind,object_id,ended_at}', 1000,
      $r$ended_at < (select ops.clock_now()) - interval '30 days'
        and (kind <> 'closure' or exists (select 1 from access.closure_request r
          where r.tenant_id = job.tenant_id and r.request_id = job.object_id and r.state = 'cancelled'))
        and not exists (select 1 from ops.exception e
          where e.tenant_id = job.tenant_id and e.object_kind = 'job' and e.object_id = job.job_id and e.state = 'open')$r$, null),
    -- A row stays while the register has, for its number, a part with the marker of the row itself that is shown or being built.
    -- Columns that are equal spare the sorting of both markers, which is most of the time of a large projection.
    (9, 'report.event_index', '{generation,health_subject_id,health_also}', 50000,
      $r$not exists (select 1 from report.generation g where g.tenant_id = event_index.tenant_id and g.kind = 'event_index'
        and g.generation = event_index.generation
        and (g.health_subject_id is not distinct from event_index.health_subject_id and g.health_also is not distinct from event_index.health_also
          or ops.marker_key(g.health_subject_id, g.health_also) = ops.marker_key(event_index.health_subject_id, event_index.health_also))
        and (g.state = 'live' or g.state = 'building' and g.started_at > (select ops.clock_now()) - interval '6 hours'))$r$, null),
    -- The entry of a part leaves after its rows. The entries of the highest number stay, so that no number is given twice.
    (10, 'report.generation', '{kind,generation,state,started_at,health_subject_id,health_also}', 50000,
      $r$state in ('retired', 'refused') or state = 'building' and started_at <= (select ops.clock_now()) - interval '6 hours'$r$,
      $r$kind = 'event_index' and not exists (select 1 from report.event_index i where i.tenant_id = generation.tenant_id
          and i.generation = generation.generation
          and ops.marker_key(i.health_subject_id, i.health_also) = ops.marker_key(generation.health_subject_id, generation.health_also))
        and generation.generation < (select max(g.generation) from report.generation g
          where g.tenant_id = generation.tenant_id and g.kind = generation.kind)$r$),
    (null, 'access.device_binding', '{paired_session_id}', null, null, null),
    (null, 'access.closure_request', '{cancel_until}', null, null, null),
    (null, 'ops.exception', '{object_kind,object_id,state}', null, null, null)
$$;

create function ops.open_to_expiry() returns void
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
declare r record;
begin
  for r in select * from ops.expiry_rules() loop
    execute format('grant select (%s) on %s to aidar_eraser', (select string_agg(quote_ident(c), ', ') from unnest(r.reads) c), r.table_name);
    execute format('drop policy if exists expire_read on %s', r.table_name);
    execute format('create policy expire_read on %s for select to aidar_eraser using ((select ops.expiring()))', r.table_name);
    continue when r.rule is null;
    execute format('drop policy if exists expire_delete on %s', r.table_name);
    execute format('create policy expire_delete on %s for delete to aidar_eraser using ((select ops.expiring()) and (%s))', r.table_name, r.rule);
  end loop;
end $$;
revoke execute on function ops.open_to_expiry() from public;
select ops.open_to_expiry();
create index generation_shown on report.generation (tenant_id, kind, generation);
-- Every closure that waits longer than two days for its end. The daily run counts them, and the release check names them.
create function ops.waiting_closures() returns table (request_id uuid, state text, days integer)
language sql stable set search_path = pg_catalog, ops, pg_temp as $$
  select c.request_id, c.state, floor(extract(epoch from ops.clock_now() - coalesce(c.closed_at, c.cancel_until)) / 86400)::integer
  from access.closure_request c
  where c.state in ('requested', 'running') and coalesce(c.closed_at, c.cancel_until) < ops.clock_now() - interval '2 days'
$$;
grant execute on function ops.expiry_rules() to aidar_eraser;
grant execute on function ops.waiting_closures() to aidar_eraser, aidar_census;

grant create on schema ops, access, source to aidar_eraser, aidar_ctx;
set local role aidar_eraser;
-- One run. What is left over its limits leaves in the next one.
create function ops.expire_rows() returns jsonb
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  r         record;
  v_rows    bigint;
  v_removed jsonb := '{}';
  v_more    boolean := false;
begin
  if not ops.expiring() then raise exception 'only the daily run removes these rows' using errcode = '42501'; end if;
  for r in
    select x.*, (select string_agg(quote_ident(k), ', ') from unnest(o.key_columns) k) as keys
    from ops.expiry_rules() x join ops.export_object o on o.table_name = x.table_name::regclass where x.rule is not null order by x.place
  loop
    execute format('delete from %1$s where (%2$s) in (select %2$s from %1$s where (%3$s) and (%4$s) limit %5$s)',
      r.table_name, r.keys, r.rule, coalesce(r.asked, 'true'), r.most);
    get diagnostics v_rows = row_count;
    if v_rows > 0 then v_removed := v_removed || jsonb_build_object(r.table_name, v_rows); end if;
    v_more := v_more or v_rows >= r.most;
  end loop;
  return jsonb_build_object('removed', v_removed, 'more', v_more, 'closures', (select count(*) from ops.waiting_closures()));
end $$;
revoke execute on function ops.expire_rows() from public;
grant execute on function ops.expire_rows() to aidar_app;

set local role aidar_ctx;
-- The answer about the request of an AI client counts for one day. The next answer removes it too.
create function access.expire_answers() returns bigint
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
declare v_rows bigint;
begin
  if access.ctx_kind() is distinct from 'job_service' then raise exception 'only the daily run removes these rows' using errcode = '42501'; end if;
  delete from access.client_request x where x.answered_at < ops.clock_now() - interval '1 day';
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
revoke execute on function access.expire_answers() from public;
grant execute on function access.expire_answers() to aidar_app;
-- An upload whose time is over gives its address to nobody. Here the address itself goes, for a person who does not come back.
create function source.expire_uploads() returns bigint
language plpgsql security definer set search_path = pg_catalog, source, pg_temp as $$
declare v_rows bigint;
begin
  if access.ctx_kind() is distinct from 'job_service' then raise exception 'only the daily run ends these uploads' using errcode = '42501'; end if;
  update source.upload u set state = 'expired', encrypted_address = null, key_no = null, ended_at = u.expires_at
  where u.state in ('opening', 'open') and u.expires_at <= ops.clock_now();
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;
revoke execute on function source.expire_uploads() from public;
grant execute on function source.expire_uploads() to aidar_app;
set local role aidar_ddl;
revoke create on schema ops, access, source from aidar_eraser, aidar_ctx;

do $$
declare
  v_text text := pg_get_functiondef('access.route_allowed'::regproc);
  v_new  text := replace(v_text, 'p_route = ''service:claim_jobs''', 'p_route in (''service:claim_jobs'', ''service:expire'')');
begin
  if v_new = v_text then raise exception 'access.route_allowed: a text is not in its place'; end if;
  execute v_new;
end $$;

create function api.expire_rows(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  v_answers bigint;
  v_uploads bigint;
begin
  perform access.require_route('service:expire');
  v_answers := access.expire_answers();
  v_uploads := source.expire_uploads();              -- first, so that one that ended long ago leaves with the same run
  return ops.expire_rows() || jsonb_build_object('answers', v_answers, 'uploads', v_uploads);
end $$;
revoke execute on function api.expire_rows(jsonb) from public;
grant execute on function api.expire_rows(jsonb) to aidar_app;

-- The release check names a closure that waits for its end. It reads through the role that only counts.
grant select (request_id, state, cancel_until, closed_at) on access.closure_request to aidar_census;
