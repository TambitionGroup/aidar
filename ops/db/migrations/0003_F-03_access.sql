-- Migration set 2, part 2: accounts, workspaces, grants and credentials (Data Design section 06).
-- Every table of this file is class C unless noted: aidar_app holds nothing and reaches it through functions.

create table access.account (
  account_id uuid primary key default gen_random_uuid(),
  state      text not null default 'active' check (state in ('active', 'suspended', 'closed')),
  created_at timestamptz not null default ops.clock_now(),
  closed_at  timestamptz,
  row_xid    xid8 not null
);

create table access.identity (             -- issuer and subject are the identity. No mail address is stored.
  issuer     text not null,
  subject    text not null,
  account_id uuid not null references access.account,
  created_at timestamptz not null default ops.clock_now(),
  row_xid    xid8 not null,
  primary key (issuer, subject)
);
create index identity_account on access.identity (account_id);

create table access.tenant (
  tenant_id        uuid primary key default gen_random_uuid(),
  owner_account_id uuid not null references access.account,
  zone             text not null,
  locale           text not null,
  second_locale    text,
  currency         char(3) not null check (currency ~ '^[A-Z]{3}$'),
  state            text not null default 'active' check (state in ('active', 'suspended', 'closed')),
  grant_epoch      bigint not null default 1,   -- raised by every change of authority, section 06
  created_at       timestamptz not null default ops.clock_now(),
  row_xid          xid8 not null
);
create index tenant_owner on access.tenant (owner_account_id);

create table access.membership (
  tenant_id  uuid not null references access.tenant,
  account_id uuid not null references access.account,
  role       text not null check (role in ('owner', 'editor', 'viewer')),
  state      text not null default 'active' check (state in ('active', 'suspended', 'revoked')),
  created_at timestamptz not null default ops.clock_now(),
  row_xid    xid8 not null,
  primary key (tenant_id, account_id)
);
create index membership_account on access.membership (account_id);

create table access.subject (                      -- class T
  tenant_id             uuid not null references access.tenant,
  subject_id            uuid not null default gen_random_uuid(),
  kind                  text not null check (kind in ('self', 'dependent', 'relative')),
  display_alias         text not null check (char_length(display_alias) between 1 and 80),
  managed_by_account_id uuid references access.account,
  state                 text not null default 'active' check (state in ('active', 'suspended', 'closed')),
  health_subject_id     uuid,
  created_at            timestamptz not null default ops.clock_now(),
  row_xid               xid8 not null,
  primary key (tenant_id, subject_id),
  check (kind <> 'self' or managed_by_account_id is not null)
);
create unique index subject_self on access.subject (tenant_id, managed_by_account_id) where kind = 'self';

create table access.grant (
  tenant_id          uuid not null,
  grant_id           uuid not null default gen_random_uuid(),
  grantor_account_id uuid not null references access.account,
  grantee_account_id uuid not null references access.account,
  subject_id         uuid not null,
  purpose            text not null check (purpose in ('health.read', 'health.write')),
  record_types       text[],                       -- null: every record type
  valid_from         timestamptz not null default ops.clock_now(),
  valid_to           timestamptz,
  state              text not null default 'active' check (state in ('active', 'suspended', 'revoked')),
  epoch              bigint not null default 1,
  created_at         timestamptz not null default ops.clock_now(),
  row_xid            xid8 not null,
  primary key (tenant_id, grant_id),
  foreign key (tenant_id, subject_id) references access.subject
);
create index grant_grantee on access.grant (tenant_id, grantee_account_id);

create table access.session (
  tenant_id           uuid not null,
  session_id          uuid not null default gen_random_uuid(),
  account_id          uuid not null references access.account,
  verifier            bytea not null unique check (octet_length(verifier) = 32),
  created_at          timestamptz not null default ops.clock_now(),
  last_used_at        timestamptz not null default ops.clock_now(),
  idle_expires_at     timestamptz not null,
  absolute_expires_at timestamptz not null,
  revoked_at          timestamptz,
  primary key (tenant_id, session_id),
  foreign key (tenant_id, account_id) references access.membership
);

