-- Step W-06: facts on two clocks, the correction transaction, the one resolver, the history of a fact, and the answers to
-- the claims of a meeting note (Data Design sections 08, 09 and 10). Every function runs with the rights of its caller.

------------------------------------------------------------------------------------------------------------------------
-- Facts and their versions
------------------------------------------------------------------------------------------------------------------------

create table knowledge.node (                       -- the stable identity of a project, person, trip or thing
  tenant_id         uuid not null references access.tenant,
  node_id           uuid not null default gen_random_uuid(),
  kind              text not null check (kind ~ '^[a-z_]{1,64}$'),
  created_at        timestamptz not null default ops.clock_now(),
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, node_id)
);

create table knowledge.node_version (               -- its reviewed names
  tenant_id   uuid not null,
  node_id     uuid not null,
  version_no  integer not null check (version_no >= 1),
  label       text not null check (char_length(label) between 1 and 200),
  aliases     text[] not null default '{}' check (cardinality(aliases) <= 50),
  actor       uuid not null,
  recorded_at timestamptz not null default ops.clock_now(),
  row_xid     xid8 not null,
  primary key (tenant_id, node_id, version_no),
  foreign key (tenant_id, node_id) references knowledge.node
);

create table knowledge.typed_edge (                 -- one fact: an entity and what is said of it
  tenant_id         uuid not null references access.tenant,
  edge_id           uuid not null default gen_random_uuid(),
  from_node_id      uuid not null,
  predicate         text not null check (predicate ~ '^[a-z_]{1,64}$'),
  single_valued     boolean not null,
  to_node_id        uuid,                           -- a relation with several targets has one edge for each target
  rejection_key     text check (char_length(rejection_key) between 1 and 200),
  health_subject_id uuid,                           -- set from its ends when the row is written
  row_xid           xid8 not null,
  primary key (tenant_id, edge_id),
  unique (tenant_id, edge_id, single_valued),
  foreign key (tenant_id, from_node_id) references knowledge.node,
  foreign key (tenant_id, to_node_id) references knowledge.node,
  check (to_node_id is null or not single_valued)
);
create unique index typed_edge_fact_key on knowledge.typed_edge (tenant_id, from_node_id, predicate, to_node_id) nulls not distinct;
create index typed_edge_to on knowledge.typed_edge (tenant_id, to_node_id) where to_node_id is not null;

create table knowledge.decision (                   -- decided_at is the knowledge time of every row that it writes or closes
  tenant_id           uuid not null references access.tenant,
  decision_id         uuid not null default gen_random_uuid(),
  kind                text not null check (kind in ('correction', 'later_change')),
  actor               uuid not null,
  decided_at          timestamptz not null default ops.clock_now(),
  expected_version_id uuid,                         -- what the person saw. Null: nothing was recorded.
  reason              text check (char_length(reason) between 1 and 500),
  receipt_id          uuid not null,
  health_subject_id   uuid,
  row_xid             xid8 not null,
  primary key (tenant_id, decision_id),
  foreign key (tenant_id, receipt_id) references ops.receipt
);
create index decision_receipt on knowledge.decision (tenant_id, receipt_id);

-- What identifies a value among the values of one fact. A fact with a single value has one empty key.
create function knowledge.value_key(p_single boolean, p_object uuid, p_norm jsonb, p_text text) returns text
language sql immutable set search_path = pg_catalog, knowledge, pg_temp
as $$ select case when p_single then '' else coalesce(p_object::text, p_norm::text, p_text, '') end $$;

create table knowledge.edge_version (
  tenant_id           uuid not null,
  edge_version_id     uuid not null default gen_random_uuid(),
  edge_id             uuid not null,
  single_valued       boolean not null,
  state               text not null check (state in ('proposed', 'confirmed', 'disputed', 'declined')),
  value_text          text check (char_length(value_text) between 1 and 500), -- original wording, for example Friday
  value_norm          jsonb,
  object_node_id      uuid,
  polarity            boolean not null default true, -- false: this value does not hold
  value_key           text generated always as (knowledge.value_key(single_valued, object_node_id, value_norm, value_text)) stored,
  origin_version_id   uuid,                         -- null: this row asserts a value. Set: a retained part of that assertion.
  valid_from          timestamptz,
  valid_from_state    text not null default 'known' check (valid_from_state in ('known', 'unbounded', 'unknown')),
  valid_to            timestamptz,
  valid_to_state      text not null default 'open' check (valid_to_state in ('known', 'open', 'unknown')),
  valid_precision     text not null default 'day' check (valid_precision in ('instant', 'day', 'month', 'year')),
  recorded_at         timestamptz not null,
  superseded_at       timestamptz,
  written_by_decision uuid,                         -- null for an original recording
  closed_by_decision  uuid,
  source_observed_at  timestamptz,                  -- never used as knowledge time
  actor_id            uuid not null,
  rule_version        text not null check (char_length(rule_version) between 1 and 64),
  grant_epoch         bigint not null,
  receipt_id          uuid not null,
  row_xid             xid8 not null,
  primary key (tenant_id, edge_version_id),
  unique (tenant_id, edge_id, edge_version_id),
  foreign key (tenant_id, edge_id, single_valued) references knowledge.typed_edge (tenant_id, edge_id, single_valued),
  foreign key (tenant_id, edge_id, origin_version_id) references knowledge.edge_version (tenant_id, edge_id, edge_version_id),
  foreign key (tenant_id, object_node_id) references knowledge.node,
  foreign key (tenant_id, written_by_decision) references knowledge.decision,
  foreign key (tenant_id, closed_by_decision) references knowledge.decision,
  check (num_nonnulls(value_text, object_node_id) >= 1),
  check ((valid_from_state = 'known') = (valid_from is not null)),
  check ((valid_to_state = 'known') = (valid_to is not null)),
  check (valid_from is null or valid_to is null or valid_from < valid_to),
  check (superseded_at is null or recorded_at < superseded_at),
  check ((superseded_at is null) = (closed_by_decision is null)),
  constraint one_confirmed_value_per_instant exclude using gist (
    tenant_id with =,
    edge_id   with =,
    value_key with =,
    tstzrange(valid_from, valid_to, '[)')       with &&,
    tstzrange(recorded_at, superseded_at, '[)') with &&
  ) where (state = 'confirmed' and valid_from_state <> 'unknown' and valid_to_state <> 'unknown')
);
-- One decision may assert a value for two separate periods, so the start of the period is part of the key.
create unique index edge_version_one_assertion_per_instant on knowledge.edge_version
  (tenant_id, edge_id, value_key, recorded_at, valid_from) nulls not distinct
  where origin_version_id is null and state = 'confirmed';
create index edge_version_origin on knowledge.edge_version (tenant_id, edge_id, origin_version_id);
create index edge_version_written on knowledge.edge_version (tenant_id, written_by_decision);
create index edge_version_closed on knowledge.edge_version (tenant_id, closed_by_decision);
create index edge_version_object on knowledge.edge_version (tenant_id, object_node_id) where object_node_id is not null;
create index edge_version_receipt on knowledge.edge_version (tenant_id, receipt_id);

create table knowledge.edge_basis (                 -- the evidence of an assertion, or of the decision that wrote it
  tenant_id       uuid not null,
  edge_basis_id   uuid not null default gen_random_uuid(),
  edge_id         uuid,
  edge_version_id uuid,
  decision_id     uuid,
  evidence_id     uuid not null,
  locator_id      uuid,
  role            text not null check (role in ('supports', 'contradicts')),
  row_xid         xid8 not null,
  primary key (tenant_id, edge_basis_id),
  unique nulls not distinct (tenant_id, edge_version_id, decision_id, evidence_id, role),
  foreign key (tenant_id, edge_id, edge_version_id) references knowledge.edge_version (tenant_id, edge_id, edge_version_id),
  foreign key (tenant_id, decision_id) references knowledge.decision,
  foreign key (tenant_id, evidence_id) references source.evidence,
  foreign key (tenant_id, locator_id) references source.locator,
  check (num_nonnulls(edge_version_id, decision_id) = 1),
  check ((edge_id is null) = (edge_version_id is null))
);
create index edge_basis_version on knowledge.edge_basis (tenant_id, edge_id, edge_version_id);
create index edge_basis_decision on knowledge.edge_basis (tenant_id, decision_id);
create index edge_basis_evidence on knowledge.edge_basis (tenant_id, evidence_id);
create index edge_basis_locator on knowledge.edge_basis (tenant_id, locator_id) where locator_id is not null;

create table knowledge.suppression (                -- what was rejected or forgotten, so that no later run brings it again
  tenant_id         uuid not null references access.tenant,
  suppression_id    uuid not null default gen_random_uuid(),
  scope             text not null check (scope ~ '^[a-z_]{1,64}$'),
  key               text not null check (char_length(key) between 1 and 500),
  reason            text not null check (reason ~ '^[a-z_]{1,64}$'),
  epoch             bigint not null,
  expires_at        timestamptz,
  created_at        timestamptz not null default ops.clock_now(),
  lifted_at         timestamptz,                    -- a person took the rejection back
  health_subject_id uuid,
  row_xid           xid8 not null,
  primary key (tenant_id, suppression_id),
  check (lifted_at is null or lifted_at >= created_at)
);
create unique index suppression_in_force on knowledge.suppression (tenant_id, scope, key) where lifted_at is null;

-- A fact carries the marker of its ends. An end that the caller may not see refuses the row.
create function knowledge.mark_edge() returns trigger
language plpgsql set search_path = pg_catalog, knowledge, pg_temp as $$
declare v_seen integer; v_markers uuid[];
begin
  select count(*), array_agg(distinct n.health_subject_id) filter (where n.health_subject_id is not null) into v_seen, v_markers
  from knowledge.node n where n.tenant_id = new.tenant_id and n.node_id in (new.from_node_id, new.to_node_id);
  if v_seen < (case when new.to_node_id is null or new.to_node_id = new.from_node_id then 1 else 2 end) then
    raise exception 'an end of the fact is not open to the caller' using errcode = '42501';
  elsif cardinality(v_markers) > 1 or new.health_subject_id <> v_markers[1] then
    raise exception 'a fact cannot join the health of two persons' using errcode = '23514';
  end if;
  new.health_subject_id := coalesce(v_markers[1], new.health_subject_id);
  return new;
