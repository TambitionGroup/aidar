// Everything that the interface holds about the person. It lives in the memory of the open page only and is never
// stored on the device (PUB-03). The end of the session clears it at once.
import { ask, Failure, type FailureCode, type Issue, type Method, read, type Versioned, write } from "./api.ts";
import { sameContent, throughVisit, type Visit } from "./counts.ts";
import { nextCheck } from "./refresh.ts";
import type { ProviderName } from "./refusal.ts";
import type { Bucket } from "./route.ts";
import type { Attention, Home, Item, MailProvider, Session } from "./types.ts";

/** A copy of Today with the time of the device at which it arrived. */
export type Copy = { home: Home; etag: string | null; receivedAt: number };
export type List = { rows: Item[]; last: Attention };
export type Slot<Value> = { value?: Value; failure?: FailureCode; loading?: boolean };
/** One question to the service: an address, or an address with a body. */
export type Question = { path: string; body?: object | undefined };
export const keyOf = ({ path, body }: Question): string => (body ? `${path} ${JSON.stringify(body)}` : path);
export type Sent<Value> =
  { value: Value } | { failure: FailureCode; current: Record<string, unknown>; issues: Issue[] };
/** A press on a mail button that left no request in the service. Only its answer says why, so it is kept for the page. */
export type Refusal = { provider: MailProvider; reason: string; at: string };
export type State = {
  phase: "starting" | "in" | "out";
  /** Why the page is signed out, when it was signed in before. */
  ended: boolean;
  /** The person signed out here or in another tab: the providers where this browser may still be signed in. */
  left: ProviderName[] | null;
  session: Session | null;
  copy: Copy | null;
  /** A newer copy with other content. It waits, so that nothing moves under the finger (UX 03.5). */
  newer: Copy | null;
  online: boolean;
  failure: FailureCode | null;
  checking: boolean;
  /** The time of a count that replaced the one the person had opened. */
  recounted: string | null;
  refusal: Refusal | null;
  lists: Partial<Record<Bucket, Slot<List>>>;
  /** The answers to the questions of the open screens, each by its question. */
  answers: Record<string, Slot<unknown>>;
};
const EMPTY: State = {
  ...{
    phase: "starting",
    ended: false,
    left: null,
    session: null,
    copy: null,
    newer: null,
    online: true,
    failure: null,
  },
  ...{ checking: false, recounted: null, refusal: null, lists: {}, answers: {} },
};

const ACCOUNT = "aidar.account"; // an opaque reference in the storage of this tab
/** The person asked for another account. It stays in this tab until the next sign-in, also while it is at the provider. */
const ANOTHER = "aidar.another";
const codeOf = (error: unknown): FailureCode => (error instanceof Failure ? error.code : "UNAVAILABLE");

/** So long away from Aidar, and the next look at it is a new visit. */
const AWAY = 30 * 60_000;
/** The last visit is kept for each class of device. */
const deviceClass = () => {
  if (!matchMedia("(pointer: coarse)").matches) return "desktop";
  return Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet";
};
const homePath = () => `/api/v1/home?device_class=${deviceClass()}`;

/** The request may have arrived, or a copy may still be right. */
export const isUnsure = (code: FailureCode): boolean => code === "OFFLINE" || code === "UNAVAILABLE";

