-- The change set of step DD-04: the role aidar_eraser for a database that an earlier version has set up (Data Design 04,
-- rule 7). Run once by the project default owner, after the last migration of the earlier version and before the first one
-- of DD-04. A new database does not need it, because the bootstrap makes every role. The runner puts roles.sql before it, in
-- ONE transaction. A second run changes nothing. It also makes the two roles of step PA-02, which such a database lacks as well.

do $change$
declare
  problems text[];
begin
  if cardinality(pg_temp.role_differences('{}', true)) = 0 then return; end if;
  problems := pg_temp.role_differences('{aidar_eraser,aidar_marker,aidar_closer}', true);
  if cardinality(problems) > 0 then
    raise exception 'change set refused: %', array_to_string(problems, '; ');
  end if;
  perform pg_temp.create_roles();
  problems := pg_temp.role_differences('{}', true);
  if cardinality(problems) > 0 then
    raise exception 'change set refused: %', array_to_string(problems, '; ');
  end if;
end $change$;