create table access.connector (                    -- class T, token column class C
  tenant_id           uuid not null references access.tenant,
  connector_id        uuid not null default gen_random_uuid(),
  provider            text not null,
  account_alias       text not null,
  scopes              text[] not null default '{}',
  encrypted_token_ref text,
  state               text not null default 'active' check (state in ('active', 'suspended', 'revoked', 'unverified')),
  epoch               bigint not null default 1,
  health_subject_id   uuid,
  created_at          timestamptz not null default ops.clock_now(),
  row_xid             xid8 not null,
  primary key (tenant_id, connector_id),
  foreign key (tenant_id, health_subject_id) references access.subject
);

create table access.client_grant (
  tenant_id          uuid not null,
  client_grant_id    uuid not null default gen_random_uuid(),
  account_id         uuid not null references access.account,
  client_ref         text not null,
  client_name        text not null,
  scopes             text[] not null check (cardinality(scopes) > 0),
  health_subject_ids uuid[] not null default '{}', -- the subjects named for a health scope
  epoch              bigint not null default 1,
  created_at         timestamptz not null default ops.clock_now(),
  last_used_at       timestamptz,
  revoked_at         timestamptz,
  row_xid            xid8 not null,
  primary key (tenant_id, client_grant_id),
  foreign key (tenant_id, account_id) references access.membership
);

create table access.client_token (                 -- helper table of client_grant: the verifiers begin_request accepts
  tenant_id       uuid not null,
  token_id        uuid not null default gen_random_uuid(),
  client_grant_id uuid not null,
  kind            text not null check (kind in ('code', 'access', 'refresh')),
  verifier        bytea not null unique check (octet_length(verifier) = 32),
  resource        text not null,
  grant_epoch     bigint not null,                 -- client_grant.epoch at issue. A scope change ends older tokens.
  redirect_uri    text,
  code_challenge  text,
  created_at      timestamptz not null default ops.clock_now(),
  expires_at      timestamptz not null,
  used_at         timestamptz,                     -- a code or refresh token is good for one use
  revoked_at      timestamptz,
  primary key (tenant_id, token_id),
  foreign key (tenant_id, client_grant_id) references access.client_grant,
  check ((kind = 'code') = (code_challenge is not null and redirect_uri is not null))
);
create index client_token_grant on access.client_token (tenant_id, client_grant_id);

create table access.consent_event (                -- class T, append-only
  tenant_id         uuid not null references access.tenant,
  consent_event_id  uuid not null default gen_random_uuid(),
  connector_id      uuid,
  client_grant_id   uuid,
  action            text not null check (action in ('granted', 'changed', 'revoked')),
  scopes            text[] not null default '{}',
  actor             uuid not null,
  health_subject_id uuid,
  occurred_at       timestamptz not null default ops.clock_now(),
  row_xid           xid8 not null,
  primary key (tenant_id, consent_event_id),
  foreign key (tenant_id, connector_id) references access.connector,
  foreign key (tenant_id, client_grant_id) references access.client_grant,
  check (num_nonnulls(connector_id, client_grant_id) = 1)
);
create index consent_event_connector on access.consent_event (tenant_id, connector_id);
create index consent_event_client on access.consent_event (tenant_id, client_grant_id);

create table access.widget_grant (
  tenant_id         uuid not null,
  widget_grant_id   uuid not null default gen_random_uuid(),
  account_id        uuid not null references access.account,
  session_id        uuid not null,
  verifier          bytea not null unique check (octet_length(verifier) = 32),
  fields            text[] not null default '{}',
  health_subject_id uuid,                          -- set only when the user enabled the Health option
  grant_version     integer not null default 1,
  created_at        timestamptz not null default ops.clock_now(),
  last_used_at      timestamptz,
  expires_at        timestamptz not null,
  revoked_at        timestamptz,
  row_xid           xid8 not null,
  primary key (tenant_id, widget_grant_id),
  foreign key (tenant_id, account_id) references access.membership,
  foreign key (tenant_id, health_subject_id) references access.subject
);

create table access.device_binding (
  tenant_id         uuid not null,
  binding_id        uuid not null default gen_random_uuid(),
  account_id        uuid not null references access.account,  -- who paired it: that person's rights are rechecked
  subject_id        uuid not null,
  verifier          bytea not null unique check (octet_length(verifier) = 32),
  enabled_types     text[] not null default '{}',
  zone              text not null,
  grant_epoch       bigint not null default 1,
  paired_session_id uuid not null,
  created_at        timestamptz not null default ops.clock_now(),
  last_used_at      timestamptz,
  expires_at        timestamptz not null,
  revoked_at        timestamptz,
  row_xid           xid8 not null,
  primary key (tenant_id, binding_id),
  foreign key (tenant_id, account_id) references access.membership,
  foreign key (tenant_id, subject_id) references access.subject
);

