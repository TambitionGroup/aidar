// FX-MORNING-SEED (scene SEEDED) and FX-DAY-0212 as rows: the work, the agenda and the Northwind project on the morning
// of 12 February 2027, and what the outside world did during that day. Written by the container superuser. Test support only.
import { createHash } from "node:crypto";
import { loadFixtures } from "@aidar/fixtures";
import type pg from "pg";
import { contacts, meeting, seedContacts, seedMeetings, seedReviewDay } from "./northwind-seed.ts";
import { idOf, put } from "./seed.ts";
import {
  type Document,
  type HomeItem,
  linkEvidence,
  type Place,
  type Places,
  seedDocument,
  seedExaminations,
  seedObligation,
  seedRenewal,
  seedSources,
} from "./slice-seed.ts";

type Agenda = { id: string; local_time: string; end?: string; kind: string; title_class?: string; state: string };
type Scene = { id: string; items: HomeItem[]; agenda_today: Agenda[] };
export type DayScene = {
  id: string;
  local_time: string;
  counts?: Record<string, number>;
  open_items?: { id: string; buckets: string[] }[];
  agenda_today?: Agenda[];
};
export const morning = () =>
  (loadFixtures().get("FX-MORNING-SEED") as unknown as { scenes: Scene[] }).scenes.find(
    (s) => s.id === "SEEDED",
  ) as Scene;
export const dayScene = (id: string) =>
  (loadFixtures().get("FX-DAY-0212") as unknown as { scenes: DayScene[] }).scenes.find((s) => s.id === id) as DayScene;

const nameOf = (contact: string | undefined) => contacts().find((c) => c.id === contact)?.display_name;
const FEBRUARY = "2027-02-08T09:00:00-05:00";

async function seedAppointment(admin: pg.ClientBase, place: Place, day: string, entry: Agenda): Promise<void> {
  const event = { tenant_id: place.tenant, event_id: idOf(place.tenant, entry.id) };
  await put(admin, "life.event", {
    ...{ ...event, domain: entry.kind, kind: "calendar_entry", state: entry.state, created_at: FEBRUARY },
  });
  await put(admin, "life.event_version", {
    ...{ ...event, version_no: 1, title: entry.title_class ?? "Family appointment", state: entry.state },
    ...{ starts_at: `${day}T${entry.local_time}:00-05:00`, source_zone: "America/Toronto" },
    ends_at: entry.end === undefined ? null : `${day}T${entry.end}:00-05:00`,
    ...{ change_key: "event.created", actor: place.account, actor_kind: "client", recorded_at: FEBRUARY },
  });
}

/** What belongs to the next occurrence: M3 is open since the last meeting, M4 waits for the organizer. */
const MEETING_OF: Record<string, string> = { M3: "EV-NW-0205", M4: "EV-NW-0212" };
const DOMAIN: Record<string, string> = { M2: "personal" };

/** The morning of 12 February before the first look at 07:10. Notes are read up to the given revision of the later one. */
export async function seedMorning(admin: pg.ClientBase, places: Places, notes = 0): Promise<void> {
  const place = places["WS-A"];
  const { items, agenda_today } = morning();
  await seedSources(admin, places, "2027-02-12T07:00:00-05:00");
  await seedRenewal(admin, places);
  await seedExaminations(admin, place, ["EX-A1"]);
  await seedReviewDay(admin, place);
  await seedContacts(admin, place);
  await seedMeetings(admin, place, notes);
  const known = meeting().occurrences.map(({ id }) => id);
  for (const entry of agenda_today.filter(({ id }) => !known.includes(id)))
    await seedAppointment(admin, place, "2027-02-12", entry);
  for (const entry of dayScene("DAY-07").agenda_today ?? [])
    await seedAppointment(admin, place, "2027-02-13", { ...entry });
  for (const item of items) {
    const waiting = item.waiting_on === undefined ? {} : { waiting_on: nameOf(item.waiting_on) as string };
    const state = item.waiting_on !== undefined ? "waiting" : item.id === "M1" ? "pending_approval" : "open";
    const created = item.id === "M3" ? "2027-02-05T15:00:00-05:00" : "2027-02-10T09:00:00-05:00";
    const event = MEETING_OF[item.id] ?? (item.links === undefined ? null : "EVT-RENEWAL-2027");
    await seedObligation(admin, place, { ...item, ...waiting, state }, DOMAIN[item.id] ?? "work", created, event);
  }
  await put(admin, "life.reminder", {
    ...{ tenant_id: place.tenant, reminder_id: idOf(place.tenant, "reminder/M2") },
    ...{ obligation_id: idOf(place.tenant, "M2"), remind_on: "2027-02-12" },
  });
  // FX-MEETING asks for one changed document and names none. This one is made up for the tests.
  const draft: Document = {
    ...{ id: "DOC-NW-SCOPE", kind: "drive_file", source: "SRC-A-OD1", folder: "Policies", name: "Scope summary draft" },
    revisions: [
      { rev: 1, modified: "2027-02-04T11:00:00-05:00" },
      { rev: 2, modified: "2027-02-10T11:00:00-05:00" },
    ],
  };
  await seedDocument(admin, place, draft, null, FEBRUARY);
  for (const revision of draft.revisions ?? [])
    await linkEvidence(admin, place, "EV-NW-0212", draft.id, "support", revision, revision.modified as string);
}

