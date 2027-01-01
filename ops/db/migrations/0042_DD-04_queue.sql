-- Step DD-04: a job that fails again and again, and the end of a job and of an outbox row (Data Design 06, 07; TA JOB-01,
-- JOB-02).
-- 1. Five tries in a row without a result: a recurring job is then tried once a day, and a job that runs once is over. A
--    closure waits a day after three, and never ends.
-- 2. A person gets one line in ops.exception for it. It closes by itself when the job ran.
-- 3. ended_at says since when a row is over. The daily run counts from it.

-- The states that no handler takes up again.
create function ops.stamp_end() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  new.ended_at := case when new.state in ('done', 'failed', 'blocked') then coalesce(new.ended_at, ops.clock_now()) end;
  return new;
end $$;
alter table ops.job add column ended_at timestamptz;
alter table ops.outbox add column ended_at timestamptz;
select ops.open_columns('ops.job', '{ended_at}');
select ops.open_columns('ops.outbox', '{ended_at}');
create trigger stamp_end before insert or update on ops.job for each row execute function ops.stamp_end();
create trigger stamp_end before insert or update on ops.outbox for each row execute function ops.stamp_end();
-- Rows that were over before this release count from now.
alter table ops.job no force row level security;
alter table ops.outbox no force row level security;
update ops.job set state = state where state in ('done', 'failed', 'blocked');
update ops.outbox set state = state where state in ('done', 'failed');
alter table ops.job force row level security;
alter table ops.outbox force row level security;
alter table ops.job add check ((state in ('done', 'failed', 'blocked')) = (ended_at is not null));
alter table ops.outbox add check ((state in ('done', 'failed')) = (ended_at is not null));

-- How many tries without a result are made in a row.
create function ops.tries(p_kind text) returns integer
language sql immutable set search_path = pg_catalog, ops, pg_temp as $$ select case p_kind when 'closure' then 3 else 5 end $$;
grant execute on function ops.tries(text) to aidar_ctx;

-- The one right of aidar_ctx to write a line. No handler is there any more when its lease was lost, so the queue writes it.
create unique index exception_job on ops.exception (tenant_id, object_id) where object_kind = 'job' and state = 'open';
grant insert (tenant_id, kind, object_kind, object_id, reason, next_action, owner_account_id, health_subject_id) on ops.exception to aidar_ctx;
create policy ctx_failed on ops.exception for insert to aidar_ctx with check (kind = 'job_failed' and object_kind = 'job' and state = 'open');
grant select (object_kind) on ops.exception to aidar_ctx;

grant create on schema ops to aidar_ctx;
set local role aidar_ctx;

create function ops.follow_job() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  if new.kind = 'closure' then return null; end if;    -- its workspace is read by nobody, and the release check names it
  if new.attempt > ops.tries(new.kind) or new.attempt = ops.tries(new.kind) and new.state <> 'leased' then
    insert into ops.exception (tenant_id, kind, object_kind, object_id, reason, next_action, owner_account_id, health_subject_id)
    values (new.tenant_id, 'job_failed', 'job', new.job_id, new.kind, 'review_job', new.account_id, new.health_subject_id)
    on conflict do nothing;
  elsif new.attempt = 0 then
    update ops.exception e set state = 'resolved', closed_at = ops.clock_now(), closed_reason = 'job_ran'
    where e.tenant_id = new.tenant_id and e.object_kind = 'job' and e.object_id = new.job_id and e.state = 'open';
  end if;
  return null;
end $$;
grant execute on function ops.follow_job() to aidar_ddl;

create or replace function ops.release_lease(p_due timestamptz, p_error text) returns timestamptz
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
declare
  c_day constant interval := '1 day' - interval '10 minutes';      -- so that the run of the same hour finds it
  v_due timestamptz;
begin
  perform ops.hold_lease();
  update ops.job j set lease_verifier = null, lease_expires_at = null, error_class = p_error,
      attempt = case when p_error is null then 0 else j.attempt end,
      state = case when p_error is null or j.attempt < ops.tries(j.kind) or j.recurring or j.kind = 'closure' then 'queued' else 'failed' end,
      due_at = case when p_error is null then p_due
                    when j.attempt >= ops.tries(j.kind) then ops.clock_now() + c_day
                    else ops.clock_now() + interval '50 minutes' * 2 ^ (greatest(j.attempt, 1) - 1) end
  where j.tenant_id = access.ctx_tenant() and j.job_id = access.ctx_principal() returning j.due_at into v_due;
  return v_due;
end $$;

do $$
declare
  v_text text := pg_get_functiondef('ops.claim_jobs'::regproc);
  v_new  text;
begin
  v_new := replace(v_text, $q$          -- After three lost leases in a row the next try waits a day.
          then access.closure_due(d.tenant_id, d.object_id, v_now) and (d.state = 'queued' or d.attempt < 3 or d.lease_expires_at <= v_now - interval '1 day')$q$,
    $q$          then access.closure_due(d.tenant_id, d.object_id, v_now)$q$);
  v_new := replace(v_new, 'p_allowed) end' || chr(10), $q$p_allowed) end
        -- After this many lost leases in a row the next try waits a day. A job that runs once is over then.
        and (d.state = 'queued' or d.attempt < ops.tries(d.kind) or d.lease_expires_at <= v_now - interval '1 day'
             or not d.recurring and d.kind <> 'closure')
$q$);
  v_new := replace(v_new, 'due.grant_epoch as epoch' || chr(10), $q$due.grant_epoch as epoch,
      q.state = 'leased' and q.attempt >= ops.tries(q.kind) and not q.recurring and q.kind <> 'closure' as spent
$q$);
  v_new := replace(v_new, '    v_secret := ext.gen_random_bytes(32);', $q$    if j.spent then
      update ops.job q set state = 'failed', error_class = 'LEASE_LOST', lease_verifier = null, lease_expires_at = null
      where q.tenant_id = j.tenant_id and q.job_id = j.job_id;
      continue;
    end if;
    v_secret := ext.gen_random_bytes(32);$q$);
  if v_new like '%d.attempt < 3%' or v_new not like '%d.attempt < ops.tries(d.kind)%as spent%if j.spent then%' then
    raise exception 'ops.claim_jobs: a text is not in its place';
  end if;
  execute v_new;
end $$;

set local role aidar_ddl;
revoke create on schema ops from aidar_ctx;
create trigger follow after update of attempt, state on ops.job for each row execute function ops.follow_job();

-- Gives a job back to the queue. A sweep has a way of its own, because it also keeps its position.
create function api.release_job(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('job:closure', 'job:rebuild');
  perform ops.release_lease(coalesce((p ->> 'due')::timestamptz, ops.clock_now()), p ->> 'error');
  return '{"outcome": "released"}';
end $$;
revoke execute on function api.release_job(jsonb) from public;
grant execute on function api.release_job(jsonb) to aidar_app;
