// What each operation of a signed-in person does with a request that the router has already checked. One handler makes
// one call to the database. The rules about data stand in the database function, not here.
import {
  CONTRACT,
  type ConnectionDecisionData,
  type Operation,
  OUTCOMES,
  type SourceChoiceData,
} from "@aidar/contracts";
import type { Principal } from "@aidar/data-access";
import { decideRequest, describeRequest } from "./authorization.ts";
import { identityOf } from "./client-identity.ts";
import type { App } from "./config.ts";
import { sha256, toHex } from "./credential.ts";
import { errorBody, invalid, json, Refusal, readVersion, redirect, versioned } from "./http.ts";
import { checkInbox } from "./inbox.ts";
import { pressMailButton, setMailReader } from "./mail-reads.ts";
import {
  type Accepted,
  type AtProvider,
  type Frame,
  OPERATIONS,
  type Read,
  type Refused,
  type Repeatable,
  type Stored,
} from "./operations.ts";
import { originalAddress } from "./original.ts";
import { forgetSession } from "./sign-in.ts";
import { signInNotice } from "./sign-in-notice.ts";
import { withPlaces } from "./source-folders.ts";
import { completeUpload, openUpload } from "./uploads.ts";

export type Call = {
  app: App;
  request: Request;
  url: URL;
  operation: Operation;
  params: Record<string, string>;
  /** Lets work end that has begun, also when the caller has gone away meanwhile. */
  keep(work: Promise<unknown>): void;
};
export type UserCall = Call & {
  person: Principal;
  query: Record<string, string>;
  body: unknown;
  repeatable: Repeatable;
};

const COMPLETE = { complete: true, gaps: [] };
/** The envelope of a read. A read about the account itself waits for no source and has no snapshot. */
const envelope = (frame: Read<unknown> | Frame<unknown>) => ({
  contract: CONTRACT,
  code: "OK",
  ...{ snapshot: null, valid_until: null, coverage: COMPLETE, next_cursor: null },
  ...frame,
});
const answer = (frame: Read<unknown> | Frame<unknown>): Response => json(envelope(frame));

const REFUSED = {
  capability_blocked: "CAPABILITY_BLOCKED",
  denied: "DENIED",
  invalid: "INVALID",
  conflict_key: "CONFLICT_KEY",
  not_found: "NOT_FOUND",
  rate_limited: "RATE_LIMITED",
  stale_cursor: "STALE_CURSOR",
  stale_version: "STALE_VERSION",
} as const;
export type RefusedOutcome = { outcome: keyof typeof REFUSED } & Partial<Pick<Refusal, "issues" | "current">>;
export const refused = ({ outcome, issues, current }: RefusedOutcome) => new Refusal(REFUSED[outcome], issues, current);

export const STORED = { committed: "COMMITTED", replay: "REPLAY", held: "HELD" } as const;
export const isStored = <Data>(result: Stored<Data> | RefusedOutcome): result is Stored<Data> =>
  result.outcome in STORED;
/** Where one record is read. */
const pageOf = (kind: string, id: string): string => {
  if (kind === "deadline") return `/api/v1/tasks/${id}`;
  return kind === "event" || kind === "case" ? `/api/v1/events/${id}` : `/api/v1/records/${kind}/${id}`;
};
/** The receipt of a write, and where its result can be read. */
function written<Data>(result: Stored<Data> | Refused | RefusedOutcome, readback: (data: Data) => string): Response {
  if (!isStored(result)) throw refused(result);
  const code = STORED[result.outcome];
  const body = { contract: CONTRACT, code, data: result.data, readback: { href: readback(result.data) } };
  return json(body, OUTCOMES[code].http);
}

/** The receipt of work that goes on later, and where its state is. */
function accepted(result: Accepted | Refused, href: string): Response {
  if (!("data" in result)) throw refused(result);
  const code = result.outcome === "replay" ? "REPLAY" : "ACCEPTED";
  return json({ contract: CONTRACT, code, data: result.data, readback: { href } }, OUTCOMES[code].http);
}