create table access.service_credential (           -- not a person: scheduled handler, export, loader, restore utility
  credential_id uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('job_service', 'export', 'loader', 'restore')),
  verifier      bytea not null unique check (octet_length(verifier) = 32),
  session_role  name not null,
  state         text not null default 'active' check (state in ('active', 'revoked')),
  created_at    timestamptz not null default ops.clock_now(),
  rotated_at    timestamptz,
  check (session_role = case kind when 'job_service' then 'aidar_app' when 'export' then 'aidar_export'
                                  when 'loader' then 'aidar_loader' else 'aidar_restore' end)
);

------------------------------------------------------------------------------------------------------------------------
-- Register, row security and change capture
------------------------------------------------------------------------------------------------------------------------

select ops.register_table('access.account', 'exported', p_restricting => '{state}', p_journaled => true);
select ops.register_table('access.identity', 'exported');
select ops.register_table('access.tenant', 'exported', p_restricting => '{state}', p_journaled => true);
select ops.register_table('access.membership', 'exported', p_restricting => '{state,role}', p_journaled => true);
select ops.register_table('access.subject', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'state closes a list entry and grants nothing. The grants carry the authority.');
select ops.register_table('access.grant', 'exported', p_journaled => true,
  p_restricting => '{state,valid_from,valid_to,record_types}');
select ops.register_table('access.session', 'excluded', p_journaled => true,
  p_reason => 'Credential. Every session is revoked after a restore.');
select ops.register_table('access.connector', 'exported', p_excluded => '{encrypted_token_ref}', p_journaled => true,
  p_restricting => '{state,scopes,health_subject_id}');
select ops.register_table('access.client_grant', 'exported', p_restricting => '{revoked_at,scopes,health_subject_ids}',
  p_journaled => true);
select ops.register_table('access.client_token', 'excluded', p_journaled => true,
  p_reason => 'Credential. Every token is revoked after a restore.');
select ops.register_table('access.consent_event', 'exported', p_restricting => '{health_subject_id}',
  p_reason => 'scopes is a record of the past, not a right');
select ops.register_table('access.widget_grant', 'exported', p_excluded => '{verifier}', p_journaled => true,
  p_restricting => '{revoked_at,health_subject_id,fields}');
select ops.register_table('access.device_binding', 'exported', p_excluded => '{verifier}', p_journaled => true,
  p_restricting => '{revoked_at,enabled_types}');
select ops.register_table('access.service_credential', 'excluded', p_reason => 'Credential. A restore issues new ones.');

-- Journal: every change that takes authority away (section 14, restricting state).
create trigger journal after update on access.account
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('account', 'account_id', 'closed');
create trigger journal after update on access.tenant
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('tenant', 'tenant_id', 'closed');
create trigger journal after update on access.membership
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('membership', 'account_id', 'revoked');
create trigger journal_role after update on access.membership
  for each row when (array_position(array['viewer','editor','owner'], new.role) < array_position(array['viewer','editor','owner'], old.role))
  execute function ops.journal_revocation('membership', 'account_id', 'role_lowered');
create trigger journal after update on access.grant
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('grant', 'grant_id', 'revoked');
create trigger journal_narrowed after update on access.grant
  for each row when (new.valid_from > old.valid_from
    or coalesce(new.valid_to, 'infinity') < coalesce(old.valid_to, 'infinity')
    or (new.record_types is not null and (old.record_types is null or not old.record_types <@ new.record_types)))
  execute function ops.journal_revocation('grant', 'grant_id', 'narrowed');
create trigger journal after update on access.connector
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('connector', 'connector_id', 'revoked');
create trigger journal_narrowed after update on access.connector
  for each row when (not old.scopes <@ new.scopes)
  execute function ops.journal_revocation('connector', 'connector_id', 'narrowed');
