-- F-05: who may use Aidar (AIDAR-ACS-1.0-RC1, Data Design 05 to 07). The Worker hands the access list over with each call,
-- as digests in the order of the list. No table holds it. Every former signature is dropped, because a function with one
-- more parameter is a new function and the old one would still answer without the list (N213).

set local role aidar_ddl;

------------------------------------------------------------------------------------------------------------------------
-- The digest of an identity
------------------------------------------------------------------------------------------------------------------------

alter table access.identity add column digest bytea;

create function access.set_digest() returns trigger
language plpgsql set search_path = pg_catalog, access, pg_temp as $$
begin
  new.digest := sha256(convert_to(new.issuer || e'\n' || new.subject, 'UTF8'));
  return new;
end $$;
create trigger digest before insert or update on access.identity for each row execute function access.set_digest();

-- The rows from before the list (N217). The owner of a table is under its row security too, so that is lifted here.
alter table access.identity no force row level security;
update access.identity set issuer = issuer;
alter table access.identity force row level security;
alter table access.identity alter column digest set not null;
grant select (digest) on access.identity to aidar_export;

------------------------------------------------------------------------------------------------------------------------
-- The test itself
------------------------------------------------------------------------------------------------------------------------

grant create on schema access, ops to aidar_ctx;
set local role aidar_ctx;

-- One identity of the account is enough. A missing list and an empty one match nobody.
create function access.listed(p_account uuid, p_allowed bytea[]) returns boolean
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select exists (select 1 from access.identity i where i.account_id = p_account and i.digest = any (p_allowed))
$$;

-- A job works in the workspace of one person, for an account, and may read the source of a third one. All of them must be
-- listed. A new kind of job whose object is neither a source nor a folder adds the way to its source here.
create function access.job_listed(p_tenant uuid, p_account uuid, p_object uuid, p_allowed bytea[]) returns boolean
language sql stable set search_path = pg_catalog, access, pg_temp as $$
  select access.listed((select t.owner_account_id from access.tenant t where t.tenant_id = p_tenant), p_allowed)
     and access.listed(p_account, p_allowed)
     and not exists (
       select 1 from source.connection c
       where c.tenant_id = p_tenant and not access.listed(c.owner_account_id, p_allowed)
         and (c.connection_id = p_object or c.connection_id = (select b.connection_id from source.drive_binding b
                where b.tenant_id = p_tenant and b.drive_binding_id = p_object)))
$$;

------------------------------------------------------------------------------------------------------------------------
-- The functions that take it. Each is made with one more parameter from the one in force, and the former one is dropped.
------------------------------------------------------------------------------------------------------------------------

