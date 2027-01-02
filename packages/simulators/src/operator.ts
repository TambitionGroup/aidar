// A simulated external operator that follows the packs R1, R2 and R10, and a simulated mailbox for it. It takes the time and
// the tools from outside and draws nothing at random, so the same mailbox and the same answers give the same calls. It is
// not evidence about a real AI client, a real mailbox or an unattended run.
import { CONTRACT, type KeyName, PACK_VERSION, ROLES, requestKey } from "@aidar/contracts";
import { readCalendar, SimulatedCalendar } from "./calendar.ts";
import { readTasks, SimulatedTaskList } from "./tasks.ts";

export type SimulatedMessage = {
  ref: string;
  at: string;
  /** What a reader finds in the message: the typed fields of one event, or nothing that Aidar has a kind for. */
  event?: object;
  /** A mark that the message itself carries, and the attachment in which it stands. */
  mark?: { attachment?: string; urgent_mark: object };
  /** The words of the message. They stay with the operator. */
  text?: string;
};
type Read =
  | { state: "signed_out" | "down" | "expired" }
  | { state: "complete" | "slow"; messages: SimulatedMessage[]; position: string | null };

export class SimulatedFolder {
  #messages: SimulatedMessage[] = [];
  #closed = new Set<string>();
  #prefix = "p";
  #first = 1;
  #positions = true;
  #fault: { kind: "down" | "slow"; after: number } | null = null;
  readonly #request: () => boolean;
  constructor(request: () => boolean) {
    this.#request = request;
  }

  /** Puts a message at the end. The provider lists its changes in the order in which they arrived. */
  deliver(message: SimulatedMessage): void {
    this.#messages.push(message);
  }
  unreadable(ref: string, yes: boolean): void {
    this.#closed[yes ? "add" : "delete"](ref);
  }
  /** The next listings fail as a whole, or stop after so many messages. Null: the folder works again. */
  fail(kind: "down" | "slow" | null, after = 0): void {
    this.#fault = kind && { kind, after };
  }
  /** Positions that were handed out are not accepted any more. */
  expirePositions(): void {
    this.#prefix = String.fromCharCode(this.#prefix.charCodeAt(0) + 1);
  }
  withoutPositions(): void {
    this.#positions = false;
  }
  /** The position that the folder has now, for a source that Aidar knows already. */
  startAt(position: string): void {
    const [prefix = "p", number = "0"] = position.split("-");
    this.#prefix = prefix;
    this.#first = Number(number) + 1;
  }