create trigger journal after update on access.session
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function ops.journal_revocation('session', 'session_id', 'revoked');
create trigger journal after update on access.client_grant
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function ops.journal_revocation('client_grant', 'client_grant_id', 'revoked');
create trigger journal_narrowed after update on access.client_grant
  for each row when (not old.scopes <@ new.scopes or not old.health_subject_ids <@ new.health_subject_ids)
  execute function ops.journal_revocation('client_grant', 'client_grant_id', 'narrowed');
create trigger journal after update on access.client_token
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function ops.journal_revocation('client_token', 'token_id', 'revoked');
create trigger journal after update on access.widget_grant
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function ops.journal_revocation('widget_grant', 'widget_grant_id', 'revoked');
create trigger journal after update on access.device_binding
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function ops.journal_revocation('device_binding', 'binding_id', 'revoked');

-- Class T tables of this namespace.
select ops.add_root_policies('access.subject', 'access', true, true);
grant select, insert (tenant_id, subject_id, kind, display_alias, managed_by_account_id, state, health_subject_id),
  update (display_alias, state) on access.subject to aidar_app;
-- Through the runtime role a person can add only people without a login. The own subject is created at first sign-in.
create policy no_self on access.subject as restrictive for insert to aidar_app with check (kind <> 'self');

select ops.add_root_policies('access.connector', 'access', true, true);
grant select (tenant_id, connector_id, provider, account_alias, scopes, state, epoch, health_subject_id, created_at),
  insert (tenant_id, connector_id, provider, account_alias, scopes, state, health_subject_id),
  update (account_alias, scopes, state, epoch) on access.connector to aidar_app;

select ops.add_root_policies('access.consent_event', 'access', true, false);
grant select, insert (tenant_id, consent_event_id, connector_id, client_grant_id, action, scopes, actor, health_subject_id)
  on access.consent_event to aidar_app;
create policy own_actor on access.consent_event as restrictive for insert to aidar_app
  with check (actor = (select access.ctx_actor()));

-- aidar_ctx: resolve a credential before a tenant is known, and create one private workspace at first sign-in.
do $$
declare t text;
begin
  foreach t in array array['account','identity','tenant','membership','subject','session','client_grant','client_token',
                           'grant','widget_grant','device_binding','service_credential'] loop
    execute format('create policy ctx_read on access.%I for select to aidar_ctx using (true)', t);
    execute format('grant select on access.%I to aidar_ctx', t);
  end loop;
  foreach t in array array['account','identity','tenant','membership','subject','session','client_grant','client_token','consent_event'] loop
    execute format('create policy ctx_insert on access.%I for insert to aidar_ctx with check (true)', t);
    execute format('grant insert on access.%I to aidar_ctx', t);
  end loop;
  foreach t in array array['tenant','session','client_grant','client_token','widget_grant','device_binding'] loop
    execute format('create policy ctx_update on access.%I for update to aidar_ctx using (true) with check (true)', t);
  end loop;
end $$;
grant update (grant_epoch) on access.tenant to aidar_ctx;
grant update (last_used_at, idle_expires_at, revoked_at) on access.session to aidar_ctx;
grant update (last_used_at, revoked_at) on access.client_grant, access.widget_grant, access.device_binding to aidar_ctx;
grant update (used_at, revoked_at) on access.client_token to aidar_ctx;

-- The grant epoch of the workspace rises with every change of authority.
grant create on schema access to aidar_ctx;
set local role aidar_ctx;
create function access.raise_epoch() returns trigger
language plpgsql security definer set search_path = pg_catalog, access, pg_temp as $$
begin
  update access.tenant t set grant_epoch = t.grant_epoch + 1 where t.tenant_id = new.tenant_id;
  return new;
end $$;
grant execute on function access.raise_epoch() to aidar_ddl;
set local role aidar_ddl;
revoke create on schema access from aidar_ctx;

create trigger epoch after insert or update on access.grant
  for each row execute function access.raise_epoch();
create trigger epoch after insert or update on access.membership
  for each row execute function access.raise_epoch();
create trigger epoch after update of state, scopes on access.connector
  for each row execute function access.raise_epoch();
create trigger epoch after update of state on access.subject
  for each row execute function access.raise_epoch();
create trigger epoch after update of state on access.tenant
  for each row when (old.state is distinct from new.state) execute function access.raise_epoch();
