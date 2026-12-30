// FX-NORTHWIND and FX-MEETING as rows: the project with its aliases, the first record of its review day, two meetings
// with their note revisions, and the claims of each revision. Written by the container superuser. Test support only.
import { createHash } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";
import { idOf, put } from "./seed.ts";
import type { Place } from "./slice-seed.ts";

type Source = { id: string; kind: string; source?: string; observed_at: string };
type FactKey = { entity: string; entity_kind?: string; entity_aliases?: string[]; predicate: string };
export type Version = {
  id: string;
  value: string;
  polarity?: boolean;
  valid_from: string;
  valid_to: string | null;
  recorded_at: string;
  superseded_at: string | null;
  support?: string[];
};
export type Query = {
  label: string;
  effective_at: string;
  known_at: string;
  expected_answer: string;
  expected_version: string | null;
  expected_support: string[];
};
type Revoked = { revoked_source: string; visible_versions_after_rebuild: Version[]; queries: Query[] };
type ValuesQuery = {
  effective_at: string;
  known_at: string;
  expected_values: string[];
  expected_values_after_revocation?: string[];
};
export type Northwind = {
  decisions: { id: string; at: string }[];
  side_effects_expected: {
    calendar_occurrences_moved: number;
    calendar_proposals_created: number;
    calendar_proposal: { state: string; text: string };
    tasks_created_by_the_confirmation: number;
    decisions_recorded: number;
  };
  fact_key: FactKey;
  sources: Source[];
  versions: Version[];
  queries_brd: Query[];
  queries_boundary: Query[];
  variants: {
    note_revoked_no_independent_support: { visible_versions_after_rebuild: Version[]; queries: Query[] };
    independent_evidence: { queries: Query[] };
    chained_correction_first_source_revoked: Revoked & {
      sources_added: Source[];
      versions_before_revocation: Version[];
      queries_before_revocation: Query[];
      other_revocations: Revoked[];
    };
    multi_valued_value_replaced: {
      fact_key: FactKey;
      sources_added: Source[];
      versions_before_revocation: Version[];
      queries: ValuesQuery[];
      second_correction: { queries: ValuesQuery[] };
    };
  };
};
type Claim = { id: string; kind: string; text: string };
type Note = {
  id: string;
  occurrence?: string;
  eligible: boolean;
  revisions?: (number | { rev: number; observed: string; claims: string[] })[];
  claims?: Claim[];
};
export type Meeting = {
  binding: { id: string; source: string; authorized_folder: string; window: { from: string } };
  occurrences: { id: string; date: string }[];
  notes: Note[];
};
export const northwind = () => loadFixtures().get("FX-NORTHWIND") as unknown as Northwind;
export const meeting = () => loadFixtures().get("FX-MEETING") as unknown as Meeting;

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const normalized = (value: string) => {
  const day = WEEKDAYS.indexOf(value) + 1;
  return day > 0 ? { weekday: day } : null;
};

/** One reference that supports a fact. No word of the source is stored. */
export async function seedEvidence(admin: pg.ClientBase, place: Place, source: Source): Promise<string> {
  const id = idOf(place.tenant, `evidence/${source.id}`);
  await put(admin, "source.evidence", {
    tenant_id: place.tenant,
    evidence_id: id,
    kind: source.kind,
    connection_id: source.source === undefined ? null : idOf(place.tenant, source.source),
    message_ref: source.kind === "mail_reference" ? source.id : null,
    message_revision: source.kind === "mail_reference" ? "1" : null,
    stated_by: source.kind === "user_statement" ? place.account : null,
    source_at: source.observed_at,
    observed_at: source.observed_at,
  });
  return id;
}

/** The project ENT-NORTHWIND with its reviewed names. */
export async function seedProject(admin: pg.ClientBase, place: Place): Promise<string> {
  const { entity, entity_kind, entity_aliases } = northwind().fact_key;
  const node = idOf(place.tenant, entity);
  await put(admin, "knowledge.node", {
    tenant_id: place.tenant,
    node_id: node,
    kind: entity_kind,
    created_at: "2027-01-04T09:00:00-05:00",
  });
  await put(admin, "knowledge.node_version", {
    tenant_id: place.tenant,
    node_id: node,
    version_no: 1,
    label: entity_aliases?.[0],
    aliases: entity_aliases,
    actor: place.account,
    recorded_at: "2027-01-04T09:00:00-05:00",
  });
  return node;
}