/** Between the morning and the evening (scenes DAY-02, DAY-04 and DAY-06): the organizer moved the client call, the
 *  person put off the renewal reminder, and the approved change of a preparation task failed at the provider. */
export async function seedAfternoon(admin: pg.ClientBase, place: Place): Promise<void> {
  const id = (name: string) => idOf(place.tenant, name);
  const own = [place.tenant];
  await put(admin, "life.event_version", {
    ...{ tenant_id: place.tenant, event_id: id("EV-CLIENT"), version_no: 2, title: "Client call", state: "confirmed" },
    ...{ starts_at: "2027-02-12T11:30:00-05:00", ends_at: "2027-02-12T12:00:00-05:00", source_zone: "America/Toronto" },
    ...{
      change_key: "event.moved",
      actor: place.account,
      actor_kind: "client",
      recorded_at: "2027-02-12T09:05:00-05:00",
    },
  });
  await admin.query("update life.event set row_version = 2 where tenant_id = $1 and event_id = $2", [
    ...[...own, id("EV-CLIENT")],
  ]);
  await admin.query("update life.obligation set state = 'done' where tenant_id = $1 and obligation_id = $2", [
    ...[...own, id("M1")],
  ]);
  await admin.query("update life.reminder set remind_on = '2027-03-13' where tenant_id = $1 and reminder_id = $2", [
    ...[...own, id("reminder/M2")],
  ]);
  // The move was news, and with it the item about the overlap was over.
  for (const [object_kind, name, material_revision, change_type] of [
    ["event", "EV-CLIENT", 2, "event.moved"],
    ["obligation", "M1", 2, "item.done"],
  ] as const)
    await put(admin, "report.daily_log", {
      ...{ tenant_id: place.tenant, object_kind, object_id: id(name), material_revision, change_type },
      ...{ recorded_at: "2027-02-12T09:05:00-05:00", business_date: "2027-02-12", zone: "America/Toronto" },
      ...{ actor: place.account, provenance: "operator", certainty: "evidenced" },
    });
  const content = { starts_at: { before: "2027-02-12T10:15:00-05:00", after: "2027-02-12T11:15:00-05:00" } };
  await put(admin, "life.proposal", {
    ...{ tenant_id: place.tenant, proposal_id: id("PROP-PREP"), kind: "task_move", changes_provider: true },
    ...{ state: "approved", first_proposed_at: "2027-02-12T09:05:00-05:00", row_version: 2 },
  });
  await put(admin, "life.proposal_revision", {
    ...{
      tenant_id: place.tenant,
      proposal_id: id("PROP-PREP"),
      revision_no: 1,
      title: "Move the preparation task to 11:15",
    },
    ...{ content, digest: createHash("sha256").update(JSON.stringify(content)).digest(), made_by: place.account },
    made_at: "2027-02-12T09:05:00-05:00",
  });
  // The step that writes to providers brings the record of an effect. Until then a failed read stands in for the failure.
  await put(admin, "ops.exception", {
    ...{
      tenant_id: place.tenant,
      exception_id: id("exception/PROP-PREP"),
      kind: "failed_read",
      object_kind: "proposal",
    },
    ...{ object_id: id("PROP-PREP"), first_seen: "2027-02-12T09:26:00-05:00", last_seen: "2027-02-12T09:26:00-05:00" },
  });
  await admin.query("update ops.tenant_clock set change_seq = change_seq + 1 where tenant_id = $1", own);
}
