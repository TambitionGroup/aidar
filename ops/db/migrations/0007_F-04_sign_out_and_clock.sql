-- Findings N1 and N2 of the foundation review: a sign-out always ends the session, and the change sequence moves.

-- Every write leaves an audit row (Data Design section 07, One transaction). So the change sequence follows the audit
-- table, and no write function can forget it. It moves at the end of the transaction and once, however many rows there
-- are: the lock on the clock is the last one taken, and it is held for a moment only.
drop policy t_update on ops.tenant_clock;
revoke update (change_seq, changed_at) on ops.tenant_clock from aidar_app;
drop function ops.advance_clock();
create policy ctx_update on ops.tenant_clock for update to aidar_ctx using (true) with check (true);
grant update (change_seq, changed_at) on ops.tenant_clock to aidar_ctx;

grant create on schema ops, api to aidar_ctx;
set local role aidar_ctx;

create function ops.advance_clock() returns trigger
language plpgsql security definer set search_path = pg_catalog, ops, pg_temp as $$
begin
  -- row_xid names the last transaction that wrote the row.
  update ops.tenant_clock c set change_seq = c.change_seq + 1, changed_at = ops.clock_now()
  where c.tenant_id = new.tenant_id and c.row_xid <> pg_current_xact_id();
  return null;
end $$;
grant execute on function ops.advance_clock() to aidar_ddl;

-- Ends this session and the widgets that were connected from it. Nothing about the request key can prevent it. A session
-- ends once, so its own ID is the key of the receipt: a repetition finds no session, and a request at the same moment
-- finds the receipt of the first one.
create or replace function api.sign_out(p jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, api, pg_temp as $$
declare
  v_now     timestamptz := ops.clock_now();
  v_session uuid := (access.ctx() ->> 'credential')::uuid;
  v_key     jsonb := p || jsonb_build_object('request_key', v_session);
begin
  perform access.require_route('rest:logout');
  update access.session s set revoked_at = v_now
  where s.tenant_id = access.ctx_tenant() and s.session_id = v_session and s.revoked_at is null;
  if not found then
    return (select r.result || jsonb_build_object('receipt_id', r.receipt_id) from ops.receipt r
            where r.tenant_id = access.ctx_tenant() and r.principal_id = access.ctx_principal()
              and r.operation = 'logout' and r.request_key = v_session::text);
  end if;
  update access.widget_grant w set revoked_at = v_now
  where w.tenant_id = access.ctx_tenant() and w.session_id = v_session and w.revoked_at is null;
  insert into ops.audit_event (tenant_id, actor, principal_kind, action, object_kind, object_id, outcome)
    values (access.ctx_tenant(), access.ctx_actor(), 'user', 'sign_out', 'session', v_session, 'committed');
  return jsonb_build_object('revoked_at', v_now, 'receipt_id',
    access.keep_receipt('logout', v_key, jsonb_build_object('revoked_at', v_now)));
end $$;

set local role aidar_ddl;
revoke create on schema ops, api from aidar_ctx;

create constraint trigger advance_clock after insert on ops.audit_event
  deferrable initially deferred for each row execute function ops.advance_clock();