export type Recorded = { id: string; value: string; from: string | null; to?: string | null; at: string };
/** Without a node, the fact is one of the project. */
export type Edge = { predicate: string; single: boolean; node?: string };
/** An original recording: a person stated the fact, and no decision wrote it. */
export async function seedRecording(
  admin: pg.ClientBase,
  place: Place,
  edge: Edge,
  { id, value, from, to = null, at }: Recorded,
  evidence: string[],
  more: object = {},
): Promise<string> {
  const edgeId = idOf(place.tenant, `edge/${edge.node === undefined ? "" : `${edge.node}/`}${edge.predicate}`);
  await put(admin, "knowledge.typed_edge", {
    tenant_id: place.tenant,
    edge_id: edgeId,
    from_node_id: idOf(place.tenant, edge.node ?? northwind().fact_key.entity),
    predicate: edge.predicate,
    single_valued: edge.single,
  });
  await put(admin, "knowledge.edge_version", {
    tenant_id: place.tenant,
    edge_version_id: idOf(place.tenant, id),
    edge_id: edgeId,
    single_valued: edge.single,
    state: "confirmed",
    value_text: value,
    value_norm: normalized(value),
    valid_from: from,
    valid_to: to,
    valid_to_state: to === null ? "open" : "known",
    recorded_at: at,
    source_observed_at: at,
    actor_id: place.account,
    rule_version: "kg-1",
    grant_epoch: 1,
    receipt_id: idOf(place.tenant, `receipt/${id}`),
    ...more,
  });
  for (const item of evidence) {
    await put(admin, "knowledge.edge_basis", {
      tenant_id: place.tenant,
      edge_basis_id: idOf(place.tenant, `basis/${id}/${item}`),
      edge_id: edgeId,
      edge_version_id: idOf(place.tenant, id),
      evidence_id: item,
      role: "supports",
    });
  }
  return edgeId;
}

/** NW-V1: Friday, known since 1 February on the word of the person. */
export async function seedReviewDay(admin: pg.ClientBase, place: Place): Promise<string> {
  const source = northwind();
  const first = source.versions[0] as Version;
  await seedProject(admin, place);
  const evidence = await seedEvidence(admin, place, source.sources[0] as Source);
  return seedRecording(
    admin,
    place,
    { predicate: source.fact_key.predicate, single: true },
    { id: first.id, value: first.value, from: first.valid_from, at: first.recorded_at },
    [evidence],
  );
}

type Contact = { id: string; workspace: string; display_name: string; relation: string; aliases: string[] };
export const contacts = () =>
  (loadFixtures().get("FX-TENANTS") as unknown as { contacts: Contact[] }).contacts.filter(
    (c) => c.workspace === "WS-A",
  );
/** The contacts of household A: two of them have one name, and what the person said of each tells them apart. */
export async function seedContacts(admin: pg.ClientBase, place: Place): Promise<void> {
  const at = "2027-02-01T09:00:00-05:00";
  for (const { id, display_name, relation, aliases } of contacts()) {
    const node_id = idOf(place.tenant, id);
    await put(admin, "knowledge.node", { tenant_id: place.tenant, node_id, kind: "person", created_at: at });
    await put(admin, "knowledge.node_version", {
      ...{ tenant_id: place.tenant, node_id, version_no: 1, label: display_name },
      ...{ aliases: [display_name, ...aliases], actor: place.account, recorded_at: at },
    });
    const evidence = await seedEvidence(admin, place, {
      id: `relation/${id}`,
      kind: "user_statement",
      observed_at: at,
    });
    const edge = { predicate: "relation", single: true, node: id };
    await seedRecording(admin, place, edge, { id: `relation/${id}`, value: relation, from: null, at }, [evidence], {
      valid_from_state: "unbounded",
    });
  }
}

