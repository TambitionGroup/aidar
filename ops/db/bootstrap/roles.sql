-- The design roles (Data Design 04, Roles and their reach) and the two things that are done with them: compare and create.
-- bootstrap.ts runs this file before 0001 and before each change set that adds a role, in the same transaction. The
-- functions live in the temporary schema of the session, so nothing of this file stays in the database.

do $$
begin
  if current_setting('server_version_num')::int / 10000 <> 18 then
    raise exception 'bootstrap: PostgreSQL 18 is required, found %', current_setting('server_version');
  end if;
  if current_user in ('aidar_ddl', 'aidar_ctx', 'aidar_census', 'aidar_eraser', 'aidar_marker', 'aidar_closer', 'aidar_migrator', 'aidar_app',
                      'aidar_export', 'aidar_loader', 'aidar_restore') then
    raise exception 'bootstrap: run as the project default owner, not as a design role';
  end if;
end $$;

create function pg_temp.design_roles() returns table (name text, can_login boolean, inherits boolean, settings text[])
language sql as $$
  values ('aidar_ddl',      false, true,  '{}'::text[]),
         ('aidar_ctx',      false, true,  '{}'),
         ('aidar_census',   false, true,  '{}'),
         ('aidar_eraser',   false, true,  '{}'),
         ('aidar_marker',   false, true,  '{}'),
         ('aidar_closer',   false, true,  '{}'),
         ('aidar_migrator', true,  true,  '{lock_timeout=5s}'),
         ('aidar_app',      true,  false, '{statement_timeout=10s,lock_timeout=3s,idle_in_transaction_session_timeout=10s}'),
         ('aidar_export',   true,  false, '{default_transaction_read_only=on,statement_timeout=5min}')
$$;

-- The differences between the roles that exist and the design. p_later names the design roles that a database of a former
-- version does not have yet. A role that does not exist is a difference only where p_complete asks for every one.
create function pg_temp.role_differences(p_later text[], p_complete boolean) returns text[]
language plpgsql as $$
declare
  problems text[] := '{}';
  held text[];     -- what aidar_migrator may act as
  e record;
  r record;
begin
  select array_agg(d.name) into held from pg_temp.design_roles() d where not d.can_login and d.name <> all (p_later);

  -- Roles that may exist only during an authorized migration or restore.
  for r in select rolname from pg_roles where rolname in ('aidar_loader', 'aidar_restore') and rolcanlogin loop
    problems := problems || format('%s can log in outside an authorized migration or restore', r.rolname);
  end loop;

  for e in select * from pg_temp.design_roles() loop
    select * into r from pg_roles where rolname = e.name;
    if not found then
      if p_complete and e.name <> all (p_later) then problems := problems || format('%s does not exist', e.name); end if;
      continue;
    end if;
    if e.name = any (p_later) then
      problems := problems || format('%s exists already', e.name);
    end if;
    if r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls
       or r.rolcanlogin <> e.can_login or r.rolinherit <> e.inherits then
      problems := problems || format('%s exists with other attributes', e.name);
    end if;
    if coalesce(r.rolconfig, '{}') <> e.settings then
      problems := problems || format('%s exists with other settings', e.name);
    end if;
    for r in
      with recursive up(roleid) as (
        select m.roleid from pg_auth_members m where m.member = e.name::regrole
        union
        select m.roleid from pg_auth_members m join up on m.member = up.roleid)
      select roleid::regrole::text as parent from up
    loop
      if not (e.name = 'aidar_migrator' and r.parent = any (held)) then
        problems := problems || format('%s is a member of %s', e.name, r.parent);
      end if;
    end loop;
    if e.name = 'aidar_migrator' and (
         select count(*) from pg_auth_members m
         where pg_get_userbyid(m.member) = 'aidar_migrator' and m.set_option and not m.inherit_option and not m.admin_option
           and pg_get_userbyid(m.roleid) = any (held)) <> cardinality(held) then
      problems := problems || format('aidar_migrator does not hold exactly SET on %s', array_to_string(held, ', '));
    end if;
    for r in
      select m.member::regrole::text as holder, m.set_option, m.inherit_option
      from pg_auth_members m where m.roleid = e.name::regrole and (m.set_option or m.inherit_option)
    loop
      if not (r.holder = 'aidar_migrator' and e.name = any (held) and not r.inherit_option) then
        problems := problems || format('%s may act as %s', r.holder, e.name);
      end if;
    end loop;
  end loop;
  return problems;
end $$;

-- Creates the missing roles with every attribute stated. The managed platform demands a password at creation (CP-02).
-- This one is random, made inside the server, never shown and never used: the platform API replaces it (rule 4).
create function pg_temp.create_roles() returns void
language plpgsql as $$
declare
  e record;
  v_setting text;
begin
  for e in select * from pg_temp.design_roles() d where not exists (select 1 from pg_roles where rolname = d.name) loop
    execute format('create role %I nosuperuser nocreatedb nocreaterole noreplication nobypassrls %s %s password %L', e.name,
                   case when e.can_login then 'login' else 'nologin' end,
                   case when e.inherits then 'inherit' else 'noinherit' end,
                   gen_random_uuid()::text || gen_random_uuid()::text);
    foreach v_setting in array e.settings loop
      execute format('alter role %I set %I = %L', e.name, split_part(v_setting, '=', 1), split_part(v_setting, '=', 2));
    end loop;
  end loop;
  for e in select * from pg_temp.design_roles() d where not d.can_login
             and not exists (select 1 from pg_auth_members m where m.roleid = d.name::regrole and m.member = 'aidar_migrator'::regrole) loop
    execute format('grant %I to aidar_migrator with set true, inherit false, admin false', e.name);
  end loop;
end $$;
