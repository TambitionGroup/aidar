// The records of the first working slice, taken from the published fixtures: FX-TENANTS sources, item M1 of
// FX-MORNING-SEED, FX-RENEWAL, DOC-QUOTE revisions 1 and 2 and examination EX-A1. Written by the container superuser.
// Every key is derived from the workspace and the fixture ID, so a second run writes nothing. Test support only.
import { createHash } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";
import { idOf, put } from "./seed.ts";

/** The tables that the slice fills and tests. */
export const SLICE_TABLES = [
  "health.diagnostic_reports",
  "health.examination",
  "health.lab_results",
  "health.panel",
  "health.report_revision",
  "knowledge.decision",
  "knowledge.edge_basis",
  "knowledge.edge_version",
  "knowledge.node",
  "knowledge.node_version",
  "knowledge.suppression",
  "knowledge.typed_edge",
  "life.claim_decision",
  "life.event",
  "life.event_evidence",
  "life.event_version",
  "life.meeting_claim",
  "life.obligation",
  "life.proposal",
  "life.proposal_revision",
  "life.reminder",
  "report.daily_log",
  "source.connection",
  "source.coverage",
  "source.drive_binding",
  "source.drive_item",
  "source.evidence",
  "source.folder_binding",
  "source.item_revision",
  "source.locator",
  "source.meeting_binding",
  "source.meeting_revision",
  "source.scan_checkpoint",
  "source.scope_rule",
  "source.source_event",
];

/** The workspace that receives the records of a fixture workspace. */
export type Place = { tenant: string; account: string; self: string };
export type Places = Record<"WS-A" | "WS-B", Place>;

const fixture = <T>(id: string) => loadFixtures().get(id) as unknown as T;
const HOURS = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `${String(from + i).padStart(2, "0")}:00`);

// ---------------------------------------------------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------------------------------------------------

type Source = {
  id: string;
  workspace: "WS-A" | "WS-B";
  alias: string;
  kind: string;
  provider?: string;
  subject?: string;
};

const PROVIDERS: Record<string, string> = {
  "SRC-A-GMAIL": "gmail",
  "SRC-A-OUTLOOK": "outlook",
  "SRC-A-CAL": "outlook",
  "SRC-A-TASKS": "todoist",
  "SRC-A-NOTES": "granola",
  "SRC-A-AHL": "apple_health",
};
// The folder classes that each source of FX-TENANTS covers (Data Design 08, Who writes a coverage row).
const SWEEP = HOURS(8, 22);
const COVERAGE: Record<string, [folderClass: string, mode: string, slots: string[]][]> = {
  "SRC-A-GMAIL": [
    ["inbox", "event", []],
    ["sent", "on_request", []],
    ["junk", "on_request", []],
  ],
  "SRC-A-OUTLOOK": [
    ["inbox", "slot", SWEEP],
    ["sent", "slot", SWEEP],
    ["junk", "slot", SWEEP],
  ],
  "SRC-A-CAL": [["calendar", "slot", SWEEP]],
  "SRC-A-GD1": [
    ["drive_inbox", "slot", SWEEP],
    ["drive_knowledge", "slot", ["08:00"]],
  ],
  "SRC-A-GD2": [["drive_inbox", "slot", SWEEP]],
  "SRC-A-OD1": [["drive_knowledge", "slot", ["08:00"]]],
  "SRC-B-OD1": [["drive_knowledge", "slot", ["08:00"]]],
};
const ROOTS: Record<string, [label: string, knowledge: boolean][]> = {
  "SRC-A-GD1": [
    ["Receipts", true],
    ["Insurance", true],
    ["Inbox", false],
  ],
  "SRC-A-GD2": [["Inbox", false]],
  "SRC-A-OD1": [
    ["Policies", true],
    ["Travel", true],
  ],
  "SRC-B-OD1": [["Insurance", true]],
};