const KINDS: Record<string, string> = { "unresolved question": "question" };
const FACTS: Record<string, { value: string; effective: string | null }> = {
  "CLAIM-DAY": { value: "Monday", effective: "2027-02-08" },
  "CLAIM-DAY-R3": { value: "Tuesday", effective: null },
};
export const claimId = (place: Place, claim: string, revision: number) =>
  idOf(place.tenant, `claim/${claim}/${revision}`);
export const noteId = (place: Place, note: string, revision: number) => idOf(place.tenant, `note/${note}/${revision}`);

/** Both meetings and the claims of their notes, up to the given revision of NOTE-NW-0212 (0: not read yet). Revision 2 is source NW-S2.
 *  The claims of an earlier revision are superseded by those of the later one. */
const PEOPLE = { "C-A-DL": "organizer", "C-A-JP1": "attendee" };
export async function seedMeetings(admin: pg.ClientBase, place: Place, last = 2): Promise<void> {
  const { binding, occurrences } = meeting();
  await put(admin, "source.meeting_binding", {
    tenant_id: place.tenant,
    meeting_binding_id: idOf(place.tenant, binding.id),
    connection_id: idOf(place.tenant, binding.source),
    workspace_ref: "workspace-1",
    folder_ref: binding.authorized_folder,
    earliest_accessible_date: binding.window.from,
    last_verified_revision_at: "2027-02-12T07:00:00-05:00",
  });
  for (const { id, date } of occurrences) {
    const event = idOf(place.tenant, id);
    await put(admin, "life.event", {
      tenant_id: place.tenant,
      event_id: event,
      domain: "work",
      kind: "calendar_entry",
      state: "confirmed",
      created_at: "2027-01-04T09:00:00-05:00",
    });
    await put(admin, "life.event_version", {
      tenant_id: place.tenant,
      event_id: event,
      version_no: 1,
      title: "Northwind weekly review",
      state: "confirmed",
      starts_at: `${date}T10:00:00-05:00`,
      ends_at: `${date}T10:45:00-05:00`,
      source_zone: "America/Toronto",
      fields: {
        series_ref: "SER-NW",
        project_id: idOf(place.tenant, northwind().fact_key.entity),
        people: Object.entries(PEOPLE).map(([name, role]) => ({ entity_id: idOf(place.tenant, name), role })),
      },
      change_key: "event.created",
      actor: place.account,
      actor_kind: "client",
      recorded_at: "2027-01-04T09:00:00-05:00",
    });
  }
  await seedNotes(admin, place, 0, last, true);
}