end $$;
create trigger mark before insert on knowledge.typed_edge for each row execute function knowledge.mark_edge();

-- Knowledge time comes from the decision that writes or closes a row, never from the caller. A row is closed once.
create function knowledge.stamp_version() returns trigger
language plpgsql set search_path = pg_catalog, knowledge, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.written_by_decision is not null then
      select d.decided_at into strict new.recorded_at from knowledge.decision d
      where d.tenant_id = new.tenant_id and d.decision_id = new.written_by_decision;
    end if;
    new.recorded_at := coalesce(new.recorded_at, ops.clock_now());
    if new.object_node_id is not null and not exists (select 1 from knowledge.node n join knowledge.typed_edge e
        on e.tenant_id = n.tenant_id and e.edge_id = new.edge_id and e.health_subject_id is not distinct from n.health_subject_id
        where n.tenant_id = new.tenant_id and n.node_id = new.object_node_id) then
      raise exception 'the value and the fact do not carry the same health marker' using errcode = '23514';
    end if;
  elsif new.closed_by_decision is distinct from old.closed_by_decision then
    if old.closed_by_decision is not null then raise exception 'a version is closed once' using errcode = '23514'; end if;
    select d.decided_at into strict new.superseded_at from knowledge.decision d
    where d.tenant_id = new.tenant_id and d.decision_id = new.closed_by_decision;
  end if;
  return new;
end $$;
create trigger knowledge_time before insert or update on knowledge.edge_version
  for each row execute function knowledge.stamp_version();