/** The operations of the contract that exist so far. Every other one answers CAPABILITY_BLOCKED. */
function atProvider(result: AtProvider): Response {
  if (result.outcome === "not_found") throw refused(result);
  if (result.outcome === "open") {
    const address = originalAddress(result.provider, result.ref);
    if (!address) throw new Refusal("UNAVAILABLE");
    return redirect(address);
  }
  const code = result.outcome === "no_permission" ? "DENIED" : "UNAVAILABLE";
  const message_key = `original.${result.outcome}`;
  return json({ contract: CONTRACT, code, message_key, reason: result.outcome }, OUTCOMES[code].http);
}

export const USER: Record<string, (call: UserCall) => Promise<Response>> = {
  async getSession({ app, person }) {
    return answer((await app.data.call(person, OPERATIONS.getSession, {})).result);
  },
  async logout({ app, person, repeatable }) {
    const response = json((await app.data.call(person, OPERATIONS.signOut, repeatable)).result);
    forgetSession(response);
    return response;
  },
  async requestClosure({ app, person, repeatable }) {
    // The word was checked against the contract. The key covers it, and the database needs no more than the key.
    return accepted((await app.data.call(person, OPERATIONS.requestClosure, repeatable)).result, "/api/v1/session");
  },
  async cancelClosure({ app, person, repeatable }) {
    return accepted((await app.data.call(person, OPERATIONS.cancelClosure, repeatable)).result, "/api/v1/session");
  },
  async listClients({ app, person }) {
    const { result } = await app.data.call(person, OPERATIONS.listClients, {});
    const clients = result.data.clients.map((one) => {
      const { name_checked, mark } = identityOf(one.identified_by, one.only_this_device);
      return { ...one, name_checked, mark };
    });
    return answer({ ...result, data: { ...result.data, clients } });
  },
  async revokeClient({ app, person, repeatable, params }) {
    const { result } = await app.data.call(person, OPERATIONS.revokeClient, { ...repeatable, id: params.id as string });
    if (result.outcome !== "revoked") throw refused(result);
    return json({ receipt_id: result.receipt_id, revoked_at: result.revoked_at });
  },
  async setWriter({ app, person, params, body, repeatable }) {
    const input = body as { client: string | null; expected_version: number };
    const { result } = await app.data.call(person, OPERATIONS.setWriter, {
      ...{ ...repeatable, ...input, function: params.function as string },
    });
    return written(result, () => "/api/v1/clients");
  },
  async setEntrySwitch({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, client: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.setEntrySwitch, input);
    return written(result, () => "/api/v1/clients");
  },
  async describeConnection({ app, person, body }) {
    return answer(await describeRequest(app, person, (body as { request: string }).request));
  },
  async decideConnection({ app, person, body, repeatable }) {
    const decided = await decideRequest(app, person, body as ConnectionDecisionData, repeatable);
    if ("outcome" in decided) throw refused(decided);
    return json({ redirect_to: decided.redirectTo });
  },

  async getHome({ app, request, person, query }) {
    const { device_class = null } = query;
    const { result, context } = await app.data.call(person, OPERATIONS.getHome, { device_class });
    const sign_in_notice = signInNotice(context.first_listed, app.secretExpires);
    const frame = { ...result, data: { ...result.data, ...(sign_in_notice && { sign_in_notice }) } };
    // The change number alone would hide what only time has changed, such as an item that is overdue since a minute.
    const { change_seq, valid_until, coverage, data } = frame;
    const version = await sha256(JSON.stringify([change_seq, valid_until, coverage, data]));
    return versioned(request, toHex(version).slice(0, 32), envelope(frame));
  },
  async changeSettings({ app, person, body, repeatable }) {
    const seen = body as { device_class: string; last_seen: string };
    const { result } = await app.data.call(person, OPERATIONS.changeSettings, { ...repeatable, ...seen });
    return written(result, () => "/api/v1/home");
  },
  async getDailyLog({ app, person, query }) {
    const { date = null, kind = null, cursor = null } = query;
    const { result } = await app.data.call(person, OPERATIONS.getDailyLog, { date, kind, cursor });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async getActivity({ app, person, query }) {
    const { group = "", until = null, cursor = null, client = null } = query;
    const { result } = await app.data.call(person, OPERATIONS.getActivity, { group, until, cursor, client });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async listAttention({ app, person, query }) {
    const { snapshot = "", bucket = "", cursor = null } = query;
    const { result, context } = await app.data.call(person, OPERATIONS.listAttention, { snapshot, bucket, cursor });
    if (result.outcome) throw refused(result);
    // Until it needs attention the notice stands on Home only.
    const sign_in_notice = signInNotice(context.first_listed, app.secretExpires);
    if (!sign_in_notice || sign_in_notice.level === "note") return answer(result);
    return answer({ ...result, data: { ...result.data, sign_in_notice } });
  },
  async getEvent({ app, person, params }) {
    const { result } = await app.data.call(person, OPERATIONS.getEvent, { id: params.id as string });
    if (result.outcome) throw refused(result);
    // Coverage and withdrawn evidence change without a new version, so this ETag names the version for If-Match only.
    const response = answer(result);
    response.headers.set("etag", `"${result.data.row_version}"`);
    return response;
  },
  async openOriginal({ app, person, params }) {
    return atProvider((await app.data.call(person, OPERATIONS.openOriginal, { id: params.id as string })).result);
  },
  async getExamination({ app, person, params, query }) {
    const { subject = "", id = "" } = params;
    const cursor = query.cursor ?? null;
    const { result } = await app.data.call(person, OPERATIONS.getExamination, { subject, id, cursor });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async submitEvent({ app, person, body, repeatable }) {
    const input = body as { request_key: string };
    if (input.request_key !== repeatable.request_key) throw invalid(["request_key"], "issue.not_allowed");
    const { result } = await app.data.call(person, OPERATIONS.submitEvent, { ...repeatable, input });
    // A held submission that belongs to one event shows what waits there. Any other one stands on Home only.
    return written(result, ({ event_id }) => (event_id ? `/api/v1/events/${event_id}` : "/api/v1/home"));
  },
  async chooseAmount({ app, person, params, body, repeatable }) {
    const { result } = await app.data.call(person, OPERATIONS.chooseAmount, {
      ...{ ...repeatable, id: params.id as string, input: body as object },
    });
    return written(result, ({ event_id }) => `/api/v1/events/${event_id}`);
  },
  async getHistory({ app, person, body }) {
    const { result } = await app.data.call(person, OPERATIONS.getHistory, body as Record<string, unknown>);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async prepareBrief({ app, person, body }) {
    const { result } = await app.data.call(person, OPERATIONS.prepareBrief, body as Record<string, unknown>);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async resolvePage({ app, person, body }) {
    const { result } = await app.data.call(person, OPERATIONS.resolvePage, body as Record<string, unknown>);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async listTasks({ app, person, query }) {
    const { result } = await app.data.call(person, OPERATIONS.listTasks, query);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async getTask({ app, person, params }) {
    const { result } = await app.data.call(person, OPERATIONS.getTask, { id: params.id as string });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async changeItem({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.changeItem, input);
    return written(result, ({ id }) => `/api/v1/tasks/${id}`);
  },
  async findRecordChoices({ app, person, body }) {
    return answer((await app.data.call(person, OPERATIONS.findRecordChoices, body as Record<string, unknown>)).result);
  },
  async findSimilarRecords({ app, person, body }) {
    const { result } = await app.data.call(person, OPERATIONS.findSimilarRecords, body as Record<string, unknown>);
    if ("outcome" in result && result.outcome) throw refused(result);
    return answer(result);
  },
  async createRecord({ app, person, body, repeatable }) {
    const input = { ...(body as Record<string, unknown>), ...repeatable };
    const { result } = await app.data.call(person, OPERATIONS.createRecord, input);
    const { fields } = body as { fields: { case?: string } };
    // What a case taught is read on the page of the case.
    return written(result, ({ kind, id }) =>
      kind === "case_experience" && fields.case ? pageOf("case", fields.case) : pageOf(kind, id),
    );
  },
  async getRecord({ app, person, params }) {
    const input = { kind: params.kind as string, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.getRecord, input);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async changeRecord({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, kind: params.kind as string, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.changeRecord, input);
    return written(result, ({ kind, id }) => pageOf(kind, id));
  },
  async correctEvent({ app, request, person, params, body, repeatable }) {
    const expected_version = readVersion(request);
    const input = { ...(body as object), ...repeatable, id: params.id as string, expected_version };
    const { result } = await app.data.call(person, OPERATIONS.correctEvent, input);
    return written(result, ({ event_id }) => pageOf("event", event_id));
  },
  async answerDifference({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.answerDifference, input);
    return written(result, ({ event_id }) => pageOf("event", event_id));
  },
  async changeCase({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.changeCase, input);
    return written(result, ({ id }) => pageOf("case", id));
  },
  async changeExperience({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.changeExperience, input);
    return written(result, ({ id }) =>
      "case" in result ? pageOf("case", result.case) : pageOf("case_experience", id),
    );
  },
  async listProposals({ app, person, query }) {
    const { result } = await app.data.call(person, OPERATIONS.listProposals, query);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async getProposal({ app, person, params }) {
    const { result } = await app.data.call(person, OPERATIONS.getProposal, { id: params.id as string });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async decideProposal({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.decideProposal, input);
    return written(result, ({ proposal_id }) => `/api/v1/proposals/${proposal_id}`);
  },
  async setHealthMarker({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, kind: params.kind as string, id: params.id as string };
    const { result } = await app.data.call(person, OPERATIONS.setHealthMarker, input);
    return written(result, ({ kind, id }) => {
      // What a case taught is read on the page of the case.
      return "case" in result && result.case ? pageOf("case", result.case) : pageOf(kind, id);
    });
  },
  async listClaims({ app, person, query }) {
    const { result } = await app.data.call(person, OPERATIONS.listClaims, query);
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async reviewClaim({ app, person, body, repeatable }) {
    const input = body as Record<string, unknown>;
    const { result } = await app.data.call(person, OPERATIONS.reviewClaim, { ...input, ...repeatable });
    return written(
      result,
      ({ note_revision_id }) => `/api/v1/meetings/claims?note_revision_id=${encodeURIComponent(note_revision_id)}`,
    );
  },
  async getBrief({ app, person, params }) {
    return answer((await app.data.call(person, OPERATIONS.getBrief, { date: params.date as string })).result);
  },
  async getMonitor({ app, person, params }) {
    const { result } = await app.data.call(person, OPERATIONS.getMonitor, { id: params.id as string });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async listRules({ app, person }) {
    return answer((await app.data.call(person, OPERATIONS.listRules, {})).result);
  },
  async createRule({ app, person, body, repeatable }) {
    const { result } = await app.data.call(person, OPERATIONS.createRule, { ...(body as object), ...repeatable });
    return written(result, () => "/api/v1/rules");
  },
  async changeRule({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    return written((await app.data.call(person, OPERATIONS.changeRule, input)).result, () => "/api/v1/rules");
  },
  async decideRule({ app, person, params, body, repeatable }) {
    const input = { ...(body as object), ...repeatable, id: params.id as string };
    return written((await app.data.call(person, OPERATIONS.decideRule, input)).result, () => "/api/v1/rules");
  },
  async listSources({ app, person }) {
    return answer((await app.data.call(person, OPERATIONS.listSources, {})).result);
  },
  async previewSource({ app, person, params, body }) {
    const input = { id: params.id as string, choice: body as SourceChoiceData };
    const result = await withPlaces(
      app,
      async (found) => (await app.data.call(person, OPERATIONS.previewSource, { ...input, found })).result,
    );
    if ("outcome" in result && result.outcome) throw refused(result);
    return answer(result);
  },
  async changeSource({ app, request, person, params, body, repeatable }) {
    const { digest, confirmed, ...choice } = body as SourceChoiceData & { digest: string; confirmed: string[] };
    const expected_version = readVersion(request);
    const input = { ...repeatable, id: params.id as string, choice, digest, confirmed, expected_version };
    const result = await withPlaces(
      app,
      async (found) => (await app.data.call(person, OPERATIONS.changeSource, { ...input, found })).result,
    );
    // The person sees at once what would happen now.
    if (result.outcome === "stale_version")
      return json({ ...errorBody(refused(result)), preview: result.preview }, OUTCOMES.STALE_VERSION.http);
    return written(result, () => "/api/v1/sources");
  },
  async getInbox({ app, person, query }) {
    const { group = "open", cursor = null, intake_id = null } = query;
    const { result } = await app.data.call(person, OPERATIONS.getInbox, { group, cursor, intake_id });
    if (result.outcome) throw refused(result);
    if (app.drive !== null) return answer(result);
    // Until the browser path is proven at the real provider no folder takes a file from it (TA 09).
    const bindings = result.data.bindings.map((one) =>
      one.upload === "available" ? { ...one, upload: "not_proven" } : one,
    );
    return answer({ ...result, data: { ...result.data, bindings } });
  },
  async openInbox({ app, person, params }) {
    return atProvider((await app.data.call(person, OPERATIONS.openInbox, { id: params.id as string })).result);
  },
  async checkInbox(call) {
    const work = checkInbox(call);
    // A phone that leaves the page must not leave the folder leased to nobody.
    call.keep(work.catch(() => {}));
    return written(await work, () => "/api/v1/inbox");
  },
  async decideIntake({ app, person, params, body, repeatable }) {
    const input = { ...repeatable, id: params.id as string, input: body as object };
    return written((await app.data.call(person, OPERATIONS.decideIntake, input)).result, () => "/api/v1/inbox");
  },
  async openUpload(call) {
    return written(await openUpload(call), () => "/api/v1/sources");
  },
  async completeUpload(call) {
    return written(await completeUpload(call), () => "/api/v1/sources");
  },
  async createMailRead(call) {
    const work = pressMailButton(call);
    // A phone that leaves the page must not leave a start behind of which Aidar knows nothing.
    call.keep(work.catch(() => {}));
    return written(await work, ({ request_id }) => `/api/v1/mail-reads/${request_id}`);
  },
  async getMailRead({ app, person, params }) {
    const { result } = await app.data.call(person, OPERATIONS.getMailRead, { id: params.id as string });
    if (result.outcome) throw refused(result);
    return answer(result);
  },
  async setMailReader(call) {
    return written(await setMailReader(call), () => "/api/v1/sources");
  },
  async removeMailReader({ app, person, repeatable }) {
    return written(
      (await app.data.call(person, OPERATIONS.removeMailReader, repeatable)).result,
      () => "/api/v1/sources",
    );
  },
  async setWriteTarget({ app, person, params, body, repeatable }) {
    const input = body as { on: boolean; expected_version: number };
    const { result } = await app.data.call(person, OPERATIONS.setWriteTarget, {
      ...{ ...repeatable, ...input, id: params.id as string },
    });
    return written(result, () => "/api/v1/sources");
  },
  async unmuteSender({ app, person, params, repeatable }) {
    const { result } = await app.data.call(person, OPERATIONS.unmuteSender, {
      ...{ ...repeatable, id: params.id as string, key: params.key as string },
    });
    return written(result, () => "/api/v1/sources");
  },
  async closeException({ app, person, params, body, repeatable }) {
    const input = body as { expected_version: number; reason: string; note?: string; sender_counts?: boolean };
    const { result } = await app.data.call(person, OPERATIONS.closeException, {
      ...{ ...repeatable, ...input, id: params.id as string },
    });
    return written(result, () => "/api/v1/home");
  },
};