  list(from: { position: string } | { since: string }, until: string): Read {
    if (!this.#request()) return { state: "signed_out" };
    if (this.#fault?.kind === "down") return { state: "down" };
    const arrived = this.#messages.filter((message) => Date.parse(message.at) <= Date.parse(until));
    let messages = arrived;
    if ("position" in from) {
      const [prefix, number] = from.position.split("-");
      if (prefix !== this.#prefix) return { state: "expired" };
      messages = arrived.slice(Number(number) - this.#first + 1);
    } else messages = arrived.filter((message) => Date.parse(message.at) >= Date.parse(from.since));
    if (this.#fault) return { state: "slow", messages: messages.slice(0, this.#fault.after), position: null };
    const position = this.#positions ? `${this.#prefix}-${this.#first - 1 + arrived.length}` : null;
    return { state: "complete", messages, position };
  }
  /** One message by its reference. Null: it cannot be read, or the provider does not have it any more. */
  message(ref: string): SimulatedMessage | "signed_out" | null {
    if (!this.#request()) return "signed_out";
    return this.#closed.has(ref) ? null : (this.#messages.find((message) => message.ref === ref) ?? null);
  }
}

export type Mailbox = {
  folder(binding: string, folderClass: string): SimulatedFolder;
  calendar(binding: string): SimulatedCalendar;
  tasks(binding: string): SimulatedTaskList;
  signOut(): void;
  /** How many requests reached the provider. */
  reads(): number;
};
export function createMailbox(): Mailbox {
  const folders = new Map<string, SimulatedFolder>();
  const calendars = new Map<string, SimulatedCalendar>();
  const lists = new Map<string, SimulatedTaskList>();
  let [requests, signedIn] = [0, true];
  const request = () => {
    requests++;
    return signedIn;
  };
  return {
    folder(binding, folderClass) {
      const name = `${binding}/${folderClass}`;
      const folder = folders.get(name) ?? new SimulatedFolder(request);
      folders.set(name, folder);
      return folder;
    },
    calendar(binding) {
      const calendar = calendars.get(binding) ?? new SimulatedCalendar(binding, request);
      calendars.set(binding, calendar);
      return calendar;
    },
    tasks(binding) {
      const list = lists.get(binding) ?? new SimulatedTaskList(binding, request);
      lists.set(binding, list);
      return list;
    },
    signOut() {
      signedIn = false;
    },
    reads: () => requests,
  };
}

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
/** Calls one tool of Aidar and returns its structured answer. It throws when no answer arrives. */
export type Tools = (name: string, args: object) => Promise<Any>;
/** What every role needs: the tools of Aidar, the zone of the person and the time. */
export type Desk = { tools: Tools; zone: string; now: () => string };
export type Setting = Desk & { mailbox: Mailbox };
type Outcome = "completed" | "partial" | "held" | "failed";
type Counts = { filed_record: number; open_item: number; event_entry: number; no_action: number };
export type Report = {
  /** Why the run ended before its work, or null. */
  stopped: string | null;
  state: "closed" | "closed_with_gaps" | null;
  missing: { binding: string; folder_class: string; message_ref: string | null }[];
  folders: { source_alias: string; folder_class: string; outcome: Outcome; counts: Counts }[];
  waiting: number;
  /** Answers that a person should know of. */
  problems: string[];
};
export type Notification = { id: string; binding: string; folder_class: string; refs: string[] | null };

export class Stop extends Error {}
const LOST_ACCESS = ["UNAUTHENTICATED", "DENIED", "CAPABILITY_BLOCKED"];
const AT_MOST = 10;
const MAIL = ["inbox", "sent", "junk"];
const SLOTS = { first: 8, last: 22 };
const NOTHING: Counts = { filed_record: 0, open_item: 0, event_entry: 0, no_action: 0 };
const NO_DELIVERY = {
  ...{ requested_at: null, accepted_at: null, delivered_at: null, archived_at: null, verified_at: null },
};

export class Run<Needs extends Desk = Setting> {
  readonly report: Report = { stopped: null, state: null, missing: [], folders: [], waiting: 0, problems: [] };
  date = "";
  hour = "";
  context: Any;
  /** The request that a run of R10 has claimed. Every write names it. */
  request: { read_request_id?: string } = {};
  readonly #role: string;
  readonly setting: Needs;
  constructor(role: string, setting: Needs) {
    this.#role = role;
    this.setting = setting;
    this.#local(setting.zone);
  }
  #local(timeZone: string): void {
    const local = new Intl.DateTimeFormat("sv-SE", {
      ...{ timeZone, hourCycle: "h23", dateStyle: "short", timeStyle: "short" },
    }).format(new Date(this.setting.now()));
    this.date = local.slice(0, 10);
    this.hour = local.slice(11, 13);
  }

  key = (name: KeyName, parts: Record<string, string | number>) => requestKey(name, { role: this.#role, ...parts });

  async start(): Promise<void> {
    const role = ROLES.find((one) => one.id === this.#role);
    const { data } = await this.ask("get_context", {});
    if (data.contract !== CONTRACT) throw new Stop("contract");
    if (data.pack_version !== PACK_VERSION) throw new Stop("pack_version");
    if (!data.writer_roles.includes(role?.function)) throw new Stop("writer_role");
    if (role?.tools.some((tool) => data.capabilities[tool] === "blocked")) throw new Stop("capability");
    this.context = data;
    this.#local(data.zone);
  }
  async ask(name: string, args: object): Promise<Any> {
    return this.#checked(await this.setting.tools(name, args));
  }
  #checked(answer: Any): Any {
    if (LOST_ACCESS.includes(answer.code)) throw new Stop(answer.code);
    if (answer.issues?.some((one: Any) => one.reason === "issue.read_request_ended"))
      throw new Stop("read_request_ended");
    return answer;
  }
  /** The receipt of a key that was used before, or null. */
  async known(request_key: string): Promise<Any> {
    const { code, data } = await this.ask("get_receipt", { lookup: { request_key } });
    return code === "OK" ? { code: data.code, data: { ...data.result, receipt_id: data.receipt_id } } : null;
  }
  /** Writes once. When the answer is lost, the receipt says whether the write arrived. */
  async write(name: string, input: { request_key: string }): Promise<Any> {
    let answer: Any;
    try {
      answer = await this.setting.tools(name, input);
    } catch {
      answer = (await this.known(input.request_key)) ?? (await this.setting.tools(name, input));
    }
    return this.#checked(answer);
  }
  /** Writes once more with the same content when the answer is lost, for a write whose receipt does not hold the answer. */
  async repeat(name: string, input: { request_key: string; [field: string]: unknown }): Promise<Any> {
    return this.#checked(await this.setting.tools(name, input).catch(() => this.setting.tools(name, input)));
  }
  /** Asks for the open request. The same key gives the same answer, so a lost one is simply asked for again. */
  async claim(request_key: string): Promise<Any> {
    const ask = () => this.ask("claim_mail_read", { request_key });
    const { code, data } = await ask().catch((error) => (error instanceof Stop ? Promise.reject(error) : ask()));
    if (!data) throw new Stop(code);
    if (data.read_request_id === null) throw new Stop("no_request");
    this.request = { read_request_id: data.read_request_id };
    return data;
  }
  problem(code: string): void {
    if (!this.report.problems.includes(code)) this.report.problems.push(code);
  }

  /** Submits the mark of a message, always apart from what it states. Null: Aidar does not have it. */
  async mark(
    binding: string,
    { ref, at }: SimulatedMessage,
    { attachment, urgent_mark }: NonNullable<SimulatedMessage["mark"]>,
    revision: number,
  ): Promise<"open_item" | "no_action" | null> {
    const { code } = await this.write("submit_event", {
      ...{ schema: "aidar.event.v1" },
      request_key: this.key("mail_mark", { binding, reference: ref, attachment: attachment ?? "-", revision }),
      source: {
        ...{ binding, message_ref: ref, revision: String(revision), received_at: at },
        ...(attachment && { attachment_ref: attachment }),
      },
      ...{ event: null, urgent_mark, ...this.request },
    } as { request_key: string });
    if (code === "HELD") return "open_item";
    if (["COMMITTED", "REPLAY"].includes(code)) return "no_action";
    this.problem(code);
    return null;
  }
  /** Submits what one message states and reads it back. Null: it is not certain that Aidar has it. */
  async submit(binding: string, message: SimulatedMessage, revision: number): Promise<keyof Counts | null> {
    const marked = message.mark ? await this.mark(binding, message, message.mark, revision) : "no_action";
    if (!message.event || marked === null) return marked;
    const answer = await this.write("submit_event", {
      ...{ schema: "aidar.event.v1" },
      request_key: this.key("mail_event", { binding, reference: message.ref, attachment: "-", revision }),
      source: { binding, message_ref: message.ref, revision: String(revision), received_at: message.at },
      event: message.event,
      ...this.request,
    } as { request_key: string });
    if (answer.code === "HELD") return "open_item";
    if (!["COMMITTED", "REPLAY"].includes(answer.code)) {
      this.problem(answer.code);
      return null;
    }
    const { event_id, row_version } = answer.data;
    const { data } = await this.ask("get_event", { event_id });
    if (data?.event_id === event_id && data.row_version >= row_version) return "event_entry";
    this.problem("READBACK");
    return null;
  }
  async close(kind: string, local_time: string | null, event_ref: string, evidence: object = {}): Promise<void> {
    const answer = await this.write("close_run", {
      ...{ request_key: this.key("closing", { kind, date: this.date, event_ref }) },
      ...{
        run: { kind, local_date: this.date, local_time },
        evidence: { ...NO_DELIVERY, ...evidence },
        ...this.request,
      },
    } as { request_key: string });
    this.closed(answer);
  }
  closed({ code, data }: Any): void {
    if (data?.state) Object.assign(this.report, { state: data.state, missing: data.missing });
    else this.problem(code);
  }
}

export async function guarded(run: Run<Desk>, work: () => Promise<void>): Promise<Report> {
  try {
    await work();
  } catch (error) {
    if (!(error instanceof Stop)) throw error;
    run.report.stopped = error.message;
  }
  return run.report;
}

/** Operator R2: one slot of the Outlook folders, the calendars and the task lists. */
export function runSlot(setting: Setting): Promise<Report> {
  const run = new Run("R2", setting);
  return guarded(run, async () => {
    if (Number(run.hour) < SLOTS.first || Number(run.hour) > SLOTS.last) throw new Stop("outside_slots");
    await run.start();
    const local_time = `${run.hour}:00`;
    if (!run.context.expected_slots.some((slot: Any) => slot.local_time === local_time)) throw new Stop("no_slot");
    const done = await run.known(run.key("closing", { kind: "mail_slot", date: run.date, event_ref: run.hour }));
    if (done) {
      run.closed(done);
      throw new Stop("done");
    }
    const announced = new Set(
      run.context.boundaries.filter((one: Any) => one.open_messages).map((one: Any) => one.binding),
    );
    for (const boundary of run.context.boundaries)
      if (!announced.has(boundary.binding) && MAIL.includes(boundary.folder_class))
        await readFolder(run, boundary, local_time);
    for (const boundary of run.context.boundaries)
      if (boundary.calendar_window) await readCalendar(run, boundary, local_time, Stop);
    for (const boundary of run.context.boundaries)
      if (boundary.folder_class === "tasks") await readTasks(run, boundary, local_time, Stop);
    await run.close("mail_slot", local_time, run.hour);
  });
}

async function readFolder(run: Run, boundary: Any, local_time: string): Promise<void> {
  const { binding, source_alias, folder_class, position, verified_through, start_from } = boundary;
  const request_key = run.key("slot_coverage", {
    ...{ binding, folder_class, policy: run.context.policy_digest, date: run.date, hour: run.hour },
  });
  if (await run.known(request_key)) return;

  const folder = run.setting.mailbox.folder(binding, folder_class);
  const read_at = run.setting.now();
  const start = verified_through ?? start_from ?? read_at;
  let start_position: string | null = position;
  let read: Read = position ? folder.list({ position }, read_at) : { state: "expired" };
  if (read.state === "expired") {
    start_position = null;
    read = folder.list({ since: start }, read_at);
  }
  if (read.state === "signed_out") throw new Stop("signed_out");

  const counts = { ...NOTHING };
  let outcome: Outcome = read.state === "complete" ? "completed" : "partial";
  if (read.state === "down") outcome = "failed";
  for (const { ref } of "messages" in read ? read.messages : []) {
    const message = folder.message(ref);
    if (message === "signed_out") throw new Stop("signed_out");
    const counted = message && (await run.submit(binding, message, 1));
    if (counted) counts[counted]++;
    else outcome = "partial";
  }
  const answer = await run.write("report_coverage", {
    ...{ request_key, source_alias, folder_class, trigger: { slot: { local_date: run.date, local_time } }, read_at },
    interval: outcome === "failed" ? null : { start, end: read_at },
    report: {
      ...{ mode: "range", start_position, read_started_at: read_at },
      end_position: outcome === "completed" && "position" in read ? read.position : null,
    },
    ...{ counts, outcome },
  } as { request_key: string });
  if (!["COMMITTED", "REPLAY"].includes(answer.code)) run.problem(answer.code);
  run.report.folders.push({ source_alias, folder_class, outcome, counts });
}

/** Operator R1: one notification of a source that announces its messages. */
export function runEvent(setting: Setting, notification: Notification): Promise<Report> {
  const run = new Run("R1", setting);
  return guarded(run, async () => {
    await run.start();
    const sources = run.context.boundaries.filter((one: Any) => one.open_messages);
    const { binding, folder_class, refs, id } = notification;
    const again = await readOpen(run, sources, id);
    for (const source of sources.filter((one: Any) => one.open_triggers > 0))
      await readTriggers(run, source, id, again);

    const source = sources.find((one: Any) => one.binding === binding && one.folder_class === folder_class);
    if (!source) throw new Stop("unknown_source");
    for (const ref of refs ?? [null]) if ((await readMessage(run, source, ref, 1, id)) === false) run.report.waiting++;
    await run.close("mail_event", null, id);
  });
}

/** Reads the messages again that are open, those first that wait longest. Returns their names. */
async function readOpen(run: Run, sources: Any[], id: string): Promise<Set<string>> {
  for (const { open_messages } of sources) run.report.waiting += open_messages.total;
  const open = sources
    .flatMap((source: Any) => source.open_messages.messages.map((message: Any) => ({ source, ...message })))
    .sort((x: Any, y: Any) => Date.parse(x.last_attempt_at) - Date.parse(y.last_attempt_at))
    .slice(0, AT_MOST);
  for (const { source, message_ref, next_attempt } of open)
    if (await readMessage(run, source, message_ref, next_attempt, id)) run.report.waiting--;
  return new Set(open.map(({ source, message_ref }) => `${source.binding}/${message_ref}`));
}

/** Reads the one range from the stored position, which holds every notification that named no message. */
async function readTriggers(run: Run, source: Any, id: string, again: Set<string>): Promise<void> {
  const { binding, folder_class, position, verified_through, start_from } = source;
  run.report.waiting += source.open_triggers;
  if (position === null) return;
  // A range that was read to its end is not read again. After any other outcome it is a further attempt.
  let [attempt, request_key, before]: [number, string, Any] = [0, "", null];
  do {
    request_key = run.key("event_range", { binding, folder_class, reference: id, attempt: ++attempt });
    before = await run.known(request_key);
  } while (before && before.data.last_outcome !== "completed");
  if (before) return;
  const read_at = run.setting.now();
  const list = listNew(run, { ...source, start_from: verified_through ?? start_from }, read_at, again);
  if (list.start_position === null) return; // no sweep by time
  const trigger = { event_ref: id };
  if (await readRange(run, list, list.messages, { read_at, last: read_at, request_key, trigger }))
    run.report.waiting -= source.open_triggers;
}

/** Reads one message and reports it. Null: this attempt was reported before. */
async function readMessage(run: Run, source: Any, message_ref: string | null, attempt: number, id: string) {
  const { binding, source_alias, folder_class } = source;
  const request_key = run.key("event_coverage", { binding, folder_class, reference: message_ref ?? id, attempt });
  if (await run.known(request_key)) return null;
  const counts = { ...NOTHING };
  let outcome: Outcome = "held";
  if (message_ref !== null) {
    const message = run.setting.mailbox.folder(binding, folder_class).message(message_ref);
    if (message === "signed_out") throw new Stop("signed_out");
    const counted = message && (await run.submit(binding, message, attempt));
    if (counted) counts[counted]++;
    outcome = counted ? "completed" : "failed";
  }
  const report = message_ref === null ? { trigger_ref: id } : { message_ref, attempt };
  const answer = await run.write("report_coverage", {
    ...{ request_key, source_alias, folder_class, trigger: { event_ref: id }, read_at: run.setting.now() },
    ...{ interval: null, report: { mode: "message", ...report }, counts, outcome, ...run.request },
  } as { request_key: string });
  if (!["COMMITTED", "REPLAY"].includes(answer.code)) run.problem(answer.code);
  return outcome === "completed";
}

type Listed = { folder: Any; read: Read; start_position: string | null; messages: SimulatedMessage[] };
/** What is new in a folder that a request names, from its position or by time. What was read on its own is left out. */
function listNew(run: Run, folder: Any, until: string, again: Set<string>): Listed {
  const box = run.setting.mailbox.folder(folder.binding, folder.folder_class);
  let start_position: string | null = folder.position;
  let read: Read = start_position ? box.list({ position: start_position }, until) : { state: "expired" };
  if (read.state === "expired") {
    start_position = null;
    read = box.list({ since: folder.start_from }, until);
  }
  if (read.state === "signed_out") throw new Stop("signed_out");
  const messages = "messages" in read ? read.messages.filter(({ ref }) => !again.has(`${folder.binding}/${ref}`)) : [];
  return { folder, read, start_position, messages };
}

/** Operator R10: one reading because the person has pressed a button. run_id is the random value of this run. */
export function runReading(setting: Setting, run_id: string): Promise<Report> {
  const run = new Run("R10", setting);
  return guarded(run, async () => {
    await run.start();
    const { read_request_id, folders, max_messages } = await run.claim(run_id);
    const open = folders.filter((one: Any) => one.open_messages);
    const again = await readOpen(run, open, read_request_id);

    // All folders together, the oldest first. What is left begins at the same time in each of them.
    const read_at = setting.now();
    const lists: Listed[] = folders.map((folder: Any) => listNew(run, folder, read_at, again));
    const all = lists.flatMap((list) => list.messages.map((message) => ({ list, message })));
    const taken = all
      .sort((x, y) => Date.parse(x.message.at) - Date.parse(y.message.at))
      .slice(0, max_messages - again.size);
    const last = taken.at(-1)?.message.at ?? read_at;
    for (const list of lists) {
      const messages = taken.filter((one) => one.list === list).map((one) => one.message);
      const { binding, folder_class } = list.folder;
      const request_key = run.key("reading_coverage", { request: read_request_id, binding, folder_class });
      await readRange(run, list, messages, {
        ...{ read_at, last, request_key },
        trigger: { event_ref: read_request_id },
      });
    }
    await run.close("mail_request", null, read_request_id);
  });
}

async function readRange(
  run: Run,
  { folder, read, start_position, messages: all }: Listed,
  messages: SimulatedMessage[],
  { read_at, last, ...named }: { read_at: string; last: string; request_key: string; trigger: object },
): Promise<boolean> {
  const { binding, source_alias, folder_class, start_from } = folder;
  const counts = { ...NOTHING };
  let outcome: Outcome = read.state === "complete" ? "completed" : "partial";
  if (read.state === "down") outcome = "failed";
  for (const { ref } of messages) {
    const message = run.setting.mailbox.folder(binding, folder_class).message(ref);
    if (message === "signed_out") throw new Stop("signed_out");
    const counted = message && (await run.submit(binding, message, 1));
    if (counted) counts[counted]++;
    else outcome = "partial";
  }
  const more_left = messages.length < all.length;
  const answer = await run.write("report_coverage", {
    ...{ ...named, source_alias, folder_class, read_at },
    interval: outcome === "failed" ? null : { start: start_from, end: more_left ? last : read_at },
    report: {
      ...{ mode: "range", start_position, read_started_at: read_at },
      end_position: outcome === "completed" && !more_left && "position" in read ? read.position : null,
    },
    ...{ counts, outcome, ...(more_left && { more_left }), ...run.request },
  } as { request_key: string });
  if (!["COMMITTED", "REPLAY"].includes(answer.code)) run.problem(answer.code);
  run.report.folders.push({ source_alias, folder_class, outcome, counts });
  return outcome === "completed";
}