export function createStore(onOtherPerson: () => void) {
  let state = EMPTY;
  let person = 0; // rises when the memory is cleared, so that a late answer for the earlier person is dropped
  let checkedAt = 0;
  let visit: Visit | null = null;
  let told = false; // the service has been told of this visit, or is being told
  let hiddenAt: number | null = null;
  let anew = false; // a new visit has begun, and no copy of it is there yet
  let interactedAt = Date.now();
  const unsure = new Map<string, string>(); // the keys of the changes whose outcome is not known
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const tabs = "BroadcastChannel" in globalThis ? new BroadcastChannel("aidar") : null;

  const set = (change: Partial<State>) => {
    state = { ...state, ...change };
    for (const listener of listeners) listener();
    schedule();
  };
  const clear = (ended: boolean) => {
    person += 1;
    unsure.clear();
    visit = null;
    told = false;
    set({ ...EMPTY, phase: "out", ended });
  };
  /** Runs a read for the present person. Null when that person is gone in the meantime. */
  async function forPerson<Value>(work: () => Promise<Value>): Promise<{ value: Value } | null> {
    const asked = person;
    try {
      const value = await work();
      if (asked !== person) return null;
      if (!state.online) set({ online: true });
      return { value };
    } catch (error) {
      if (asked !== person) return null;
      const code = codeOf(error);
      if (code === "UNAUTHENTICATED") {
        clear(state.phase === "in");
        return null;
      }
      set({ online: code !== "OFFLINE" });
      throw error;
    }
  }

  const validUntil = ({ home, receivedAt }: Copy): number | null =>
    home.valid_until === null ? null : receivedAt + Date.parse(home.valid_until) - Date.parse(home.as_of);
  const expired = (copy: Copy) => (validUntil(copy) ?? Number.POSITIVE_INFINITY) <= Date.now();

  function schedule() {
    clearTimeout(timer);
    if (state.phase !== "in" || !state.copy || state.checking) return;
    const visible = document.visibilityState === "visible";
    const at = nextCheck({ visible, checkedAt, interactedAt, validUntil: validUntil(state.copy) }, Date.now());
    if (at !== null) timer = setTimeout(() => check(false), Math.max(1000, at - Date.now()));
  }

  let running = Promise.resolve();
  const check = (now: boolean): Promise<void> => {
    if (!state.checking) running = checkNow(now);
    return running;
  };
  const show = (copy: Copy) => set({ copy, newer: null, lists: {} });
  /** Asks for Today again. With `now` a new copy replaces the shown one, otherwise it waits for the person. */
  async function checkNow(now: boolean): Promise<void> {
    set({ checking: true });
    try {
      const held = state.newer ?? state.copy;
      // The list of the last visit is not the one of the new visit, also when nothing else has changed.
      const answer = await forPerson(() => read(homePath(), anew ? null : held?.etag));
      if (!answer) return;
      checkedAt = Date.now();
      const begins = anew;
      if (begins) [visit, told, anew] = [null, false, false];
      const copy = answer.value
        ? { home: throughVisit(answer.value.body as Home, visit), etag: answer.value.etag, receivedAt: checkedAt }
        : held;
      set({ failure: null });
      if (!copy) return;
      if (now || begins || !state.copy || expired(state.copy)) show(copy);
      else if (copy !== state.copy) sameContent(copy.home, state.copy.home) ? show(copy) : set({ newer: copy });
    } catch (error) {
      checkedAt = Date.now();
      set({ failure: codeOf(error) });
    } finally {
      set({ checking: false });
    }
  }

  async function start(): Promise<void> {
    set({ failure: null });
    try {
      const answer = await forPerson(() => Promise.all([read("/api/v1/session"), read(homePath())]));
      const [session, home] = answer?.value ?? [];
      if (!session || !home) return;
      checkedAt = Date.now();
      const own = (session.body as { data: Session }).data;
      const before = sessionStorage.getItem(ACCOUNT);
      sessionStorage.setItem(ACCOUNT, own.account_id);
      sessionStorage.removeItem(ANOTHER);
      if (before && before !== own.account_id) onOtherPerson();
      const copy = { home: home.body as Home, etag: home.etag, receivedAt: checkedAt };
      set({ phase: "in", ended: false, session: own, copy });
      tabs?.postMessage(own.account_id);
    } catch (error) {
      set({ failure: codeOf(error) });
    }
  }

  const setList = (bucket: Bucket, slot: Slot<List>) => set({ lists: { ...state.lists, [bucket]: slot } });
  /** The set behind one count, for the snapshot that is on the screen, or its next page. */
  async function openList(bucket: Bucket, more = false, again = false): Promise<void> {
    const { copy } = state;
    const slot = state.lists[bucket];
    if (!copy || slot?.loading || (slot?.value && !more)) return;
    const known = more ? slot?.value : undefined;
    setList(bucket, { ...slot, loading: true });
    try {
      const query = new URLSearchParams({ snapshot: copy.home.snapshot ?? "", bucket });
      if (known?.last.next_cursor) query.set("cursor", known.last.next_cursor);
      const answer = await forPerson(() => read(`/api/v1/attention?${query}`));
      if (!answer?.value || state.copy !== copy) return;
      const last = answer.value.body as Attention;
      setList(bucket, { value: { rows: [...(known?.rows ?? []), ...last.data.rows], last } });
    } catch (error) {
      const code = codeOf(error);
      if (state.copy !== copy) return;
      if (code !== "STALE_CURSOR" || again) return setList(bucket, { ...slot, loading: false, failure: code });
      // The data changed. The list and Today are counted again together, and the person is told.
      setList(bucket, {});
      if (state.newer) show(state.newer);
      await check(true);
      if (state.copy) set({ recounted: state.copy.home.as_of });
      await openList(bucket, false, true);
    }
  }

  async function open(question: Question): Promise<void> {
    const key = keyOf(question);
    const put = (slot: Slot<unknown>) => set({ answers: { ...state.answers, [key]: slot } });
    const { value } = state.answers[key] ?? {};
    put({ ...(value !== undefined && { value }), loading: true });
    const { path, body } = question;
    try {
      const answer = await forPerson(() => (body ? ask(path, body) : read(path)));
      if (answer?.value) put({ value: answer.value.body });
    } catch (error) {
      const failure = codeOf(error);
      // What the person may no longer see leaves the screen at once. A temporary failure keeps the copy.
      const kept = value !== undefined && isUnsure(failure);
      put({ failure, ...(kept && { value }) });
    }
  }

  /**
   * Sends one change. The same change after a lost answer goes with the same key, so that it counts once. With `renew`
   * it has a key of its own each time: the service itself finds what is open, and an old key would answer with the past.
   */
  async function change<Value>(
    path: string,
    body?: object,
    way?: Method | Versioned,
    renew = false,
  ): Promise<Sent<Value> | null> {
    const name = renew ? crypto.randomUUID() : `${JSON.stringify(way)} ${keyOf({ path, body })}`;
    const key = unsure.get(name) ?? crypto.randomUUID();
    try {
      unsure.set(name, key);
      const answer = await forPerson(() => write(path, body, key, way));
      if (!answer?.value) return null;
      unsure.delete(name);
      return { value: answer.value.body as Value };
    } catch (error) {
      const failure = codeOf(error);
      if (renew || !isUnsure(failure)) unsure.delete(name);
      const { current, issues } = error instanceof Failure ? error : { current: {}, issues: [] };
      return { failure, current, issues };
    }
  }

  /** Asks one question that no screen holds. */
  async function look<Value>({ path, body = {} }: Question): Promise<Sent<Value> | null> {
    try {
      const answer = await forPerson(() => ask(path, body));
      return answer?.value ? { value: (answer.value.body as { data: Value }).data } : null;
    } catch (error) {
      const { current, issues } = error instanceof Failure ? error : { current: {}, issues: [] };
      return { failure: codeOf(error), current, issues };
    }
  }

  /** Sends one change and then reads again what the screen shows. Null: the screen shows no answer of the service. */
  async function send<Value>(
    path: string,
    body: object | undefined,
    shown: Question | null,
    way?: Method | Versioned,
    renew = false,
  ): Promise<Sent<Value> | null> {
    const answer = await change<{ data: Value }>(path, body, way, renew);
    if (!answer) return null;
    if ("failure" in answer && isUnsure(answer.failure)) {
      // After a lost answer the service says itself whether the change arrived.
      if (shown) await open(shown);
      return answer;
    }
    // Every other answer may rest on what was just changed. A refusal says that the shown copy is no longer right.
    const shownKey = shown ? keyOf(shown) : "";
    const { [shownKey]: own } = state.answers;
    set({ answers: own ? { [shownKey]: own } : {} });
    if (shown) await open(shown);
    void running.then(() => check(true));
    return "failure" in answer ? answer : { value: answer.value.data };
  }

  /** Today is on the screen: the service keeps it as the last visit, once for each visit. */
  async function see(): Promise<void> {
    const { copy } = state;
    const { changes } = copy?.home.data ?? {};
    if (told || anew || !changes || !copy?.home.snapshot || !state.online) return;
    if (document.visibilityState !== "visible") return;
    const own: Visit = { at: null, changes };
    [visit, told] = [own, true];
    const body = { device_class: deviceClass(), last_seen: copy.home.snapshot };
    const sent = await change<{ data: { last_visit_at: string } }>("/api/v1/settings", body, "PATCH", true);
    if (visit !== own) return;
    // Without an answer it may still have arrived: the list stays held, and the next copy of Today tells it again.
    if (sent && "value" in sent) visit = { ...own, at: sent.value.data.last_visit_at };
    else told = false;
  }

  /** The present moment in the clock of the service, as the last copy told it. */
  const serviceTime = () => {
    const { copy } = state;
    const passed = copy ? Date.now() - copy.receivedAt : 0;
    return new Date(copy ? Date.parse(copy.home.as_of) + passed : Date.now()).toISOString();
  };
  /** Asks once for a reading of mail. False when nothing was started, null when the person is gone. */
  async function readMail(provider: MailProvider): Promise<boolean | null> {
    set({ refusal: null });
    const at = serviceTime();
    const sent = await change<{ data: { state: string } }>("/api/v1/mail-reads", { provider }, "POST", true);
    if (!sent) return null;
    if ("failure" in sent) {
      const reason = isUnsure(sent.failure) ? "unsure" : (sent.issues[0]?.reason ?? sent.failure);
      set({ refusal: { provider, reason, at } });
    }
    await running;
    await check(true);
    return "value" in sent && sent.value.data.state !== "not_started";
  }

  /**
   * Ends the session of this browser, whoever holds it. With `another` the next sign-in asks which account. With `say`
   * the sign-in page tells the person that the account of the provider may still be signed in.
   */
  async function signOut({ another = false, say = false } = {}): Promise<boolean> {
    const left = say ? (state.session?.sign_in_with ?? []) : null;
    try {
      await write("/api/v1/session/logout");
    } catch (error) {
      if (codeOf(error) !== "UNAUTHENTICATED") return false;
    }
    sessionStorage.removeItem(ACCOUNT);
    if (another) sessionStorage.setItem(ANOTHER, "1");
    clear(false);
    set({ left });
    tabs?.postMessage(left && { left });
    return true;
  }

  tabs?.addEventListener("message", ({ data }) => {
    if (state.phase !== "in" || data === state.session?.account_id) return;
    const left: ProviderName[] | null = data?.left ?? null;
    clear(left === null);
    if (left) set({ left });
    else if (data !== null) start();
  });
  const resume = () => {
    interactedAt = Date.now();
    if (document.visibilityState !== "visible") {
      hiddenAt ??= Date.now();
      return schedule();
    }
    anew ||= hiddenAt !== null && Date.now() - hiddenAt > AWAY;
    hiddenAt = null;
    if (state.phase === "in") check(true);
  };
  document.addEventListener("visibilitychange", resume);
  addEventListener("pageshow", ({ persisted }) => persisted && resume());
  addEventListener("online", () => (state.phase === "in" ? check(true) : state.phase === "starting" && start()));
  addEventListener("offline", () => set({ online: false }));
  for (const name of ["pointerdown", "keydown"])
    addEventListener(name, () => {
      const idle = Date.now() - interactedAt > 60_000;
      interactedAt = Date.now();
      if (idle) schedule();
    });

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ...{ start, openList, open, look, change, send, readMail, see, signOut },
    wantsAnother: () => sessionStorage.getItem(ANOTHER) !== null,
    refresh: () => check(true),
    showNewer: () => state.newer && show(state.newer),
    forgetRecount: () => state.recounted && set({ recounted: null }),
    forgetRefusal: () => state.refusal && set({ refusal: null }),
    isStale: () => !state.online || (state.copy !== null && expired(state.copy)),
  };
}
export type Store = ReturnType<typeof createStore>;
