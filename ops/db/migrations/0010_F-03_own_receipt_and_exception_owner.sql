-- Additions of the reviewed design at PR 2 5e032d7: the own receipt (index row A-19) and exceptions of one source owner
-- (Data Design section 09).

-- A caller with health.write alone finds the receipts of its own writes, never those of others and never the record.
-- The receipt holds identifiers, version and disposition only. A withdrawn write right ends it.
create policy own_receipt on ops.receipt for select to aidar_app
  using (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('ops.read'))
    and principal_kind = (select access.ctx_kind()) and principal_id = (select access.ctx_principal())
    and health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[]));

alter table ops.exception
  add column row_version      integer not null default 1 check (row_version >= 1),
  add column owner_account_id uuid references access.account,   -- null: every member with the purpose sees the line
  add column connection_id    uuid,
  add column source_ref       text check (char_length(source_ref) between 1 and 200),      -- the message or item
  add column source_revision  text check (char_length(source_revision) between 1 and 200),
  add column evidence_id      uuid,                             -- opens the original
  add column closed_at        timestamptz,
  add column closed_by        uuid,
  add column closed_reason    text check (closed_reason ~ '^[a-z_]{1,64}$'), -- exact. The contract lists the values.
  add column closed_note      text check (char_length(closed_note) between 1 and 500),
  add foreign key (tenant_id, connection_id) references source.connection,
  add foreign key (tenant_id, evidence_id) references source.evidence,
  add check ((state = 'resolved') = (closed_at is not null and closed_reason is not null)),
  add check (state = 'resolved' or num_nonnulls(closed_at, closed_by, closed_reason, closed_note) = 0),
  add check (source_revision is null or source_ref is not null),
  add check (kind <> 'marked_urgent_unplaced'
    or num_nulls(connection_id, source_ref, source_revision, evidence_id) = 0 and health_subject_id is null);

-- One line stands for one revision of a marked item, open or closed. Any other line is open only once for its reference.
create unique index exception_urgent on ops.exception (tenant_id, connection_id, source_ref, source_revision)
  where kind = 'marked_urgent_unplaced';
create unique index exception_reference on ops.exception
  (tenant_id, kind, object_kind, object_id, connection_id, source_ref, source_revision) nulls not distinct
  where state = 'open' and source_ref is not null;
create index exception_connection on ops.exception (tenant_id, connection_id);
create index exception_evidence on ops.exception (tenant_id, evidence_id);

-- The version follows the state by itself. A closed line of a marked item stays closed, and only a person closes an open
-- one, apart from the write that files the item or brings its newer revision.
create function ops.guard_exception() returns trigger
language plpgsql set search_path = pg_catalog, ops, pg_temp as $$
begin
  if new.state = old.state then return new; end if;
  new.row_version := old.row_version + 1;
  if new.kind = 'marked_urgent_unplaced' then
    if new.state = 'open' then
      raise exception 'a closed line is not opened again' using errcode = '23514';
    elsif access.ctx_kind() <> 'user' and new.closed_reason not in ('filed', 'replaced') then
      raise exception 'only a person closes this line' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger guard before update on ops.exception for each row execute function ops.guard_exception();

-- The owner condition is part of both policies. As a policy of its own it would open the line to every member, because
-- PostgreSQL joins permissive policies with OR. The insert check, the export and the census do not carry it.
alter policy t_read on ops.exception
  using (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('ops.read'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.read'))::uuid[]))
    and (owner_account_id is null or owner_account_id = (select access.ctx_actor())));
alter policy t_update on ops.exception
  using (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('ops.write'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[]))
    and (owner_account_id is null or owner_account_id = (select access.ctx_actor())))
  with check (tenant_id = (select access.ctx_tenant()) and (select access.ctx_allows('ops.write'))
    and (health_subject_id is null or health_subject_id = any ((select access.ctx_subjects('health.write'))::uuid[]))
    and (owner_account_id is null or owner_account_id = (select access.ctx_actor())));

grant insert (connection_id, source_ref, source_revision, evidence_id, owner_account_id),
  update (closed_at, closed_by, closed_reason, closed_note) on ops.exception to aidar_app;
grant select (row_version, owner_account_id, connection_id, source_ref, source_revision, evidence_id, closed_at, closed_by,
              closed_reason, closed_note) on ops.exception to aidar_export;
