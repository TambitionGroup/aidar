-- Bootstrap, Data Design section 16 set 1 and section 04 rules 6 to 8.
-- Run once by the project default owner. The runner wraps roles.sql, this file and the ownership check in ONE transaction,
-- so any difference leaves the database exactly as it was.
-- A second run on a matching database changes nothing.

do $bootstrap$
declare
  problems text[];
begin
  -- Compare every existing design role with the design. Nothing is skipped and nothing is altered in place. A role that is
  -- missing beside aidar_migrator is a difference too: aidar_migrator then does not hold what the design gives it, and the
  -- change set of the step that brought the role adds it.
  problems := pg_temp.role_differences('{}', false);
  if cardinality(problems) > 0 then
    raise exception 'bootstrap refused: %', array_to_string(problems, '; ');
  end if;
  perform pg_temp.create_roles();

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
