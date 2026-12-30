-- TEST ONLY. Functions that the adapter conformance suite calls (TEST-07). The release check refuses this schema.
create schema conformance;
grant usage on schema conformance to aidar_app;

create function conformance.echo(p_args jsonb) returns jsonb language sql stable
  set search_path = pg_catalog, conformance, pg_temp as $$ select p_args $$;

create function conformance.probe(p_args jsonb) returns jsonb language sql stable
  set search_path = pg_catalog, conformance, pg_temp as $$
  select jsonb_build_object(
    'login', session_user, 'kind', access.ctx_kind(), 'tenant', access.ctx_tenant(), 'actor', access.ctx_actor(),
    'raw_context', coalesce(current_setting('aidar.ctx', true), ''),
    'isolation', current_setting('transaction_isolation'), 'read_only', current_setting('transaction_read_only'),
    'statement_timeout', current_setting('statement_timeout'))
$$;

create function conformance.shapes(p_args jsonb) returns jsonb language sql stable
  set search_path = pg_catalog, conformance, pg_temp as $$
  select jsonb_build_object(
    'text', '家庭 café "quoted" \ back', 'nothing', null, 'yes', true, 'integer', 42, 'negative', -1.5,
    'big_integer', (9007199254740993::bigint)::text, 'exact_decimal', (123456789012345678.90::numeric)::text,
    'date', date '2027-04-12', 'instant', to_jsonb(timestamptz '2027-04-12T08:35:00-04:00' at time zone 'UTC'),
    'uuid', uuid '00000000-0000-4000-8000-000000000001', 'bytes', encode('\x00ff10'::bytea, 'hex'),
    'empty_list', '[]'::jsonb, 'list', to_jsonb(array['b', 'a']), 'nested', jsonb_build_object('empty', '{}'::jsonb))
$$;

create function conformance.nothing(p_args jsonb) returns jsonb language sql stable
  set search_path = pg_catalog, conformance, pg_temp as $$ select null::jsonb $$;

create function conformance.fail(p_args jsonb) returns jsonb language plpgsql volatile
  set search_path = pg_catalog, conformance, pg_temp as $$
begin raise exception 'private detail of the database' using errcode = p_args ->> 'sqlstate'; end $$;

create function conformance.wait(p_args jsonb) returns jsonb language plpgsql volatile
  set search_path = pg_catalog, conformance, pg_temp as $$
begin perform pg_sleep((p_args ->> 'seconds')::float8); return '{}'; end $$;

create function conformance.write(p_args jsonb) returns jsonb language plpgsql volatile
  set search_path = pg_catalog, conformance, pg_temp as $$
begin
  insert into ops.exception (tenant_id, kind, object_kind)
  values (access.ctx_tenant(), 'conformance', p_args ->> 'marker');
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, outcome)
  values (access.ctx_tenant(), access.ctx_actor(), access.ctx_kind(), 'conformance', 'exception', 'committed');
  if p_args ? 'sqlstate' then raise exception 'after the write' using errcode = p_args ->> 'sqlstate'; end if;
  return jsonb_build_object('seq', (select c.change_seq::text from ops.tenant_clock c));
end $$;

create function conformance.find(p_args jsonb) returns jsonb language sql stable
  set search_path = pg_catalog, conformance, pg_temp as $$
  select jsonb_build_object('rows', count(*)) from ops.exception where object_kind = p_args ->> 'marker'
$$;

grant execute on all functions in schema conformance to aidar_app;