/** A calendar whose next 30 days were read in full at this instant. */
const verifiedDays = (through: string) => {
  const until = new Date(Date.parse(`${through.slice(0, 10)}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
  return { near_until: until, full_until: until, full_verified_through: through };
};

/** Every source of FX-TENANTS. All of them are verified through the given instant. */
export async function seedSources(admin: pg.ClientBase, places: Places, through: string): Promise<void> {
  for (const source of fixture<{ sources: Source[] }>("FX-TENANTS").sources) {
    const place = places[source.workspace];
    const connection = idOf(place.tenant, source.id);
    const marker = source.subject === undefined ? null : place.self;
    await put(admin, "source.connection", {
      tenant_id: place.tenant,
      connection_id: connection,
      kind: source.kind,
      provider: source.provider ?? PROVIDERS[source.id],
      account_alias: source.alias,
      owner_account_id: place.account,
      // Nothing of this drive is ever read (BRD SCOPE-04), so it is not one of the sources that a count waits for.
      state: source.id === "SRC-A-OD2" ? "removed" : "active",
      state_since: "2027-01-04T09:00:00-05:00",
      health_subject_id: marker,
    });
    for (const [label, knowledge] of ROOTS[source.id] ?? []) {
      await put(admin, "source.drive_binding", {
        tenant_id: place.tenant,
        drive_binding_id: idOf(place.tenant, `${source.id}/${label}`),
        connection_id: connection,
        drive_ref: "main",
        root_item_ref: `${source.id}.${label}`,
        label,
        knowledge_enabled: knowledge,
      });
      if (!knowledge) {
        await put(admin, "source.folder_binding", {
          tenant_id: place.tenant,
          folder_binding_id: idOf(place.tenant, `${source.id}/${label}/personal`),
          connection_id: connection,
          drive_binding_id: idOf(place.tenant, `${source.id}/${label}`),
          logical_destination: "personal",
        });
      }
    }
    for (const [folderClass, mode, slots] of COVERAGE[source.id] ?? []) {
      const read = mode === "slot" || mode === "event";
      const key = { tenant_id: place.tenant, connection_id: connection, folder_class: folderClass };
      // The selection of a folder made the row of its class. The fixture has other slots and a verified past.
      await admin.query(
        `delete from source.coverage where tenant_id = $1 and connection_id = $2 and folder_class = $3
           and last_outcome is null`,
        Object.values(key),
      );
      await put(admin, "source.coverage", {
        ...key,
        mode,
        slot_times: slots,
        slots_from: "2027-01-04T09:00:00-05:00",
        verified_through: mode === "slot" ? through : null,
        last_outcome: read ? "completed" : null,
        last_outcome_at: read ? through : null,
        last_event_at: mode === "event" ? through : null,
        ...(folderClass === "calendar" ? verifiedDays(through) : {}),
      });
    }
  }
}

/** Puts a source of the seed back as it was, after a test disconnected it. */
export async function reconnect(admin: pg.Client, connection: string) {
  for (const change of [
    "source.connection set state = 'active'",
    "source.folder_binding set state = 'active'",
    `source.drive_binding b set state = 'active', knowledge_enabled = not exists (
       select 1 from source.folder_binding f where f.drive_binding_id = b.drive_binding_id)`,
    "source.evidence set availability = 'available'",
  ])
    await admin.query(`update ${change} where connection_id = $1`, [connection]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Documents and the renewal
// ---------------------------------------------------------------------------------------------------------------------

export type Revision = { rev: number; modified?: string; premium?: { amount: string; currency: string } };
export type Document = {
  id: string;
  kind: "mail" | "drive_file";
  source: string;
  folder?: string;
  name?: string;
  received?: string;
  revisions?: Revision[];
  linked_at?: string;
};
export type Renewal = {
  event: { id: string; service: string; issuer: string; policy_ref_masked: string; term_end: string };
  sources: Document[];
};

/** One file with its revisions and one evidence row for each revision. */
export async function seedDocument(
  admin: pg.ClientBase,
  place: Place,
  doc: Document,
  marker: string | null,
  seen: string,
) {
  const item = idOf(place.tenant, doc.id);
  const connection = idOf(place.tenant, doc.source);
  await put(admin, "source.drive_item", {
    tenant_id: place.tenant,
    drive_item_id: item,
    connection_id: connection,
    drive_binding_id: doc.folder === undefined ? null : idOf(place.tenant, `${doc.source}/${doc.folder}`),
    drive_ref: "main",
    native_item_ref: doc.id,
    kind: "file",
    first_seen_at: doc.revisions?.[0]?.modified ?? seen,
    health_subject_id: marker,
  });
  for (const revision of doc.revisions ?? [{ rev: 1 }]) {
    const id = idOf(place.tenant, `${doc.id}/${revision.rev}`);
    const at = revision.modified ?? seen;
    await put(admin, "source.item_revision", {
      tenant_id: place.tenant,
      item_revision_id: id,
      drive_item_id: item,
      revision_no: revision.rev,
      revision_ref: String(revision.rev),
      modified_at: revision.modified ?? null,
      name_label: doc.name ?? doc.id,
      observed_at: at,
    });
    await put(admin, "source.evidence", {
      tenant_id: place.tenant,
      evidence_id: idOf(place.tenant, `evidence/${doc.id}/${revision.rev}`),
      kind: "item_revision",
      connection_id: connection,
      item_revision_id: id,
      source_at: revision.modified ?? null,
      observed_at: at,
      health_subject_id: marker,
    });
  }
  const last = (doc.revisions ?? [{ rev: 1 }]).at(-1) as Revision;
  await admin.query(
    `update source.drive_item set current_revision_id = $3
     where tenant_id = $1 and drive_item_id = $2 and current_revision_id is distinct from $3`,
    [place.tenant, item, idOf(place.tenant, `${doc.id}/${last.rev}`)],
  );
}

type Version = { at: string; state: string; change: string };
async function eventVersion(admin: pg.ClientBase, place: Place, renewal: Renewal, no: number, version: Version) {
  const event = idOf(place.tenant, renewal.event.id);
  await put(admin, "life.event_version", {
    tenant_id: place.tenant,
    event_id: event,
    version_no: no,
    title: "Home insurance renewal",
    state: version.state,
    due_on: renewal.event.term_end,
    change_key: version.change,
    actor: place.account,
    actor_kind: "client",
    recorded_at: version.at,
  });
  await admin.query(
    `update life.event set row_version = $3, state = $4 where tenant_id = $1 and event_id = $2 and row_version < $3`,
    [place.tenant, event, no, version.state],
  );
}

export async function linkEvidence(
  admin: pg.ClientBase,
  place: Place,
  event: string,
  document: string,
  role: string,
  revision: Revision | null,
  at: string,
) {
  await put(admin, "life.event_evidence", {
    tenant_id: place.tenant,
    event_evidence_id: idOf(place.tenant, `${event}/${document}/${revision?.rev ?? 0}`),
    event_id: idOf(place.tenant, event),
    evidence_id: idOf(place.tenant, `evidence/${document}/${revision?.rev ?? 1}`),
    role,
    amount: revision?.premium?.amount ?? null,
    currency: revision?.premium?.currency ?? null,
    revision_no: revision?.rev ?? null,
    linked_at: at,
  });
}

/** FX-RENEWAL as it stood on 12 February 2027: the notice and both revisions of the quote. The file of household B too. */
export async function seedRenewal(admin: pg.ClientBase, places: Places): Promise<void> {
  const renewal = fixture<Renewal>("FX-RENEWAL");
  const place = places["WS-A"];
  const quote = renewal.sources.find((s) => s.id === "DOC-QUOTE") as Document;
  const notice = renewal.sources.find((s) => s.id === "DOC-NOTICE") as Document;
  const [first, second] = quote.revisions as [Revision, Revision];
  const noticed = notice.received as string;

  for (const doc of renewal.sources.filter((s) => s.kind === "drive_file")) {
    const at = doc.source === "SRC-B-OD1" ? places["WS-B"] : place;
    const folder = doc.folder ?? "Insurance"; // the only selected folder of household B
    await seedDocument(admin, at, { ...doc, folder }, null, "2027-01-04T09:00:00-05:00");
  }
  await put(admin, "source.evidence", {
    tenant_id: place.tenant,
    evidence_id: idOf(place.tenant, `evidence/${notice.id}/1`),
    kind: "mail_reference",
    connection_id: idOf(place.tenant, notice.source),
    message_ref: notice.id,
    message_revision: "1",
    source_at: noticed,
    observed_at: noticed,
  });
  await put(admin, "life.event", {
    tenant_id: place.tenant,
    event_id: idOf(place.tenant, renewal.event.id),
    subject_id: place.self,
    domain: "personal",
    kind: "policy_renewal",
    service_code: renewal.event.service,
    issuer: renewal.event.issuer,
    instance_ref: renewal.event.policy_ref_masked.replaceAll(" ", "-"),
    term_end: renewal.event.term_end,
    state: "proposed",
    created_at: noticed,
  });
  await put(admin, "source.source_event", {
    tenant_id: place.tenant,
    source_event_id: idOf(place.tenant, `source_event/${notice.id}`),
    connection_id: idOf(place.tenant, notice.source),
    message_ref: notice.id,
    message_revision: "1",
    event_id: idOf(place.tenant, renewal.event.id),
    recorded_at: noticed,
  });
  const versions: [Version, string, string, Revision | null][] = [
    [{ at: noticed, state: "proposed", change: "event.created" }, notice.id, "notice", null],
    [{ at: first.modified as string, state: "proposed", change: "event.quote_added" }, quote.id, "quote", first],
    [{ at: second.modified as string, state: "proposed", change: "event.quote_revised" }, quote.id, "quote", second],
  ];
  for (const [index, [version, document, role, revision]] of versions.entries()) {
    await eventVersion(admin, place, renewal, index + 1, version);
    await linkEvidence(admin, place, renewal.event.id, document, role, revision, version.at);
    await put(admin, "report.daily_log", {
      tenant_id: place.tenant,
      log_id: idOf(place.tenant, `log/${renewal.event.id}/${index + 1}`),
      object_kind: "event",
      object_id: idOf(place.tenant, renewal.event.id),
      material_revision: index + 1,
      change_type: version.change,
      occurred_at: version.at,
      recorded_at: version.at,
      business_date: version.at.slice(0, 10),
      zone: "America/Toronto",
      actor: place.account,
      provenance: "operator",
      certainty: "evidenced",
    });
  }
}

/** FX-RENEWAL on 12 April 2027: the prior policy was linked at 08:05 and the decision is awaited. */
async function seedRenewalOfApril(admin: pg.ClientBase, place: Place): Promise<void> {
  const renewal = fixture<Renewal>("FX-RENEWAL");
  const prior = renewal.sources.find((s) => s.id === "DOC-POLICY-PRIOR") as Document;
  const at = prior.linked_at as string;
  await linkEvidence(admin, place, renewal.event.id, prior.id, "term", prior.revisions?.[0] as Revision, at);
  await eventVersion(admin, place, renewal, 4, { at, state: "proposed", change: "event.term_linked" });
  await eventVersion(admin, place, renewal, 5, {
    at: "2027-04-12T08:35:00-04:00",
    state: "awaiting_decision",
    change: "event.awaiting_decision",
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Work items, agenda and proposals
// ---------------------------------------------------------------------------------------------------------------------

export type HomeItem = {
  id: string;
  object?: string;
  title: string;
  service?: string;
  state?: string;
  waiting_on?: string;
  waiting_since?: string;
  due_at?: string;
  due_date?: string;
  next_reminder_local?: string;
  next_review?: string;
  created_at?: string;
  links?: string;
};
type AgendaItem = { id: string; local_time: string; end?: string; kind: string };

const service = (code: string | undefined) => (code?.startsWith("SVC-") ? code : null);

export async function seedObligation(
  admin: pg.ClientBase,
  place: Place,
  item: HomeItem,
  domain: string,
  created: string,
  event = item.links === undefined ? null : fixture<Renewal>(item.links).event.id,
) {
  await put(admin, "life.obligation", {
    tenant_id: place.tenant,
    obligation_id: idOf(place.tenant, item.id),
    event_id: event === null ? null : idOf(place.tenant, event),
    domain,
    kind: "follow_up",
    service_code: service(item.service),
    title: item.title,
    state: item.state ?? "pending_approval",
    due_at: item.due_at ?? null,
    due_on: item.due_date ?? null,
    waiting_on: item.waiting_on ?? null,
    waiting_since: item.waiting_since ?? null,
    next_review_on: item.next_review ?? null,
    created_at: created,
    health_subject_id: domain === "health" ? place.self : null,
  });
}

/** Item M1 of FX-MORNING-SEED, the one work item of the slice. */
export async function seedWorkItem(admin: pg.ClientBase, place: Place): Promise<void> {
  const scenes = fixture<{ scenes: { id: string; items: HomeItem[] }[] }>("FX-MORNING-SEED").scenes;
  const item = scenes.find((s) => s.id === "SEEDED")?.items.find((i) => i.id === "M1") as HomeItem;
  await seedObligation(admin, place, item, "work", "2027-02-11T21:00:00-05:00");
}

type HomeFixture = { clock: { as_of: string; zone: string }; items: HomeItem[]; agenda_today: AgendaItem[] };

/** FX-HOME-0412: items A to E, the agenda of the day, and FX-RENEWAL in its April state behind item B. */
export async function seedHome0412(admin: pg.ClientBase, places: Places): Promise<void> {
  const home = fixture<HomeFixture>("FX-HOME-0412");
  const place = places["WS-A"];
  const [day, offset] = [home.clock.as_of.slice(0, 10), home.clock.as_of.slice(-6)];
  await seedSources(admin, places, "2027-04-12T08:30:00-04:00");
  await seedRenewal(admin, places);
  await seedRenewalOfApril(admin, place);
  for (const entry of home.agenda_today) {
    const health = entry.kind === "appointment"; // the clinic visit (variant life_scope_without_health_scope)
    await put(admin, "life.event", {
      tenant_id: place.tenant,
      event_id: idOf(place.tenant, entry.id),
      subject_id: place.self,
      domain: health ? "health" : entry.kind,
      kind: "calendar_entry",
      state: "confirmed",
      created_at: "2027-04-09T09:00:00-04:00",
      health_subject_id: health ? place.self : null,
    });
    await put(admin, "life.event_version", {
      tenant_id: place.tenant,
      event_id: idOf(place.tenant, entry.id),
      version_no: 1,
      title: entry.id,
      state: "confirmed",
      starts_at: `${day}T${entry.local_time}:00${offset}`,
      source_zone: home.clock.zone,
      change_key: "event.created",
      actor: place.account,
      actor_kind: "client",
      recorded_at: "2027-04-09T09:00:00-04:00",
    });
  }
  for (const item of home.items) {
    if (item.state === "proposed") {
      await put(admin, "life.proposal", {
        tenant_id: place.tenant,
        proposal_id: idOf(place.tenant, item.id),
        kind: "calendar_move",
        changes_provider: true,
        first_proposed_at: item.created_at,
        event_id: idOf(place.tenant, "EV-3"),
      });
      const content = { starts_at: { before: `${day}T14:00:00${offset}`, after: `${day}T15:00:00${offset}` } };
      await put(admin, "life.proposal_revision", {
        tenant_id: place.tenant,
        proposal_id: idOf(place.tenant, item.id),
        revision_no: 1,
        title: item.title,
        content,
        digest: createHash("sha256").update(JSON.stringify(content)).digest(),
        made_by: place.account,
        made_at: item.created_at,
      });
      continue;
    }
    await seedObligation(
      admin,
      place,
      item,
      item.service === "SVC-05" ? "health" : "personal",
      "2027-04-05T09:00:00-04:00",
    );
    if (item.next_reminder_local !== undefined) {
      await put(admin, "life.reminder", {
        tenant_id: place.tenant,
        reminder_id: idOf(place.tenant, `reminder/${item.id}`),
        obligation_id: idOf(place.tenant, item.id),
        remind_at: `${day}T${item.next_reminder_local}:00${offset}`,
      });
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Examinations
// ---------------------------------------------------------------------------------------------------------------------

type LabRow = {
  row: string;
  panel: string;
  test: string;
  value: string | null;
  unit: string | null;
  reference: string | null;
  source_flag: string | null;
  comparator: string | null;
  kind: string;
  note?: string;
};
type LabRevision = {
  rev: number;
  status: string;
  issued?: string;
  registered?: string;
  rows?: LabRow[];
  rows_present?: string[];
  differences_from_current?: Record<string, Partial<LabRow>>;
};
type Exam = {
  id: string;
  facility: string;
  collected: string;
  performed?: string;
  reported?: string;
  subject?: string;
  reports: { id: string; revisions: LabRevision[] }[];
};
export type ExamFixture = { zone: string; facilities: { id: string; name: string }[]; examinations: Exam[] };

/** The rows of one revision. FX-EXAM publishes the rows of the last revision and the differences of the earlier ones. */
export function rowsOf(revisions: LabRevision[], revision: LabRevision): LabRow[] {
  if (revision.rows) return revision.rows;
  const last = revisions.at(-1)?.rows ?? [];
  return last
    .filter((row) => revision.rows_present?.includes(row.row))
    .map((row) => ({ ...row, ...revision.differences_from_current?.[row.row] }));
}

const slug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** Examinations of FX-EXAM with every report revision. Each revision keeps its own rows. */
export async function seedExaminations(admin: pg.ClientBase, place: Place, ids: string[]): Promise<void> {
  const source = fixture<ExamFixture>("FX-EXAM");
  const key = (name: string) => idOf(place.tenant, name);
  const owner = { tenant_id: place.tenant, subject_id: place.self };
  for (const exam of source.examinations.filter((e) => ids.includes(e.id))) {
    const facility = source.facilities.find((f) => f.id === exam.facility)?.name as string;
    const known = (revision: LabRevision) => revision.registered ?? `${exam.reported}T18:00:00-05:00`;
    await put(admin, "health.examination", {
      ...owner,
      examination_id: key(exam.id),
      kind: "laboratory",
      performed_on: exam.performed ?? exam.collected.slice(0, 10),
      collected_at: exam.collected,
      facility_label: facility,
      facility_zone: source.zone,
      recorded_at: known(exam.reports[0]?.revisions[0] as LabRevision),
    });
    for (const report of exam.reports) {
      await seedDocument(
        admin,
        place,
        {
          id: report.id,
          kind: "drive_file",
          source: "SRC-A-GD1",
          folder: "Inbox",
          name: `${report.id}.pdf`,
          revisions: report.revisions.map((r) => ({ rev: r.rev, modified: known(r) })),
        },
        place.self,
        known(report.revisions[0] as LabRevision),
      );
      await put(admin, "health.diagnostic_reports", {
        ...owner,
        report_id: key(`report/${report.id}`),
        examination_id: key(exam.id),
        issuer_label: facility,
        report_ref: report.id,
        recorded_at: known(report.revisions[0] as LabRevision),
      });
      for (const revision of report.revisions) {
        const revisionId = key(`report/${report.id}/${revision.rev}`);
        const evidence = key(`evidence/${report.id}/${revision.rev}`);
        const rows = rowsOf(report.revisions, revision);
        await put(admin, "health.report_revision", {
          ...owner,
          report_revision_id: revisionId,
          report_id: key(`report/${report.id}`),
          revision_no: revision.rev,
          status: revision.status,
          issued_on: revision.issued ?? exam.reported,
          evidence_id: evidence,
          supersedes_revision_id: revision.rev === 1 ? null : key(`report/${report.id}/${revision.rev - 1}`),
          declared_row_count: rows.length,
          recorded_at: known(revision),
        });
        const panels = [...new Set(rows.map((row) => row.panel))];
        for (const [index, panel] of panels.entries()) {
          await put(admin, "health.panel", {
            ...owner,
            panel_id: key(`report/${report.id}/${revision.rev}/${panel}`),
            report_revision_id: revisionId,
            original_heading: panel,
            display_order: index + 1,
          });
        }
        for (const [index, row] of rows.entries()) {
          const id = key(`${row.row}/${revision.rev}`);
          await put(admin, "source.locator", {
            tenant_id: place.tenant,
            locator_id: key(`locator/${row.row}/${revision.rev}`),
            evidence_id: evidence,
            position: row.row,
          });
          await put(admin, "health.lab_results", {
            ...owner,
            result_id: id,
            legacy_id: id,
            primary_source_id: evidence,
            report_revision_id: revisionId,
            panel_id: key(`report/${report.id}/${revision.rev}/${row.panel}`),
            seq: index + 1,
            test_label: row.test,
            normalized_test_id: slug(row.test),
            value_kind: row.kind,
            value_text: row.value === null ? null : `${row.comparator ?? ""}${row.value}`,
            value_num: row.kind === "numeric" || row.kind === "limit" ? row.value : null,
            comparator: row.comparator,
            unit_original: row.unit,
            reference_text: row.reference,
            source_flag: row.source_flag,
            missing_reason: row.kind === "missing" ? "Not performed, insufficient sample" : null,
            locator_id: key(`locator/${row.row}/${revision.rev}`),
            recorded_at: known(revision),
          });
        }
      }
      const last = report.revisions.at(-1) as LabRevision;
      await admin.query(
        `update health.diagnostic_reports set current_revision_id = $3
         where tenant_id = $1 and report_id = $2 and current_revision_id is distinct from $3`,
        [place.tenant, key(`report/${report.id}`), key(`report/${report.id}/${last.rev}`)],
      );
    }
  }
}

/** The working slice of FX-FIRST-SLICE for U-A1 and U-B1. */
export async function seedSlice(admin: pg.ClientBase, places: Places): Promise<void> {
  await seedSources(admin, places, "2027-02-12T07:00:00-05:00");
  await seedWorkItem(admin, places["WS-A"]);
  await seedRenewal(admin, places);
  await seedExaminations(admin, places["WS-A"], ["EX-A1"]);
}

/**
 * One row of each table that only a person or an AI client fills: a published Morning Brief with a section and the result
 * of a monitor, the rule of that monitor, and an open notice about a vehicle. For the comparison of an upgrade, which
 * would see nothing in an empty table. Needs seedSlice.
 */
export async function seedKept(admin: pg.ClientBase, place: Place): Promise<void> {
  const key = (name: string) => idOf(place.tenant, name);
  const [tenant_id, at] = [place.tenant, "2027-02-12T06:10:00-05:00"];
  const { rows } = await admin.query(
    "select evidence_id from source.evidence where tenant_id = $1 and health_subject_id is null order by evidence_id limit 1",
    [tenant_id],
  );
  const item = { key: "value", name: "Value", unit: "points", source_address: "https://example.com/index" };
  await put(admin, "ops.rules", {
    ...{ tenant_id, rule_id: key("kept/rule"), kind: "monitor", rule_text: "Watch the sample index", status: "active" },
    ...{ monitor: JSON.stringify({ type: "market_index", name: "Sample index", items: [item], limits: [] }) },
    ...{ implemented: true, activated_by: place.account, activated_at: "2027-02-01T09:00:00-05:00" },
  });
  await put(admin, "report.brief", {
    ...{ tenant_id, brief_id: key("kept/brief"), subject_id: place.self, local_date: "2027-02-12" },
    ...{ zone: "America/Toronto", edition: 1, canonical: true, attempt_no: 1, revision_no: 1, cutoff: at },
    ...{ lead: "One deadline this week.", coverage: "{}", state: "published", lead_records: "[]", recorded_at: at },
  });
  await put(admin, "report.brief_section", {
    ...{ tenant_id, section_id: key("kept/section"), brief_id: key("kept/brief"), section_code: "MB-01", ordinal: 1 },
    ...{ body: "The sample index is steady.", state: "written", recorded_at: at },
  });
  await put(admin, "report.monitor_result", {
    ...{ tenant_id, monitor_result_id: key("kept/result"), rule_id: key("kept/rule"), rule_version: 1 },
    ...{ brief_id: key("kept/brief"), observed_at: at, coverage: "complete", name: "Sample index" },
    ...{ monitor_type: "market_index", items: JSON.stringify([{ key: "value", value: "100" }]), recorded_at: at },
  });
  await put(admin, "life.urgent_notice", {
    ...{ tenant_id, notice_id: key("kept/notice"), notice_key: "kept/notice", kind: "vehicle_safety", state: "open" },
    ...{ source_words: "Do not drive the car", marked_by_kind: "sender", marked_by_name: "example.com" },
    ...{ evidence_id: rows[0].evidence_id, record_kind: "evidence", record_id: rows[0].evidence_id, recorded_at: at },
  });
}