-- access.complete_sign_in: the identity that signs in must itself be listed. Nothing about a refused person is stored, and
-- the session that the browser holds stays. The list is also the limit of the number of accounts, so that one is gone.
-- ops.claim_jobs: a job of an account that is not listed stays due, without a lease and without an attempt, and takes no
-- place of a page.
do $do$
declare
  c_edits constant text[][] := array[
    ['access.resolve_credential(text, bytea, text)', 'p_route text)', 'p_route text, p_allowed bytea[])'],
    ['access.resolve_credential(text, bytea, text)',
     'select j.tenant_id, j.job_id, j.account_id,', 'select j.tenant_id, j.job_id, j.account_id, j.object_id,'],
    ['access.resolve_credential(text, bytea, text)', 'v_principal := s.job_id;',
     $q$v_principal := s.job_id;
    if not access.job_listed(v_tenant, v_actor, s.object_id, p_allowed) then return null; end if;$q$],
    ['access.resolve_credential(text, bytea, text)',
     '  -- The person behind the credential, as things stand now.',
     $q$  -- The access list comes before everything that changes a row, also the time of last use.
  if not access.listed(v_actor, p_allowed) then return null; end if;

  -- The person behind the credential, as things stand now.$q$],
    ['access.resolve_credential(text, bytea, text)', $q$'credential', v_session))$q$,
     $q$'credential', v_session,
    -- The local date of the first account of the list. It serves the notice on the end of the client secret and gives no
    -- other right.
    'first_listed', case when p_kind = 'user' and access.listed(v_actor, p_allowed[1:1]) then
      (select (v_now at time zone t.zone)::date from access.tenant t where t.tenant_id = v_tenant) end))$q$],

    ['access.begin_request(text, bytea, text)', 'p_route text)', 'p_route text, p_allowed bytea[] default null)'],
    ['access.begin_request(text, bytea, text)', 'p_verifier, p_route)', 'p_verifier, p_route, p_allowed)'],

    ['access.complete_sign_in(jsonb)', '(p jsonb)', '(p jsonb, p_allowed bytea[] default null)'],
    ['access.complete_sign_in(jsonb)', '  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(',
     $q$  if (sha256(convert_to((p ->> 'issuer') || e'\n' || (p ->> 'subject'), 'UTF8')) = any (p_allowed)) is not true then
    return jsonb_build_object('outcome', 'not_listed');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array($q$],
    ['access.complete_sign_in(jsonb)', $q$    -- One at a time, so that the limit holds when several people arrive at the same moment.
    perform pg_advisory_xact_lock(hashtextextended('aidar.registration', 0));
    if (select count(*) from access.account a where a.state <> 'closed') >= coalesce((p ->> 'account_limit')::bigint, 0) then
      return jsonb_build_object('outcome', 'registration_closed');
    end if;
$q$, ''],

    ['access.issue_tokens(jsonb, text, text, text)', 'p_refresh text)', 'p_refresh text, p_allowed bytea[])'],
    ['access.issue_tokens(jsonb, text, text, text)', '  -- The grant first, then the token, in every function.',
     $q$  -- The list comes first: a refusal marks nothing as used, writes no line and ends no grant.
  if not exists (select 1 from access.client_token t
                 join access.client_grant x on x.tenant_id = t.tenant_id and x.client_grant_id = t.client_grant_id
                 where t.verifier = decode(p_verifier, 'hex') and t.kind = p_kind and access.listed(x.account_id, p_allowed)) then
    return c_invalid;
  end if;

  -- The grant first, then the token, in every function.$q$],

    ['ops.claim_jobs(integer, integer)', 'p_lease_seconds integer)', 'p_lease_seconds integer, p_allowed bytea[] default null)'],
    ['ops.claim_jobs(integer, integer)', 'and (h.active or not d.recurring)',
     $q$and (h.active or not d.recurring)
        and access.job_listed(d.tenant_id, d.account_id, d.object_id, p_allowed)$q$]];
  v_text text;
begin
  for i in 1 .. array_length(c_edits, 1) loop
    if i = 1 or c_edits[i][1] <> c_edits[i - 1][1] then v_text := pg_get_functiondef(c_edits[i][1]::regprocedure); end if;
    if array_length(string_to_array(v_text, c_edits[i][2]), 1) <> 2 then
      raise exception '%: this text is not in one place: %', c_edits[i][1], c_edits[i][2];
    end if;
    v_text := replace(v_text, c_edits[i][2], c_edits[i][3]);
    if c_edits[i][1] is distinct from c_edits[i + 1][1] then execute v_text; end if;
  end loop;
end $do$;

drop function access.begin_request(text, bytea, text);
drop function access.resolve_credential(text, bytea, text);
drop function access.complete_sign_in(jsonb);
drop function access.exchange_code(jsonb);
drop function access.rotate_refresh(jsonb);
drop function access.issue_tokens(jsonb, text, text, text);
drop function ops.claim_jobs(integer, integer);

create function access.exchange_code(p jsonb, p_allowed bytea[] default null) returns jsonb
language sql security definer set search_path = pg_catalog, access, pg_temp as
$$ select access.issue_tokens(p, 'code', p ->> 'code', p ->> 'refresh', p_allowed) $$;
create function access.rotate_refresh(p jsonb, p_allowed bytea[] default null) returns jsonb
language sql security definer set search_path = pg_catalog, access, pg_temp as
$$ select access.issue_tokens(p, 'refresh', p ->> 'refresh', p ->> 'next', p_allowed) $$;

grant execute on function access.begin_request(text, bytea, text, bytea[]) to aidar_app, aidar_export;
grant execute on function access.complete_sign_in(jsonb, bytea[]), access.exchange_code(jsonb, bytea[]),
  access.rotate_refresh(jsonb, bytea[]), ops.claim_jobs(integer, integer, bytea[]) to aidar_app;

set local role aidar_ddl;
revoke create on schema access, ops from aidar_ctx;

drop function api.claim_jobs(jsonb);
create function api.claim_jobs(p jsonb, p_allowed bytea[] default null) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
begin
  perform access.require_route('service:claim_jobs');
  return jsonb_build_object('jobs', (select coalesce(jsonb_agg(to_jsonb(j) - 'lease_expires_at'), '[]')
    from ops.claim_jobs((p ->> 'limit')::integer, (p ->> 'lease_seconds')::integer, p_allowed) j));
end $$;
grant execute on function api.claim_jobs(jsonb, bytea[]) to aidar_app;
