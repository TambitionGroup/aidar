-- TEST ONLY (TEST-05). Replaces ops.clock_now() with a variant that a test can pin for its own session.
-- The deployment check fails while this variant is installed.
set local role aidar_ddl;
create or replace function ops.clock_now() returns timestamptz
language sql volatile set search_path = pg_catalog, ops, pg_temp
as $$ select coalesce(nullif(current_setting('aidar_test.now', true), '')::timestamptz, clock_timestamp()) $$;
reset role;