select ops.register_table('knowledge.node', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('knowledge.node_version', 'exported');
select ops.register_table('knowledge.typed_edge', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('knowledge.decision', 'exported', p_restricting => '{health_subject_id}');
select ops.register_table('knowledge.edge_version', 'exported', p_reason => 'state is progress, not a restriction');
select ops.register_table('knowledge.edge_basis', 'exported', p_reason => 'role says what the evidence says. It grants nothing.');
select ops.register_table('knowledge.suppression', 'exported', p_journaled => true,
  p_restricting => '{scope,key,lifted_at,expires_at,health_subject_id}');
create trigger journal after insert on knowledge.suppression
  for each row execute function ops.journal_revocation('suppression', 'suppression_id', 'suppressed');

select ops.add_root_policies('knowledge.node', 'knowledge', true, false);
select ops.add_child_policies('knowledge.node_version', '{knowledge.node}', 'knowledge', true, false);
select ops.add_root_policies('knowledge.typed_edge', 'knowledge', true, true);
select ops.add_root_policies('knowledge.decision', 'knowledge', true, false);
select ops.add_child_policies('knowledge.edge_version', '{knowledge.typed_edge}', 'knowledge', true, true);
select ops.add_child_policies('knowledge.edge_basis', '{knowledge.typed_edge,knowledge.decision}', 'knowledge', true, false);
select ops.add_root_policies('knowledge.suppression', 'knowledge', true, true);
create policy own_actor on knowledge.node_version as restrictive for insert to aidar_app with check (actor = (select access.ctx_actor()));
create policy own_actor on knowledge.decision as restrictive for insert to aidar_app with check (actor = (select access.ctx_actor()));
create policy own_actor on knowledge.edge_version as restrictive for insert to aidar_app with check (actor_id = (select access.ctx_actor()));

grant select, insert (tenant_id, node_id, kind, health_subject_id) on knowledge.node to aidar_app;
grant select, insert (tenant_id, node_id, version_no, label, aliases, actor) on knowledge.node_version to aidar_app;
grant select, insert (tenant_id, edge_id, from_node_id, predicate, single_valued, to_node_id, rejection_key, health_subject_id),
  update (rejection_key) on knowledge.typed_edge to aidar_app;
grant select, insert (tenant_id, decision_id, kind, actor, expected_version_id, reason, receipt_id, health_subject_id)
  on knowledge.decision to aidar_app;
grant select, insert (tenant_id, edge_version_id, edge_id, single_valued, state, value_text, value_norm, object_node_id, polarity,
    origin_version_id, valid_from, valid_from_state, valid_to, valid_to_state, valid_precision, written_by_decision, source_observed_at,
    actor_id, rule_version, grant_epoch, receipt_id),
  update (closed_by_decision) on knowledge.edge_version to aidar_app;
grant select, insert (tenant_id, edge_basis_id, edge_id, edge_version_id, decision_id, evidence_id, locator_id, role)
  on knowledge.edge_basis to aidar_app;
grant select, insert (tenant_id, suppression_id, scope, key, reason, epoch, expires_at, health_subject_id), update (lifted_at)
  on knowledge.suppression to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- The one resolver
------------------------------------------------------------------------------------------------------------------------

-- What was asserted and still has a source: of the row itself, or of the decision that wrote it.
create view knowledge.assertion_supported with (security_invoker = true, security_barrier = true) as
select ev.* from knowledge.edge_version ev
where ev.origin_version_id is null
  and exists (select 1 from knowledge.edge_basis b
              join source.evidence e on e.tenant_id = b.tenant_id and e.evidence_id = b.evidence_id
              where b.tenant_id = ev.tenant_id and b.role = 'supports' and e.availability = 'available'
                and (b.edge_version_id = ev.edge_version_id or b.decision_id = ev.written_by_decision));

create view knowledge.assertion_usable with (security_invoker = true, security_barrier = true) as
select s.* from knowledge.assertion_supported s
where s.state = 'confirmed' and s.valid_from_state <> 'unknown' and s.valid_to_state <> 'unknown';
grant select on knowledge.assertion_supported, knowledge.assertion_usable to aidar_app;

create type knowledge.history_row as (
  origin_version_id uuid,                           -- the assertion that this row is or restates
  value_key         text,
  value_text        text,
  value_norm        jsonb,
  object_node_id    uuid,
  polarity          boolean,
  valid_from        timestamptz,
  valid_to          timestamptz,
  valid_precision   text,
  recorded_at       timestamptz,
  superseded_at     timestamptz);

-- The history that the usable assertions alone would have produced, in the order of their knowledge time. The stored
-- remainders and closing times are never read for an answer: the source behind them can be withdrawn later.
create function knowledge.history(p_edge uuid, p_known_at timestamptz) returns setof knowledge.history_row
language plpgsql stable set search_path = pg_catalog, knowledge, pg_temp as $$
declare
  a   record;
  cur knowledge.history_row[] := '{}';
  nxt knowledge.history_row[];
  r   knowledge.history_row;
  lo  timestamptz;
  hi  timestamptz;
begin
  for a in select u.* from knowledge.assertion_usable u where u.edge_id = p_edge and u.recorded_at <= p_known_at
           order by u.recorded_at, u.edge_version_id loop
    lo := coalesce(a.valid_from, '-infinity');
    hi := coalesce(a.valid_to, 'infinity');
    nxt := '{}';
    foreach r in array cur loop
      if r.superseded_at is null and r.value_key = a.value_key
         and coalesce(r.valid_from, '-infinity') < hi and lo < coalesce(r.valid_to, 'infinity') then
        if coalesce(r.valid_from, '-infinity') < lo then          -- the part before stays
          nxt := nxt || row(r.origin_version_id, r.value_key, r.value_text, r.value_norm, r.object_node_id, r.polarity,
                            r.valid_from, a.valid_from, r.valid_precision, a.recorded_at, null)::knowledge.history_row;
        end if;
        if hi < coalesce(r.valid_to, 'infinity') then             -- the part after stays
          nxt := nxt || row(r.origin_version_id, r.value_key, r.value_text, r.value_norm, r.object_node_id, r.polarity,
                            a.valid_to, r.valid_to, r.valid_precision, a.recorded_at, null)::knowledge.history_row;
        end if;
        -- Two assertions of one decision have one knowledge time. What stood only between them was never known.
        continue when r.recorded_at = a.recorded_at;
        r.superseded_at := a.recorded_at;
      end if;
      nxt := nxt || r;
    end loop;
    cur := nxt || row(a.edge_version_id, a.value_key, a.value_text, a.value_norm, a.object_node_id, a.polarity,
                      a.valid_from, a.valid_to, a.valid_precision, a.recorded_at, null)::knowledge.history_row;
  end loop;
  return query select * from unnest(cur);
end $$;

-- At most one row for a fact with a single value, and at most one for each value of any other fact.
create function knowledge.resolve(p_edge uuid, p_effective_at timestamptz, p_known_at timestamptz) returns setof knowledge.history_row
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select h.* from knowledge.history(p_edge, p_known_at) h
  where h.superseded_at is null and h.polarity
    and coalesce(h.valid_from, '-infinity') <= p_effective_at and p_effective_at < coalesce(h.valid_to, 'infinity')
$$;

-- The stored row that a row of the replay equals, or else the assertion behind it. This is what a person corrects against.
create function knowledge.version_of(p_edge uuid, r knowledge.history_row) returns uuid
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select coalesce((select v.edge_version_id from knowledge.edge_version v
    where v.edge_id = p_edge and v.state = 'confirmed' and v.recorded_at = r.recorded_at
      and coalesce(v.origin_version_id, v.edge_version_id) = r.origin_version_id
      and (v.valid_from, v.valid_to) is not distinct from (r.valid_from, r.valid_to) limit 1), r.origin_version_id)
$$;

------------------------------------------------------------------------------------------------------------------------
-- The correction transaction
------------------------------------------------------------------------------------------------------------------------

-- The controlled vocabulary of the slice. Every other predicate holds one value.
create function knowledge.single_valued(p_predicate text) returns boolean
language sql immutable set search_path = pg_catalog, knowledge, pg_temp
as $$ select p_predicate <> all ('{contact_channel}'::text[]) $$;

create function knowledge.value_json(p_text text, p_norm jsonb, p_object uuid) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select jsonb_build_object('text', coalesce(p_text, (select v.label from knowledge.node_version v where v.node_id = p_object
    order by v.version_no desc limit 1), '-'), 'normalized', p_norm)
$$;

-- p: operation, request_key, fingerprint, result (kept in the receipt), node_id, predicate, expected_version_id, change_kind,
-- reason, evidence [{evidence_id, locator_id}] and assertions [{value_text, value_norm, valid_from, valid_to, polarity,
-- evidence}]. The caller has looked for an earlier receipt. One decision writes everything here at one knowledge time.
create function knowledge.confirm_correction(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, knowledge, pg_temp as $$
declare
  v_expected uuid := (p ->> 'expected_version_id')::uuid;
  v_receipt  uuid := gen_random_uuid();
  v_decision uuid := gen_random_uuid();
  v_node     knowledge.node;
  v_edge     knowledge.typed_edge;
  v_seen     knowledge.edge_version;
  v_list     jsonb;
  v_basis    jsonb := coalesce(p -> 'evidence', '[]');
  v_closed   uuid[];
  v_at       timestamptz;
  v_stale    boolean;
  v_current  jsonb;
  v_result   jsonb;
begin
  select * into v_node from knowledge.node n where n.node_id = (p ->> 'node_id')::uuid;
  if not found or exists (
      select 1 from (select v_basis as list union all select a -> 'evidence' from jsonb_array_elements(p -> 'assertions') a) s
      cross join lateral jsonb_array_elements(coalesce(s.list, '[]')) b
      where not exists (select 1 from source.evidence e where e.evidence_id = (b ->> 'evidence_id')::uuid and e.availability = 'available'
        -- What a health source says never becomes a fact that a reader without the health right can see.
        and (e.health_subject_id is null or e.health_subject_id = v_node.health_subject_id))) then
    return '{"outcome": "not_found"}';
  end if;

  -- Every correction of one fact waits here for the one before it. The clock is read after the wait.
  select * into v_edge from knowledge.typed_edge e
  where e.from_node_id = v_node.node_id and e.predicate = p ->> 'predicate' and e.to_node_id is null for update;
  if not found then
    if v_expected is not null then return '{"outcome": "stale_version", "current_fact": null}'; end if;
    insert into knowledge.typed_edge (tenant_id, from_node_id, predicate, single_valued)
      values (access.ctx_tenant(), v_node.node_id, p ->> 'predicate', knowledge.single_valued(p ->> 'predicate')) on conflict do nothing;
    select * into strict v_edge from knowledge.typed_edge e
    where e.from_node_id = v_node.node_id and e.predicate = p ->> 'predicate' and e.to_node_id is null for update;
  end if;

  select jsonb_agg(a || jsonb_build_object('id', gen_random_uuid(), 'value_key',
      knowledge.value_key(v_edge.single_valued, null, nullif(a -> 'value_norm', 'null'), a ->> 'value_text')))
    into strict v_list from jsonb_array_elements(p -> 'assertions') a;

  -- The person decided about what was shown. Only what is still shown for the corrected days can be corrected.
  with shown as materialized (
    select h.*, knowledge.version_of(v_edge.edge_id, h) as version_id from knowledge.history(v_edge.edge_id, 'infinity') h
    where h.superseded_at is null and h.polarity
  ), touched as (
    select s.*, exists (select 1 from jsonb_to_recordset(v_list) a (value_key text) where a.value_key = s.value_key) as same_key
    from shown s where exists (select 1 from jsonb_to_recordset(v_list) a (valid_from timestamptz, valid_to timestamptz)
      where tstzrange(a.valid_from, a.valid_to) && tstzrange(s.valid_from, s.valid_to))
  )
  select case when v_expected is null then coalesce(bool_or(t.same_key), false) else coalesce(bool_and(t.version_id <> v_expected), true) end,
    (select jsonb_build_object('version_id', t.version_id, 'value', knowledge.value_json(t.value_text, t.value_norm, t.object_node_id))
     from touched t order by tstzrange(t.valid_from, t.valid_to) @> coalesce((v_list -> 0 ->> 'valid_from')::timestamptz, '-infinity') desc,
       t.valid_from nulls first, t.value_key limit 1)
  into v_stale, v_current from touched t;
  if v_stale then return jsonb_build_object('outcome', 'stale_version', 'current_fact', v_current); end if;

  -- Another value of a fact with several values says nothing about the old one, so the old one is withdrawn for the same days.
  if v_expected is not null and not v_edge.single_valued then
    select * into strict v_seen from knowledge.edge_version v where v.edge_version_id = v_expected;
    v_list := v_list || (select coalesce(jsonb_agg(a || jsonb_build_object('id', gen_random_uuid(), 'value_key', v_seen.value_key,
        'value_text', v_seen.value_text, 'value_norm', v_seen.value_norm, 'object_node_id', v_seen.object_node_id, 'polarity', false)), '[]')
      from jsonb_array_elements(v_list) a where a ->> 'value_key' <> v_seen.value_key and (a ->> 'polarity')::boolean is not false);
  end if;

  v_result := ops.keep_receipt(p ->> 'operation', p, v_receipt, 'committed',
    coalesce(p -> 'result', '{}') || jsonb_build_object('decision_id', v_decision), v_edge.health_subject_id);
  insert into knowledge.decision (tenant_id, decision_id, kind, actor, expected_version_id, reason, receipt_id, health_subject_id)
    values (access.ctx_tenant(), v_decision, p ->> 'change_kind', access.ctx_actor(), v_expected, p ->> 'reason', v_receipt, v_edge.health_subject_id)
    returning decided_at into v_at;

  -- What a person states without a source is supported by that statement. A confirmed claim keeps the source of the claim.
  if v_basis = '[]' and exists (select 1 from jsonb_array_elements(v_list) a where coalesce(a -> 'evidence', '[]') = '[]') then
    with said as (
      insert into source.evidence (tenant_id, kind, stated_by, source_at, health_subject_id)
        values (access.ctx_tenant(), 'user_statement', access.ctx_actor(), v_at, v_edge.health_subject_id) returning evidence_id)
    select jsonb_build_array(jsonb_build_object('evidence_id', s.evidence_id)) into v_basis from said s;
  end if;
  insert into knowledge.edge_basis (tenant_id, decision_id, evidence_id, locator_id, role)
    select access.ctx_tenant(), v_decision, b.evidence_id, b.locator_id, 'supports'
    from jsonb_to_recordset(v_basis) b (evidence_id uuid, locator_id uuid);

  with closed as (
    update knowledge.edge_version v set closed_by_decision = v_decision
    where v.edge_id = v_edge.edge_id and v.state = 'confirmed' and v.closed_by_decision is null
      and v.valid_from_state <> 'unknown' and v.valid_to_state <> 'unknown'
      and exists (select 1 from jsonb_to_recordset(v_list) a (value_key text, valid_from timestamptz, valid_to timestamptz)
        where a.value_key = v.value_key and tstzrange(a.valid_from, a.valid_to) && tstzrange(v.valid_from, v.valid_to))
    returning v.edge_version_id)
  select coalesce(array_agg(c.edge_version_id), '{}') into v_closed from closed c;

  insert into knowledge.edge_version (tenant_id, edge_id, single_valued, state, value_text, value_norm, object_node_id, polarity,
      origin_version_id, valid_from, valid_from_state, valid_to, valid_to_state, valid_precision, written_by_decision,
      source_observed_at, actor_id, rule_version, grant_epoch, receipt_id)
    select v.tenant_id, v.edge_id, v.single_valued, v.state, v.value_text, v.value_norm, v.object_node_id, v.polarity,
      coalesce(v.origin_version_id, v.edge_version_id), lower(kept), case when lower(kept) is null then 'unbounded' else 'known' end,
      upper(kept), case when upper(kept) is null then 'open' else 'known' end, v.valid_precision, v_decision,
      v.source_observed_at, access.ctx_actor(), 'kg-1', access.ctx_epoch(), v_receipt
    from knowledge.edge_version v
    cross join lateral unnest(tstzmultirange(tstzrange(v.valid_from, v.valid_to)) - (
      select range_agg(tstzrange(a.valid_from, a.valid_to)) from jsonb_to_recordset(v_list) a (value_key text, valid_from timestamptz, valid_to timestamptz)
      where a.value_key = v.value_key)) kept
    where v.edge_version_id = any (v_closed);

  insert into knowledge.edge_version (tenant_id, edge_version_id, edge_id, single_valued, state, value_text, value_norm, object_node_id, polarity,
      valid_from, valid_from_state, valid_to, valid_to_state, valid_precision, written_by_decision, source_observed_at, actor_id,
      rule_version, grant_epoch, receipt_id)
    select access.ctx_tenant(), a.id, v_edge.edge_id, v_edge.single_valued, 'confirmed', a.value_text, nullif(a.value_norm, 'null'), a.object_node_id,
      coalesce(a.polarity, true), a.valid_from, case when a.valid_from is null then 'unbounded' else 'known' end,
      a.valid_to, case when a.valid_to is null then 'open' else 'known' end, coalesce(a.valid_precision, 'day'), v_decision,
      (select max(coalesce(e.source_at, e.observed_at)) from jsonb_array_elements(v_basis || coalesce(a.evidence, '[]')) b
       join source.evidence e on e.evidence_id = (b ->> 'evidence_id')::uuid),
      access.ctx_actor(), 'kg-1', access.ctx_epoch(), v_receipt
    from jsonb_to_recordset(v_list) a (id uuid, value_text text, value_norm jsonb, object_node_id uuid, polarity boolean,
      valid_from timestamptz, valid_to timestamptz, valid_precision text, evidence jsonb);
  insert into knowledge.edge_basis (tenant_id, edge_id, edge_version_id, evidence_id, locator_id, role)
    select access.ctx_tenant(), v_edge.edge_id, a.id, b.evidence_id, b.locator_id, 'supports'
    from jsonb_to_recordset(v_list) a (id uuid, evidence jsonb)
    cross join lateral jsonb_to_recordset(coalesce(a.evidence, '[]')) b (evidence_id uuid, locator_id uuid);

  insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor,
      provenance, health_subject_id)
    values (access.ctx_tenant(), 'edge', v_edge.edge_id,
      (select count(*) from knowledge.edge_version v where v.edge_id = v_edge.edge_id and v.origin_version_id is null),
      case when v_expected is null then 'knowledge.recorded' when p ->> 'change_kind' = 'later_change' then 'knowledge.changed'
           else 'knowledge.corrected' end, v_at, (v_at at time zone access.ctx_zone())::date, access.ctx_zone(), access.ctx_actor(),
      case access.ctx_kind() when 'user' then 'user' else 'operator' end, v_edge.health_subject_id);
  insert into ops.outbox (tenant_id, kind, object_kind, object_id, created_by_receipt, health_subject_id)
    values (access.ctx_tenant(), 'invalidate', 'edge', v_edge.edge_id, v_receipt, v_edge.health_subject_id);
  perform ops.audit(p ->> 'operation', 'edge', v_edge.edge_id, 'committed', p ->> 'change_kind', v_edge.health_subject_id);
  return v_result;
end $$;

------------------------------------------------------------------------------------------------------------------------
-- The history of one fact
------------------------------------------------------------------------------------------------------------------------

-- What a write did, counted from the rows that carry its receipt.
alter table life.proposal add column created_by_receipt uuid,
  add constraint proposal_receipt foreign key (tenant_id, created_by_receipt) references ops.receipt;
alter table life.obligation add column created_by_receipt uuid,
  add constraint obligation_receipt foreign key (tenant_id, created_by_receipt) references ops.receipt;
create index proposal_receipt on life.proposal (tenant_id, created_by_receipt) where created_by_receipt is not null;
create index obligation_receipt on life.obligation (tenant_id, created_by_receipt) where created_by_receipt is not null;
grant insert (created_by_receipt) on life.proposal, life.obligation to aidar_app;
grant select (created_by_receipt) on life.proposal, life.obligation to aidar_export;

-- No brief is stored yet, so none can have changed. The step that stores briefs counts them here.
create function knowledge.effects_of(p_receipt uuid) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select jsonb_build_object(
    'decisions_recorded', (select count(*) from knowledge.decision d where d.receipt_id = p_receipt),
    'knowledge_versions', (select count(*) from knowledge.edge_version v where v.receipt_id = p_receipt),
    'proposals_created', (select count(*) from life.proposal r where r.created_by_receipt = p_receipt),
    'tasks_created', (select count(*) from life.obligation o where o.created_by_receipt = p_receipt),
    'calendar_occurrences_moved', (select count(*) from life.event_version n
      join life.event_version b on b.event_id = n.event_id and b.version_no = n.version_no - 1
      where n.receipt_id = p_receipt and (n.starts_at, n.ends_at) is distinct from (b.starts_at, b.ends_at)),
    'earlier_briefs_changed', 0)
$$;

-- The evidence of an assertion that can still be opened, then the decision that wrote it.
create function knowledge.support_of(p_version uuid, p_role text) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select coalesce(jsonb_agg(s.item order by s.last, s.at, s.id), '[]') from (
    select false as last, e.observed_at as at, e.evidence_id as id,
      jsonb_build_object('evidence', e.evidence_id, 'kind', e.kind, 'locator', min(b.locator_id::text)) as item
    from knowledge.edge_version v
    join knowledge.edge_basis b on b.tenant_id = v.tenant_id and (b.edge_version_id = v.edge_version_id or b.decision_id = v.written_by_decision)
    join source.evidence e on e.tenant_id = b.tenant_id and e.evidence_id = b.evidence_id
    where v.edge_version_id = p_version and b.role = p_role and e.availability = 'available'
    group by e.evidence_id, e.kind, e.observed_at
    union all
    select true, v.recorded_at, v.written_by_decision, jsonb_build_object('decision', v.written_by_decision)
    from knowledge.edge_version v where v.edge_version_id = p_version and v.written_by_decision is not null and p_role = 'supports') s
$$;

create function knowledge.interval_json(p_from timestamptz, p_to timestamptz, p_precision text, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select case when p_precision = 'instant' then jsonb_build_object('from', p_from, 'to', p_to, 'precision', p_precision)
    else jsonb_build_object('from', (p_from at time zone p_zone)::date, 'to', (p_to at time zone p_zone)::date, 'precision', p_precision) end
$$;

-- p: entity_id, predicate, effective_at, known_at, cursor. A fact that the caller may not see, one that lost its only
-- source and one that never existed give the same answer.
create function api.get_history(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page constant integer := 50;
  v_at        timestamptz := ops.clock_now();
  v_effective timestamptz := coalesce((p ->> 'effective_at')::timestamptz, v_at);
  v_known     timestamptz := least(coalesce((p ->> 'known_at')::timestamptz, v_at), v_at);
  v_zone      text;
  v_multi     boolean;
  v_edges     uuid[];
  v_from      integer := 0;
  v_digest    text;
  v_total     integer;
  v_versions  jsonb;
  v_effects   jsonb;
  v_values    jsonb;
  v_since     timestamptz;
  v_contrary  jsonb;
  v_unsure    boolean;
  v_against   boolean;
  v_one       jsonb;
begin
  perform access.require_route('rest:getHistory', 'mcp:get_history');
  v_zone := access.ctx_zone();
  select coalesce(array_agg(e.edge_id), '{}'), coalesce(bool_or(not e.single_valued), false) into v_edges, v_multi
  from knowledge.typed_edge e where e.from_node_id::text = p ->> 'entity_id' and e.predicate = p ->> 'predicate';

  with kept as materialized (                       -- everything that is known at this moment, newest first
    select x.edge_id, h.*, knowledge.version_of(x.edge_id, h) as version_id, a.written_by_decision as decision_id, a.actor_id,
      a.recorded_at < h.recorded_at as retained,
      row_number() over (order by h.recorded_at desc, h.valid_from desc nulls last, h.value_text, h.polarity desc, h.origin_version_id) as no
    from unnest(v_edges) x (edge_id) cross join lateral knowledge.history(x.edge_id, v_at) h
    join knowledge.edge_version a on a.edge_version_id = h.origin_version_id
  ), state as (
    select count(*)::integer as total, coalesce(md5(string_agg(concat_ws('|', k.version_id, k.valid_from, k.valid_to, k.recorded_at, k.superseded_at),
      ',' order by k.no)), '-') as digest from kept k
  ), page as (
    select k.*, d.kind as decided, d.actor as decided_by, d.decided_at, d.receipt_id from kept k left join knowledge.decision d on d.decision_id = k.decision_id
    where k.no > (case when p ->> 'cursor' ~ '^h1\.[0-9a-f]{32}\.\d{1,6}$' then split_part(p ->> 'cursor', '.', 3)::integer else 0 end)
    order by k.no limit c_page
  ), answer as (                                    -- what the resolver answers, with the time at which it stopped being so
    select r.*, a.recorded_at as asserted_at, k.version_id, k.superseded_at as closed_at
    from unnest(v_edges) x (edge_id) cross join lateral knowledge.resolve(x.edge_id, v_effective, v_known) r
    join knowledge.edge_version a on a.edge_version_id = r.origin_version_id
    join kept k on k.origin_version_id = r.origin_version_id and k.recorded_at = r.recorded_at
      and (k.valid_from, k.valid_to) is not distinct from (r.valid_from, r.valid_to)
  )
  select s.total, s.digest,
    (select coalesce(jsonb_agg(jsonb_build_object('version_id', g.version_id, 'value', knowledge.value_json(g.value_text, g.value_norm, g.object_node_id),
       'holds', g.polarity, 'effective', knowledge.interval_json(g.valid_from, g.valid_to, g.valid_precision, v_zone),
       'known', jsonb_build_object('recorded_at', g.recorded_at, 'superseded_at', g.superseded_at),
       'change', case when g.retained then 'retained' else coalesce(g.decided, 'recorded') end, 'actor', coalesce(g.decided_by, g.actor_id)) order by g.no), '[]') from page g),
    (select coalesce(jsonb_agg(jsonb_build_object('decision', d.decision_id, 'decided_at', d.decided_at, 'counts', knowledge.effects_of(d.receipt_id))
       order by d.decided_at desc), '[]') from (select distinct g.decision_id, g.decided_at, g.receipt_id from page g where g.receipt_id is not null) d),
    (select coalesce(jsonb_agg(knowledge.value_json(w.value_text, w.value_norm, w.object_node_id) || jsonb_build_object('version_id', w.version_id,
       'effective', knowledge.interval_json(w.valid_from, w.valid_to, w.valid_precision, v_zone),
       'known', jsonb_build_object('recorded_at', w.recorded_at, 'superseded_at', w.closed_at),
       'support', knowledge.support_of(w.origin_version_id, 'supports')) order by w.value_text, w.version_id), '[]') from answer w),
    (select max(w.asserted_at) from answer w),
    (select coalesce(jsonb_agg(c.item), '[]') from answer w cross join lateral jsonb_array_elements(knowledge.support_of(w.origin_version_id, 'contradicts')) c (item))
  into v_total, v_digest, v_versions, v_effects, v_values, v_since, v_contrary from state s;

  if p ->> 'cursor' is not null then
    if p ->> 'cursor' !~ '^h1\.[0-9a-f]{32}\.\d{1,6}$' or split_part(p ->> 'cursor', '.', 2) <> v_digest then return '{"outcome": "stale_cursor"}'; end if;
    v_from := split_part(p ->> 'cursor', '.', 3)::integer;
  end if;

  v_against := v_contrary <> '[]';
  -- What cannot be placed on the effective clock, and what is disputed, stands beside the answer when it is the newer word.
  select coalesce(bool_or(o.state = 'confirmed'), false), v_against or coalesce(bool_or(o.state = 'disputed') and v_since is not null, false),
    v_contrary || coalesce(jsonb_agg(c.item order by o.recorded_at, o.edge_version_id), '[]')
  into v_unsure, v_against, v_contrary
  from knowledge.assertion_supported o
  cross join lateral jsonb_array_elements(knowledge.support_of(o.edge_version_id, 'supports')) c (item)
  where o.edge_id = any (v_edges) and c.item ? 'evidence' and o.recorded_at <= v_known and (v_since is null or o.recorded_at > v_since)
    and (o.state = 'disputed' or o.state = 'confirmed' and 'unknown' in (o.valid_from_state, o.valid_to_state))
    and (o.valid_from is null or o.valid_from <= v_effective) and (o.valid_to is null or v_effective < o.valid_to);

  v_one := case when not v_multi then v_values -> 0 end;
  return ops.frame(v_at, jsonb_build_object(
      'answer_state', case when v_unsure then 'indeterminate' when v_against then 'conflicting' when v_values = '[]' then 'not_recorded' else 'resolved' end,
      'value', case when v_one is not null then jsonb_build_object('text', v_one -> 'text', 'normalized', v_one -> 'normalized') end,
      'version_id', v_one -> 'version_id', 'effective', v_one -> 'effective', 'known', v_one -> 'known',
      'support', coalesce(v_one -> 'support', '[]'), 'contrary', v_contrary,
      'clocks_used', jsonb_build_object('effective_at', v_effective, 'known_at', v_known), 'versions', v_versions, 'effects', v_effects)
      -- The list appears only when there is something to tell, so that its absence says nothing.
      || case when v_multi and (v_total > 0 or v_contrary <> '[]') then jsonb_build_object('values', v_values) else '{}'::jsonb end)
    || jsonb_build_object('next_cursor', case when v_total > v_from + c_page then format('h1.%s.%s', v_digest, v_from + c_page) end);
end $$;

grant execute on function
  knowledge.value_key(boolean, uuid, jsonb, text), knowledge.history(uuid, timestamptz), knowledge.resolve(uuid, timestamptz, timestamptz),
  knowledge.version_of(uuid, knowledge.history_row), knowledge.single_valued(text), knowledge.value_json(text, jsonb, uuid),
  knowledge.confirm_correction(jsonb), knowledge.effects_of(uuid), knowledge.support_of(uuid, text),
  knowledge.interval_json(timestamptz, timestamptz, text, text), api.get_history(jsonb) to aidar_app;

------------------------------------------------------------------------------------------------------------------------
-- Meeting notes and their claims (Data Design sections 08 and 09, Answers to a meeting claim)
------------------------------------------------------------------------------------------------------------------------

create table source.meeting_binding (               -- one folder or one note that may be read
  tenant_id                 uuid not null,
  meeting_binding_id        uuid not null default gen_random_uuid(),
  connection_id             uuid not null,
  workspace_ref             text not null check (char_length(workspace_ref) between 1 and 200),
  folder_ref                text check (char_length(folder_ref) between 1 and 200),
  note_ref                  text check (char_length(note_ref) between 1 and 200),
  epoch                     bigint not null default 1,
  earliest_accessible_date  date,
  last_verified_revision_at timestamptz,
  state                     text not null default 'active' check (state in ('active', 'paused', 'suspended', 'unverified', 'removed')),
  health_subject_id         uuid,
  row_xid                   xid8 not null,
  primary key (tenant_id, meeting_binding_id),
  foreign key (tenant_id, connection_id) references source.connection,
  check (num_nonnulls(folder_ref, note_ref) = 1)
);
create index meeting_binding_connection on source.meeting_binding (tenant_id, connection_id);

create table source.meeting_revision (              -- a digest and where it belongs, never the text of the note
  tenant_id             uuid not null,
  meeting_revision_id   uuid not null default gen_random_uuid(),
  meeting_binding_id    uuid not null,
  binding_epoch         bigint not null,
  note_ref              text not null check (char_length(note_ref) between 1 and 200),
  revision_no           integer not null check (revision_no >= 1),
  digest                bytea not null check (octet_length(digest) = 32),
  meeting_start         timestamptz not null,
  meeting_zone          text not null check (char_length(meeting_zone) between 1 and 64),
  occurrence_event_id   uuid,
  occurrence_link_state text not null default 'unlinked' check (occurrence_link_state in ('unlinked', 'proposed', 'confirmed')),
  evidence_id           uuid not null,
  observed_at           timestamptz not null default ops.clock_now(),
  health_subject_id     uuid,                       -- always the one of the binding
  row_xid               xid8 not null,
  primary key (tenant_id, meeting_revision_id),
  unique (tenant_id, meeting_binding_id, note_ref, revision_no),
  foreign key (tenant_id, meeting_binding_id) references source.meeting_binding,
  foreign key (tenant_id, occurrence_event_id) references life.event,
  foreign key (tenant_id, evidence_id) references source.evidence,
  check ((occurrence_link_state = 'unlinked') = (occurrence_event_id is null))
);
create index meeting_revision_event on source.meeting_revision (tenant_id, occurrence_event_id);
create index meeting_revision_evidence on source.meeting_revision (tenant_id, evidence_id);

create table life.meeting_claim (                   -- what one note revision says, and what the person made of it
  tenant_id           uuid not null,
  claim_id            uuid not null default gen_random_uuid(),
  meeting_revision_id uuid not null,
  claim_key           text not null check (char_length(claim_key) between 1 and 200), -- the same claim in every revision
  claim_no            integer not null check (claim_no >= 1),
  kind                text not null check (kind in ('decision', 'action', 'question')),
  statement           text not null check (char_length(statement) between 1 and 500),
  owner               text check (char_length(owner) between 1 and 200),
  due_on              date,
  due_precision       text not null default 'day' check (due_precision in ('day', 'month', 'year')),
  entity_node_id      uuid,                         -- a decision about a fact names the fact and its new value
  predicate           text check (predicate ~ '^[a-z_]{1,64}$'),
  value_text          text check (char_length(value_text) between 1 and 500),
  effective_on        date,
  locator_id          uuid,
  state               text not null default 'proposed' check (state in ('proposed', 'confirmed', 'disputed', 'declined', 'superseded')),
  review_on           date,                         -- deferred: on no list of Today and in no count before this day
  became_kind         text check (became_kind in ('edge', 'event', 'deadline', 'proposal')),
  became_id           uuid,
  became_version      text check (char_length(became_version) between 1 and 64),
  row_version         integer not null default 1 check (row_version >= 1),
  created_at          timestamptz not null default ops.clock_now(),
  health_subject_id   uuid,                         -- always the one of the note
  row_xid             xid8 not null,
  primary key (tenant_id, claim_id),
  unique (tenant_id, meeting_revision_id, claim_key),
  foreign key (tenant_id, meeting_revision_id) references source.meeting_revision,
  foreign key (tenant_id, entity_node_id) references knowledge.node,
  foreign key (tenant_id, locator_id) references source.locator,
  check (num_nonnulls(entity_node_id, predicate, value_text) in (0, 3)),
  check (num_nonnulls(became_kind, became_id, became_version) in (0, 3)),
  check (became_kind is null or state = 'confirmed'),
  check (review_on is null or state in ('proposed', 'superseded'))
);
create index meeting_claim_entity on life.meeting_claim (tenant_id, entity_node_id) where entity_node_id is not null;
create index meeting_claim_locator on life.meeting_claim (tenant_id, locator_id) where locator_id is not null;
create index meeting_claim_waiting on life.meeting_claim (tenant_id, review_on) where state = 'proposed';

create table life.claim_decision (                  -- every answer to a claim. No row is ever changed.
  tenant_id           uuid not null,
  claim_id            uuid not null,
  decision_no         integer not null check (decision_no >= 1),
  disposition         text not null check (disposition in ('accept', 'correct', 'defer', 'reject', 'undo')),
  expected_version    integer not null,
  corrected           jsonb check (jsonb_typeof(corrected) = 'object'), -- the words of the note stay in the claim
  change_kind         text check (change_kind in ('correction', 'later_change')),
  effective_on        date,
  review_on           date,
  reason              text check (char_length(reason) between 1 and 500),
  actor               uuid not null,
  decided_at          timestamptz not null default ops.clock_now(),
  receipt_id          uuid not null,
  row_xid             xid8 not null,
  primary key (tenant_id, claim_id, decision_no),
  foreign key (tenant_id, claim_id) references life.meeting_claim,
  foreign key (tenant_id, receipt_id) references ops.receipt,
  check ((disposition = 'correct') = (corrected is not null)),
  check ((disposition = 'defer') = (review_on is not null))
);
create index claim_decision_receipt on life.claim_decision (tenant_id, receipt_id);

select ops.register_table('source.meeting_binding', 'exported', p_restricting => '{state,epoch,health_subject_id}', p_journaled => true);
select ops.register_table('source.meeting_revision', 'exported', p_restricting => '{health_subject_id}', p_reason => 'the link state is progress, not a restriction');
select ops.register_table('life.meeting_claim', 'exported', p_restricting => '{health_subject_id}', p_reason => 'state is progress, not a restriction');
select ops.register_table('life.claim_decision', 'exported');
create trigger journal after update on source.meeting_binding
  for each row when (old.state = 'active' and new.state <> 'active')
  execute function ops.journal_revocation('meeting_binding', 'meeting_binding_id', 'withdrawn');

-- A claim is seen by whoever sees its note, so the health marker of the binding holds for the note and for its claims.
create function source.inherit_marker() returns trigger
language plpgsql set search_path = pg_catalog, source, pg_temp as $$
begin
  if tg_table_name = 'meeting_revision' then
    select b.health_subject_id into new.health_subject_id from source.meeting_binding b
    where b.tenant_id = new.tenant_id and b.meeting_binding_id = new.meeting_binding_id;
  else
    select r.health_subject_id into new.health_subject_id from source.meeting_revision r
    where r.tenant_id = new.tenant_id and r.meeting_revision_id = new.meeting_revision_id;
  end if;
  if not found then raise exception 'the note is not open to the caller' using errcode = '42501'; end if;
  return new;
end $$;
create trigger inherit_marker before insert on source.meeting_revision for each row execute function source.inherit_marker();
create trigger inherit_marker before insert on life.meeting_claim for each row execute function source.inherit_marker();

select ops.add_root_policies('source.meeting_binding', 'source', true, true);
select ops.add_root_policies('source.meeting_revision', 'source', true, true);
select ops.add_root_policies('life.meeting_claim', 'life', true, true);
select ops.add_child_policies('life.claim_decision', '{life.meeting_claim}', 'life', true, false);
create policy own_actor on life.claim_decision as restrictive for insert to aidar_app with check (actor = (select access.ctx_actor()));

grant select, insert (tenant_id, meeting_binding_id, connection_id, workspace_ref, folder_ref, note_ref, earliest_accessible_date, health_subject_id),
  update (epoch, earliest_accessible_date, last_verified_revision_at, state) on source.meeting_binding to aidar_app;
grant select, insert (tenant_id, meeting_revision_id, meeting_binding_id, binding_epoch, note_ref, revision_no, digest, meeting_start, meeting_zone,
    occurrence_event_id, occurrence_link_state, evidence_id),
  update (occurrence_event_id, occurrence_link_state) on source.meeting_revision to aidar_app;
grant select, insert (tenant_id, claim_id, meeting_revision_id, claim_key, claim_no, kind, statement, owner, due_on, due_precision, entity_node_id,
    predicate, value_text, effective_on, locator_id),
  update (state, review_on, became_kind, became_id, became_version, row_version) on life.meeting_claim to aidar_app;
grant select, insert (tenant_id, claim_id, decision_no, disposition, expected_version, corrected, change_kind, effective_on, review_on, reason, actor,
    receipt_id) on life.claim_decision to aidar_app;

-- A claim whose note can still be opened, with its latest answer. An answer is taken back while no newer revision came.
create view life.readable_claim with (security_invoker = true, security_barrier = true) as
select c.*, r.meeting_binding_id, r.note_ref, r.revision_no, r.observed_at, r.meeting_start, r.occurrence_event_id, r.evidence_id,
  d.disposition, d.decided_at, d.corrected,
  coalesce((c.state, d.disposition) in (('proposed', 'defer'), ('declined', 'reject')), false)
    and not exists (select 1 from source.meeting_revision n where n.tenant_id = r.tenant_id and n.meeting_binding_id = r.meeting_binding_id
      and n.note_ref = r.note_ref and n.revision_no > r.revision_no) as undo_available
from life.meeting_claim c
join source.meeting_revision r on r.tenant_id = c.tenant_id and r.meeting_revision_id = c.meeting_revision_id
join source.evidence e on e.tenant_id = r.tenant_id and e.evidence_id = r.evidence_id and e.availability = 'available'
left join lateral (select x.* from life.claim_decision x where x.tenant_id = c.tenant_id and x.claim_id = c.claim_id
  order by x.decision_no desc limit 1) d on true;
grant select on life.readable_claim to aidar_app;

-- What the person sees as recorded for the days that a value would hold for. A correction is made against this version.
create function knowledge.shown_from(p_node uuid, p_predicate text, p_from timestamptz, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, knowledge, pg_temp as $$
  select jsonb_build_object('version_id', knowledge.version_of(e.edge_id, h), 'value', knowledge.value_json(h.value_text, h.value_norm, h.object_node_id),
    'effective', knowledge.interval_json(h.valid_from, h.valid_to, h.valid_precision, p_zone))
  from knowledge.typed_edge e cross join lateral knowledge.history(e.edge_id, 'infinity') h
  where e.from_node_id = p_node and e.predicate = p_predicate and e.single_valued and h.superseded_at is null and h.polarity
    and tstzrange(h.valid_from, h.valid_to) && tstzrange(p_from, null)
  order by h.valid_from nulls first limit 1
$$;

-- p: event_id or note_revision_id, cursor. Without one of them the list holds only what waits for an answer today.
create function api.list_claims(p jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, api, pg_temp as $$
declare
  c_page constant integer := 50;
  v_at   timestamptz := ops.clock_now();
  v_zone text;
  v_day  date;
  v_from bigint := 0;
  v_rows jsonb;
  v_next text;
begin
  perform access.require_route('rest:listClaims');
  v_zone := access.ctx_zone();
  v_day := (v_at at time zone v_zone)::date;
  -- The cursor names the last claim, so an answer given in between moves no other claim out of the pages.
  with claim as materialized (
    select c.*, row_number() over (order by c.meeting_start desc, c.note_ref, c.revision_no desc, c.claim_no, c.claim_id) as no from life.readable_claim c
  ), last as (
    select case when p ->> 'cursor' is null then 0 else (select c.no from claim c where 'c1.' || c.claim_id = p ->> 'cursor') end as no
  ), page as (
    select c.*, count(*) over () as total from claim c, last l
    where c.no > l.no and case
      when p ->> 'note_revision_id' is not null then c.meeting_revision_id::text = p ->> 'note_revision_id'
      when p ->> 'event_id' is not null then c.occurrence_event_id::text = p ->> 'event_id'
      else c.state = 'proposed' and (c.review_on is null or c.review_on <= v_day) end
    order by c.no limit c_page
  )
  select l.no, (select coalesce(jsonb_agg(jsonb_build_object('claim_id', c.claim_id, 'kind', c.kind, 'text', c.statement, 'owner', c.owner,
        'due_on', c.due_on, 'value', c.value_text, 'effective_on', c.effective_on, 'state', c.state, 'row_version', c.row_version,
        'review_on', c.review_on, 'undo_available', c.undo_available,
        'latest', case when c.disposition is not null then
          jsonb_build_object('disposition', c.disposition, 'decided_at', c.decided_at, 'corrected', c.corrected) end,
        'became', case when c.became_id is not null then
          jsonb_build_object('kind', c.became_kind, 'id', c.became_id, 'version', life.became_version(c.became_version)) end,
        'confirmed', case when c.predicate is not null then knowledge.shown_from(c.entity_node_id, c.predicate,
          coalesce(c.effective_on, v_day)::timestamp at time zone v_zone, v_zone) end,
        'note', jsonb_build_object('revision_id', c.meeting_revision_id, 'revision_no', c.revision_no, 'observed_at', c.observed_at, 'evidence', c.evidence_id),
        'locator', (select jsonb_build_object('id', x.locator_id, 'position', coalesce(x.position, x.label)) from source.locator x where x.locator_id = c.locator_id),
        'meeting', (select jsonb_build_object('event_id', e.event_id, 'title', v.title, 'starts_at', v.starts_at) from life.event e
          join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = c.occurrence_event_id)) order by c.no), '[]') from page c),
    (select 'c1.' || (array_agg(c.claim_id order by c.no desc))[1] from page c having max(c.total) > c_page)
  into v_from, v_rows, v_next from last l;
  if v_from is null then return '{"outcome": "stale_cursor"}'; end if;
  return ops.frame(v_at, jsonb_build_object('claims', v_rows)) || jsonb_build_object('next_cursor', v_next);
end $$;

create function life.became_version(p_version text) returns jsonb
language sql immutable set search_path = pg_catalog, life, pg_temp
as $$ select case when p_version ~ '^\d+$' then to_jsonb(p_version::integer) else to_jsonb(p_version) end $$;

-- A day of the week in one of the two languages, 1 for Monday. Null when it is none.
create function knowledge.weekday(p_text text) returns integer
language sql immutable set search_path = pg_catalog, knowledge, pg_temp as $$
  select x.no::integer from unnest('{monday,tuesday,wednesday,thursday,friday,saturday,sunday}'::text[], '{一,二,三,四,五,六,日}'::text[]) with ordinality x (en, zh, no)
  where lower(btrim(p_text)) = x.en or btrim(p_text) in ('星期' || x.zh, '周' || x.zh, '礼拜' || x.zh)
$$;

-- A confirmed day of a recurring meeting changes no calendar. It proposes one move of the series, and takes back an
-- earlier proposal for this series that nobody has approved.
create function life.propose_series_move(p_event uuid, p_weekday integer, p_from date, p_evidence uuid, p_receipt uuid) returns void
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
declare
  v_zone   text := access.ctx_zone();
  v_now    timestamptz := ops.clock_now();
  v_first  date := greatest((v_now at time zone v_zone)::date + 1, p_from);
  v_id     uuid := gen_random_uuid();
  v_series text;
  v_health uuid;
  v_old    integer;
  v_new_on date;
  v_old_on date;
  v_title  text;
  v_body   jsonb;
begin
  select v.fields ->> 'series_ref', e.health_subject_id into v_series, v_health from life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version where e.event_id = p_event;
  if v_series is null then return; end if;
  with gone as (
    update life.proposal x set state = 'withdrawn', row_version = x.row_version + 1 from life.proposal_revision r
    where r.proposal_id = x.proposal_id and r.revision_no = x.current_revision_no and x.kind = 'calendar_move' and x.state = 'proposed'
      and r.content ->> 'series_ref' = v_series returning x.proposal_id, x.row_version, x.health_subject_id)
  insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance, health_subject_id)
    select access.ctx_tenant(), 'proposal', g.proposal_id, g.row_version, 'proposal.withdrawn', v_now, (v_now at time zone v_zone)::date, v_zone,
      access.ctx_actor(), 'user', g.health_subject_id from gone g;

  -- Where the calendar stands now: the next occurrence, or else the one that the note belongs to.
  select extract(isodow from v.starts_at at time zone v_zone) into v_old from life.event e
  join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
  where v.fields ->> 'series_ref' = v_series and v.starts_at is not null and e.state = 'confirmed'
  order by v.starts_at <= v_now, case when v.starts_at > v_now then v.starts_at end, v.starts_at desc limit 1;
  if v_old is not distinct from p_weekday then return; end if;

  v_new_on := v_first + (p_weekday - extract(isodow from v_first)::integer + 7) % 7;
  v_old_on := v_first + (v_old - extract(isodow from v_first)::integer + 7) % 7;
  v_title := format('Move the weekly review series to %ss from %s', to_char(v_new_on, 'FMDay'), v_new_on);
  v_body := jsonb_build_object('scope', 'series', 'series_ref', v_series, 'occurrence_id', p_event, 'zone', v_zone,
    'weekday', jsonb_build_object('before', to_char(v_old_on, 'FMDay'), 'after', to_char(v_new_on, 'FMDay')),
    'starting_on', jsonb_build_object('before', v_old_on, 'after', v_new_on));
  insert into life.proposal (tenant_id, proposal_id, kind, changes_provider, created_by_receipt, health_subject_id)
    values (access.ctx_tenant(), v_id, 'calendar_move', true, p_receipt, v_health);
  insert into life.proposal_revision (tenant_id, proposal_id, revision_no, title, content, evidence_id, digest, made_by)
    values (access.ctx_tenant(), v_id, 1, v_title, v_body, p_evidence, sha256(convert_to(jsonb_build_array(v_title, v_body)::text, 'utf8')), access.ctx_actor());
  insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance, health_subject_id)
    values (access.ctx_tenant(), 'proposal', v_id, 1, 'proposal.proposed', v_now, (v_now at time zone v_zone)::date, v_zone, access.ctx_actor(), 'user', v_health);
end $$;

-- What an answer led to, read from the rows that carry its receipt, so that a repeated answer tells the same.
create function life.review_effects(p_receipt uuid) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select jsonb_build_object('effects', knowledge.effects_of(p_receipt), 'became', (select jsonb_build_object('kind', c.became_kind, 'id', c.became_id,
      'version', life.became_version(c.became_version))
    from life.claim_decision d join life.meeting_claim c on c.tenant_id = d.tenant_id and c.claim_id = d.claim_id
    where d.receipt_id = p_receipt and d.disposition in ('accept', 'correct') and c.became_id is not null))
$$;

-- p: request_key, fingerprint, claim_id, expected_version, disposition, corrected {value, statement, owner, due_on},
-- change_kind, effective_on, expected_fact_version, review_on, reason. One answer to one claim, in one transaction.
create function api.review_claim(p jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, api, pg_temp as $$
declare
  c_operation constant text := 'review_claim';
  v_answer  text := p ->> 'disposition';
  v_fixed   jsonb := coalesce(p -> 'corrected', '{}');
  v_receipt uuid := gen_random_uuid();
  v_zone    text;
  v_day     date;
  v_review  date;
  v_from    date;
  v_state   text;
  v_value   text;
  v_weekday integer;
  v_owner   text;
  v_done    jsonb;
  v_result  jsonb;
  v_kind    text;
  v_id      uuid;
  v_version text;
  c         life.readable_claim;
begin
  perform access.require_route('rest:reviewClaim');
  v_done := ops.earlier_receipt(c_operation, p);
  if v_done ? 'conflict' then return '{"outcome": "conflict_key"}'; end if;
  if v_done is not null then
    return jsonb_set(v_done, '{data}', (v_done -> 'data') - 'decision_id' || life.review_effects((v_done -> 'data' ->> 'receipt_id')::uuid));
  end if;

  perform 1 from life.meeting_claim x where x.claim_id::text = p ->> 'claim_id' for update;
  select * into c from life.readable_claim x where x.claim_id::text = p ->> 'claim_id';
  if not found then return '{"outcome": "not_found"}'; end if;
  if c.row_version <> (p ->> 'expected_version')::integer or (case v_answer when 'undo' then not c.undo_available else c.state <> 'proposed' end) then
    return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', c.row_version, 'fields', jsonb_build_object('state', c.state)));
  end if;
  v_zone := access.ctx_zone();
  v_day := (ops.clock_now() at time zone v_zone)::date;
  v_kind := (select k from jsonb_object_keys(v_fixed) k where k <> all (case c.kind when 'decision' then '{value}' when 'action' then
    '{statement,owner,due_on}' else '{statement}' end::text[]) limit 1);
  if v_kind is not null then return ops.issue(jsonb_build_array('corrected', v_kind), 'issue.not_allowed'); end if;
  if v_answer = 'correct' and v_fixed = '{}' then return ops.issue('["corrected"]', 'issue.missing'); end if;

  if v_answer = 'defer' then
    v_review := coalesce((p ->> 'review_on')::date, v_day + 7);
    if v_review <= v_day then return ops.issue('["review_on"]', 'issue.out_of_range'); end if;
  elsif v_answer in ('accept', 'correct') and c.kind = 'decision' then
    v_value := coalesce(v_fixed ->> 'value', c.value_text);
    v_weekday := case when c.predicate = 'weekly_review_day' then knowledge.weekday(v_value) end;
    v_from := coalesce((p ->> 'effective_on')::date, c.effective_on);
    if p ->> 'change_kind' is null then return ops.issue('["change_kind"]', 'issue.missing'); end if;
    if c.predicate is null then return ops.issue('["claim_id"]', 'issue.not_allowed'); end if; -- it does not say which fact it is about
    if c.predicate = 'weekly_review_day' and v_weekday is null then return ops.issue('["corrected", "value"]', 'issue.bad_format'); end if;
    if v_from is null then return ops.issue('["effective_on"]', 'issue.missing'); end if;
  end if;
  v_state := case v_answer when 'accept' then 'confirmed' when 'correct' then 'confirmed' when 'reject' then 'declined' else 'proposed' end;
  v_result := jsonb_build_object('claim_id', c.claim_id, 'note_revision_id', c.meeting_revision_id, 'state', v_state, 'row_version', c.row_version + 1, 'review_on', v_review,
    'undo_available', v_answer in ('defer', 'reject'));

  if v_state = 'confirmed' and c.kind = 'decision' then
    v_done := knowledge.confirm_correction(p || jsonb_build_object('operation', c_operation, 'result', v_result, 'node_id', c.entity_node_id,
      'predicate', c.predicate, 'expected_version_id', p -> 'expected_fact_version',
      'evidence', jsonb_build_array(jsonb_build_object('evidence_id', c.evidence_id, 'locator_id', c.locator_id)),
      'assertions', jsonb_build_array(jsonb_build_object('value_text', v_value, 'valid_from', v_from::timestamp at time zone v_zone,
        'value_norm', case when v_weekday is not null then jsonb_build_object('weekday', v_weekday) end))));
    if v_done ->> 'outcome' = 'stale_version' then
      return jsonb_build_object('outcome', 'stale_version', 'current', jsonb_build_object('row_version', c.row_version, 'fields',
        jsonb_build_object('fact_version', v_done -> 'current_fact' -> 'version_id', 'fact_value', v_done -> 'current_fact' -> 'value' -> 'text')));
    elsif v_done ->> 'outcome' <> 'committed' then return v_done; end if;
    v_receipt := (v_done -> 'data' ->> 'receipt_id')::uuid;
    select 'edge', v.edge_id, v.edge_version_id::text into strict v_kind, v_id, v_version from knowledge.edge_version v
    where v.receipt_id = v_receipt and v.origin_version_id is null and v.polarity;
    if v_weekday is not null and c.occurrence_event_id is not null then
      perform life.propose_series_move(c.occurrence_event_id, v_weekday, v_from, c.evidence_id, v_receipt);
    end if;
  else
    v_done := ops.keep_receipt(c_operation, p, v_receipt, 'committed', v_result, c.health_subject_id);
    if v_state = 'confirmed' and c.kind = 'action' then
      -- An owner that the note or the person names is somebody else, so the item waits for them. Nobody is invented.
      v_owner := case when v_fixed ? 'owner' then v_fixed ->> 'owner' else c.owner end;
      insert into life.obligation (tenant_id, domain, kind, title, state, due_on, waiting_on, waiting_since, created_by_receipt, health_subject_id)
        values (access.ctx_tenant(), case when c.health_subject_id is null then 'work' else 'health' end, 'follow_up',
          coalesce(v_fixed ->> 'statement', c.statement), case when v_owner is null then 'open' else 'waiting' end,
          case when v_fixed ? 'due_on' then (v_fixed ->> 'due_on')::date else c.due_on end, v_owner,
          case when v_owner is not null then v_day end, v_receipt, c.health_subject_id)
        returning 'deadline', obligation_id, row_version::text into v_kind, v_id, v_version;
    elsif v_answer = 'reject' then
      insert into knowledge.suppression (tenant_id, scope, key, reason, epoch, health_subject_id)
        values (access.ctx_tenant(), 'meeting_claim', life.claim_identity(c), 'rejected', access.ctx_epoch(), c.health_subject_id);
    elsif v_answer = 'undo' then
      update knowledge.suppression x set lifted_at = ops.clock_now()
      where x.scope = 'meeting_claim' and x.key = life.claim_identity(c) and x.lifted_at is null;
    end if;
    insert into report.daily_log (tenant_id, object_kind, object_id, material_revision, change_type, occurred_at, business_date, zone, actor, provenance, health_subject_id)
      values (access.ctx_tenant(), 'claim', c.claim_id, c.row_version + 1, 'claim.' || case v_answer when 'accept' then 'accepted' when 'correct' then 'corrected'
          when 'defer' then 'deferred' when 'reject' then 'rejected' else 'reopened' end, ops.clock_now(), v_day, v_zone, access.ctx_actor(), 'user', c.health_subject_id);
    perform ops.audit(c_operation, 'claim', c.claim_id, 'committed', v_answer, c.health_subject_id);
  end if;

  update life.meeting_claim x set state = v_state, row_version = c.row_version + 1, review_on = v_review, became_kind = v_kind, became_id = v_id,
    became_version = v_version where x.claim_id = c.claim_id;
  insert into life.claim_decision (tenant_id, claim_id, decision_no, disposition, expected_version, corrected, change_kind, effective_on, review_on,
      reason, actor, receipt_id)
    values (access.ctx_tenant(), c.claim_id, (select coalesce(max(x.decision_no), 0) + 1 from life.claim_decision x where x.claim_id = c.claim_id),
      v_answer, c.row_version, case when v_answer = 'correct' then v_fixed end, case when c.kind = 'decision' and v_state = 'confirmed' then p ->> 'change_kind' end,
      v_from, v_review, p ->> 'reason', access.ctx_actor(), v_receipt);
  return jsonb_set(v_done, '{data}', (v_done -> 'data') - 'decision_id' || life.review_effects(v_receipt));
end $$;

-- The same claim of the same note revision, whoever submits it again.
create function life.claim_identity(c life.readable_claim) returns text
language sql immutable set search_path = pg_catalog, life, pg_temp
as $$ select encode(sha256(convert_to(jsonb_build_array(c.meeting_binding_id, c.note_ref, c.revision_no, c.claim_key)::text, 'utf8')), 'hex') $$;

-- A proposal that nobody has approved goes with its source, unless the decision that made it still has another one.
create function life.withdraw_unsupported() returns trigger
language plpgsql set search_path = pg_catalog, life, pg_temp as $$
begin
  update life.proposal x set state = 'withdrawn', row_version = x.row_version + 1 from life.proposal_revision r
  where r.tenant_id = new.tenant_id and r.evidence_id = new.evidence_id and x.tenant_id = r.tenant_id and x.proposal_id = r.proposal_id
    and x.current_revision_no = r.revision_no and x.state = 'proposed'
    and not exists (select 1 from knowledge.decision d
      join knowledge.edge_basis b on b.tenant_id = d.tenant_id and b.decision_id = d.decision_id and b.role = 'supports'
      join source.evidence e on e.tenant_id = b.tenant_id and e.evidence_id = b.evidence_id and e.availability = 'available'
      where d.tenant_id = x.tenant_id and d.receipt_id = x.created_by_receipt);
  return null;
end $$;
create trigger withdraw_proposals after update of availability on source.evidence for each row
  when (old.availability in ('available', 'unverified') and new.availability in ('revoked', 'suppressed'))
  execute function life.withdraw_unsupported();

------------------------------------------------------------------------------------------------------------------------
-- Claims on Today
------------------------------------------------------------------------------------------------------------------------

-- The functions of step W-02 stay as they are under another name, and a claim is added beside them.
alter function life.bucket_members(timestamptz, text) rename to record_buckets;
alter function life.describe_item(text, uuid, text[], bigint, timestamptz, text) rename to describe_record;
alter function life.item_detail(uuid, text) rename to record_detail;

-- An action that waits for an answer is one open item without a date, and it enters no count of attention.
create function life.bucket_members(p_at timestamptz, p_zone text) returns table (object_kind text, object_id uuid, bucket text)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select m.object_kind, m.object_id, m.bucket from life.record_buckets(p_at, p_zone) m
  union all
  select 'claim', c.claim_id, 'open_undated' from life.readable_claim c
  where c.kind = 'action' and c.state = 'proposed' and (c.review_on is null or c.review_on <= (p_at at time zone p_zone)::date)
$$;

create or replace function life.work_list(p_at timestamptz, p_zone text)
returns table (object_kind text, object_id uuid, buckets text[], attention boolean, place bigint)
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  with object as (
    select m.object_kind, m.object_id, array_agg(m.bucket order by array_position(array['overdue', 'due_today', 'processing_failures',
      'approval_needed', 'waiting_on_others', 'pending_writeback', 'active_reminders', 'agenda_today', 'open_undated'], m.bucket)) as buckets
    from life.bucket_members(p_at, p_zone) m group by 1, 2
  )
  select x.object_kind, x.object_id, x.buckets,
    x.buckets && '{overdue,due_today,processing_failures,approval_needed,waiting_on_others}',
    row_number() over (order by case
        when 'overdue' = any (x.buckets) then 1
        when x.buckets @> '{due_today,approval_needed}' then 2
        when 'due_today' = any (x.buckets) then 3
        when 'processing_failures' = any (x.buckets) then 4
        when 'approval_needed' = any (x.buckets) then 5
        when 'waiting_on_others' = any (x.buckets) then 6 else 7 end,
      t.deadline nulls last, t.since nulls last, x.object_kind, x.object_id)
  from object x
  cross join lateral (
    select coalesce(o.due_at, (o.due_on + 1)::timestamp at time zone p_zone) as deadline,
           coalesce(o.waiting_since::timestamp at time zone p_zone, o.created_at) as since
    from life.obligation o where x.object_kind = 'obligation' and o.obligation_id = x.object_id
    union all
    select p.expires_at, p.first_proposed_at from life.proposal p where x.object_kind = 'proposal' and p.proposal_id = x.object_id
    union all
    select v.starts_at, e.created_at from life.event e
    join life.event_version v on v.event_id = e.event_id and v.version_no = e.row_version
    where x.object_kind = 'event' and e.event_id = x.object_id
    union all
    select null, c.created_at from life.meeting_claim c where x.object_kind = 'claim' and c.claim_id = x.object_id
    union all
    select null, f.first_seen from ops.exception f
    where x.object_kind = 'exception' and f.exception_id = x.object_id and f.kind <> 'marked_urgent_unplaced') t
$$;

create function life.describe_item(p_kind text, p_id uuid, p_buckets text[], p_rank bigint, p_at timestamptz, p_zone text) returns jsonb
language plpgsql stable set search_path = pg_catalog, life, pg_temp as $$
declare c life.readable_claim;
begin
  if p_kind <> 'claim' then return life.describe_record(p_kind, p_id, p_buckets, p_rank, p_at, p_zone); end if;
  select * into strict c from life.readable_claim x where x.claim_id = p_id;
  return jsonb_build_object('record_id', p_id, 'rank', p_rank,
    'title', case when c.health_subject_id is null then jsonb_build_object('text', c.statement) else '{"neutral_key": "title.health_follow_up"}'::jsonb end,
    'service', null, 'buckets', '[]'::jsonb, 'status', 'open', 'deadline', null, 'starts_at', null, 'ends_at', null, 'remind_on', null,
    'reason', '{"key": "why.claim"}'::jsonb, 'next_action', '{"label_key": "action.review_claim", "kind": "review_claim"}'::jsonb,
    'secondary_action', null, 'evidence_count', 1, 'waiting_party', null);
end $$;

-- A proposal that went with its source tells nothing any more.
create function life.item_detail(p_id uuid, p_zone text) returns jsonb
language sql stable set search_path = pg_catalog, life, pg_temp as $$
  select case when not exists (select 1 from life.proposal x
      join life.proposal_revision r on r.proposal_id = x.proposal_id and r.revision_no = x.current_revision_no
      join source.evidence e on e.evidence_id = r.evidence_id and e.availability not in ('available', 'unverified')
      where x.proposal_id = p_id and x.state = 'withdrawn') then life.record_detail(p_id, p_zone) end
$$;

-- The history of a fact is ready for the operators.
create or replace function access.tools() returns table (tool text, scope text, writes boolean, ready boolean)
language sql immutable set search_path = pg_catalog, access, pg_temp as $$
  values
    ('get_context', 'aidar.context', false, true), ('get_receipt', 'aidar.context', false, true),
    ('get_event', 'aidar.context', false, true), ('search_records', 'aidar.search', false, false),
    ('knowledge_search', 'aidar.search', false, false), ('knowledge_expand', 'aidar.search', false, false),
    ('get_evidence_bundle', 'aidar.search', false, false), ('get_history', 'aidar.search', false, true),
    ('memory_recall', 'aidar.search', false, false), ('report_coverage', 'aidar.events.write', true, true),
    ('submit_event', 'aidar.events.write', true, true), ('memory_propose', 'aidar.events.write', true, false),
    ('claim_intake', 'aidar.intake', true, false), ('submit_findings', 'aidar.intake', true, false),
    ('submit_health_revision', 'aidar.health.write', true, false), ('list_pending_actions', 'aidar.effects', false, false),
    ('report_effect', 'aidar.effects', true, false), ('publish_brief', 'aidar.brief.write', true, false),
    ('close_run', 'aidar.brief.write', true, true), ('submit_meeting_claims', 'aidar.meetings.write', true, false),
    ('claim_review', 'aidar.review', true, false), ('get_review_evidence', 'aidar.review', false, false),
    ('submit_review_sections', 'aidar.review', true, false)
$$;

grant execute on function
  knowledge.shown_from(uuid, text, timestamptz, text), knowledge.weekday(text), life.became_version(text), life.review_effects(uuid),
  life.claim_identity(life.readable_claim), life.propose_series_move(uuid, integer, date, uuid, uuid), life.bucket_members(timestamptz, text),
  life.describe_item(text, uuid, text[], bigint, timestamptz, text), life.item_detail(uuid, text), api.list_claims(jsonb), api.review_claim(jsonb) to aidar_app;
