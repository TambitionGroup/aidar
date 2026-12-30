-- Bootstrap, Data Design section 16 set 1 and section 04 rules 6 to 8.
-- Run once by the project default owner. The runner wraps this file and the ownership check in ONE transaction,
-- so any difference leaves the database exactly as it was.
-- A second run on a matching database changes nothing.

do $bootstrap$
declare
  problems text[] := '{}';
  r record;
  e record;
  me name := current_user;
  setting text;
begin
  if current_setting('server_version_num')::int / 10000 <> 18 then
    raise exception 'bootstrap: PostgreSQL 18 is required, found %', current_setting('server_version');
  end if;
  if me ~ '^aidar_(ddl|ctx|census|migrator|app|export|loader|restore)$' then
    raise exception 'bootstrap: run as the project default owner, not as a design role';
  end if;

  -- Roles that may exist only during an authorized migration or restore.
  for r in select rolname from pg_roles where rolname in ('aidar_loader', 'aidar_restore') and rolcanlogin loop
    problems := problems || format('%s can log in outside an authorized migration or restore', r.rolname);
  end loop;

  -- Compare every existing design role with the design. Nothing is skipped and nothing is altered in place.
  for e in select * from (values
      ('aidar_ddl',      false, true,  '{}'),
      ('aidar_ctx',      false, true,  '{}'),
      ('aidar_census',   false, true,  '{}'),
      ('aidar_migrator', true,  true,  '{lock_timeout=5s}'),
      ('aidar_app',      true,  false, '{statement_timeout=10s,lock_timeout=3s,idle_in_transaction_session_timeout=10s}'),
      ('aidar_export',   true,  false, '{default_transaction_read_only=on,statement_timeout=5min}')
      ) as v(name, can_login, inherits, settings) loop
    select * into r from pg_roles where rolname = e.name;
    continue when not found;
    if r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls
       or r.rolcanlogin <> e.can_login or r.rolinherit <> e.inherits then
      problems := problems || format('%s exists with other attributes', e.name);
    end if;
    if coalesce(r.rolconfig, '{}') <> e.settings::text[] then
      problems := problems || format('%s exists with other settings', e.name);
    end if;
    for r in
      with recursive up(roleid) as (
        select m.roleid from pg_auth_members m where m.member = e.name::regrole
        union
        select m.roleid from pg_auth_members m join up on m.member = up.roleid)
      select roleid::regrole::text as parent from up
    loop
      if not (e.name = 'aidar_migrator' and r.parent in ('aidar_ddl', 'aidar_ctx', 'aidar_census')) then
        problems := problems || format('%s is a member of %s', e.name, r.parent);
      end if;
    end loop;
    if e.name = 'aidar_migrator' and (
         select count(*) from pg_auth_members m
         where pg_get_userbyid(m.member) = 'aidar_migrator' and m.set_option and not m.inherit_option and not m.admin_option
           and pg_get_userbyid(m.roleid) in ('aidar_ddl', 'aidar_ctx', 'aidar_census')) <> 3 then
      problems := problems || 'aidar_migrator does not hold exactly SET on aidar_ddl, aidar_ctx and aidar_census'::text;
    end if;
    for r in
      select m.member::regrole::text as holder, m.set_option, m.inherit_option
      from pg_auth_members m where m.roleid = e.name::regrole and (m.set_option or m.inherit_option)
    loop
      if not (r.holder = 'aidar_migrator' and e.name in ('aidar_ddl', 'aidar_ctx', 'aidar_census') and not r.inherit_option) then
        problems := problems || format('%s may act as %s', r.holder, e.name);
      end if;
    end loop;
  end loop;
  if cardinality(problems) > 0 then
    raise exception 'bootstrap refused: %', array_to_string(problems, '; ');
  end if;

  -- Create the missing roles with every attribute stated. The managed platform demands a password at creation (CP-02).
  -- This one is random, made inside the server, never shown and never used: the platform API replaces it (rule 4).
  for e in select * from (values
      ('aidar_ddl',      false, true,  '{}'),
      ('aidar_ctx',      false, true,  '{}'),
      ('aidar_census',   false, true,  '{}'),
      ('aidar_migrator', true,  true,  '{lock_timeout=5s}'),
      ('aidar_app',      true,  false, '{statement_timeout=10s,lock_timeout=3s,idle_in_transaction_session_timeout=10s}'),
      ('aidar_export',   true,  false, '{default_transaction_read_only=on,statement_timeout=5min}')
      ) as v(name, can_login, inherits, settings) loop
    if not exists (select 1 from pg_roles where rolname = e.name) then
      execute format('create role %I nosuperuser nocreatedb nocreaterole noreplication nobypassrls %s %s password %L', e.name,
                     case when e.can_login then 'login' else 'nologin' end,
                     case when e.inherits then 'inherit' else 'noinherit' end,
                     gen_random_uuid()::text || gen_random_uuid()::text);
      foreach setting in array e.settings::text[] loop
        execute format('alter role %I set %I = %L', e.name, split_part(setting, '=', 1), split_part(setting, '=', 2));
      end loop;
      if e.name = 'aidar_migrator' then
        grant aidar_ddl, aidar_ctx, aidar_census to aidar_migrator with set true, inherit false, admin false;
      end if;
    end if;
  end loop;

  execute format('revoke temporary on database %I from public', current_database());
  execute format('grant create on database %I to aidar_ddl', current_database());
end $bootstrap$;

revoke create on schema public from public;

create schema if not exists ext;
create extension if not exists pgcrypto schema ext;
create extension if not exists btree_gist schema ext;
create extension if not exists pg_trgm schema ext;
create extension if not exists vector schema ext;
grant usage on schema ext to aidar_ddl, aidar_ctx;
