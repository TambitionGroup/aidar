-- TEST ONLY. Imitates what the managed platform gives a new project, so that the bootstrap meets the same start
-- as on Neon: an administrator role named after the database, with BYPASSRLS, that owns the database.
-- Run by the container superuser. Never part of a deployment.
create role neon_superuser nologin createdb createrole bypassrls;
grant pg_read_all_data, pg_write_all_data to neon_superuser;
create role aidar_owner login createdb createrole bypassrls;
grant neon_superuser to aidar_owner;