/** The revisions of NOTE-NW-0212 after `read` up to `last`, and the notes of the earlier meetings where asked. */
export async function seedNotes(
  admin: pg.ClientBase,
  place: Place,
  read: number,
  last: number,
  earlier = false,
): Promise<void> {
  const { binding, occurrences, notes } = meeting();
  for (const note of notes.filter((n) => n.eligible && (earlier || n.id === "NOTE-NW-0212"))) {
    const day = occurrences.find((o) => o.id === note.occurrence)?.date as string;
    const revisions = (note.revisions ?? [])
      .map((r) =>
        typeof r === "number"
          ? { rev: r, observed: `${day}T15:00:00-05:00`, claims: (note.claims ?? []).map((c) => c.id) }
          : r,
      )
      .filter((r) => note.id !== "NOTE-NW-0212" || (r.rev > read && r.rev <= last));
    for (const { rev, observed, claims } of revisions) {
      const isSource = note.id === "NOTE-NW-0212" && rev === 2;
      const evidence = await seedEvidence(admin, place, {
        id: isSource ? "NW-S2" : `${note.id}/${rev}`,
        kind: "meeting_note_revision",
        source: binding.source,
        observed_at: observed,
      });
      await put(admin, "source.meeting_revision", {
        tenant_id: place.tenant,
        meeting_revision_id: noteId(place, note.id, rev),
        meeting_binding_id: idOf(place.tenant, binding.id),
        binding_epoch: 1,
        note_ref: note.id,
        revision_no: rev,
        digest: createHash("sha256").update(`${note.id}/${rev}`).digest(),
        meeting_start: `${day}T10:00:00-05:00`,
        meeting_zone: "America/Toronto",
        occurrence_event_id: idOf(place.tenant, note.occurrence as string),
        occurrence_link_state: "confirmed",
        evidence_id: evidence,
        observed_at: observed,
      });
      for (const [index, name] of claims.entries()) {
        const claim = note.claims?.find((c) => c.id === name) as Claim;
        const fact = FACTS[name];
        const locator = idOf(place.tenant, `locator/${name}/${rev}`);
        await put(admin, "source.locator", {
          tenant_id: place.tenant,
          locator_id: locator,
          evidence_id: evidence,
          position: `item ${index + 1}`,
        });
        await put(admin, "life.meeting_claim", {
          tenant_id: place.tenant,
          claim_id: claimId(place, name, rev),
          claim_key: name,
          claim_no: index + 1,
          meeting_revision_id: noteId(place, note.id, rev),
          kind: KINDS[claim.kind] ?? claim.kind,
          statement: claim.text,
          entity_node_id: fact ? idOf(place.tenant, northwind().fact_key.entity) : null,
          predicate: fact ? northwind().fact_key.predicate : null,
          value_text: fact?.value ?? null,
          effective_on: fact?.effective ?? null,
          locator_id: locator,
          state: "proposed",
          created_at: observed,
        });
      }
    }
    const newest = revisions.at(-1)?.rev ?? 0;
    await admin.query(
      `update life.meeting_claim c set state = 'superseded'
       from source.meeting_revision r where r.tenant_id = c.tenant_id and r.meeting_revision_id = c.meeting_revision_id
         and c.tenant_id = $1 and r.note_ref = $2 and r.revision_no < $3 and c.state = 'proposed'`,
      [place.tenant, note.id, newest],
    );
    if (note.id === "NOTE-NW-0212" && revisions.length)
      await admin.query("update source.meeting_binding set last_verified_revision_at = $2 where tenant_id = $1", [
        ...[place.tenant, revisions.at(-1)?.observed],
      ]);
  }
}

/** One answer to each of two claims, as rows: a correction with its decision, and a rejection. For tests of the tables. */
export async function seedAnswers(admin: pg.ClientBase, place: Place): Promise<void> {
  const tenant_id = place.tenant;
  const decision_id = idOf(tenant_id, "NW-D1");
  const receipt_id = idOf(tenant_id, "receipt/NW-D1");
  await put(admin, "ops.receipt", {
    ...{ tenant_id, receipt_id, principal_kind: "user", principal_id: place.account, operation: "review_claim" },
    ...{
      request_key: "NW-D1",
      fingerprint: createHash("sha256").update("NW-D1").digest(),
      outcome: "committed",
      result: {},
    },
  });
  await put(admin, "knowledge.decision", {
    ...{ tenant_id, decision_id, receipt_id, kind: "correction", actor: place.account },
    ...{ decided_at: "2027-02-12T16:20:00-05:00", expected_version_id: idOf(tenant_id, "NW-V1") },
  });
  await put(admin, "knowledge.edge_basis", {
    ...{ tenant_id, edge_basis_id: idOf(tenant_id, "basis/NW-D1"), decision_id, role: "supports" },
    evidence_id: idOf(tenant_id, "evidence/NW-S2"),
  });
  await put(admin, "knowledge.suppression", {
    ...{
      tenant_id,
      suppression_id: idOf(tenant_id, "suppression/CLAIM-ACT-2"),
      scope: "meeting_claim",
      key: "CLAIM-ACT-2",
    },
    ...{ reason: "rejected", epoch: 1, created_at: "2027-02-12T16:20:00-05:00" },
  });
  for (const [name, disposition] of [
    ["CLAIM-DAY", "accept"],
    ["CLAIM-ACT-2", "reject"],
  ] as const) {
    await put(admin, "life.claim_decision", {
      ...{ tenant_id, receipt_id, claim_id: claimId(place, name, 2), decision_no: 1, disposition, expected_version: 1 },
      ...{ actor: place.account, decided_at: "2027-02-12T16:20:00-05:00" },
    });
  }
}
