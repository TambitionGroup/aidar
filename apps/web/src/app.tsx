import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { applyLook, KEYS, keep, keepLook, kept, type Look, readLook } from "./appearance.ts";
import { Mark } from "./icons.tsx";
import { bestLocale, type Locale } from "./locale.ts";
import { type App, AppContext, Header, Outside, useApp, Waiting } from "./parts.tsx";
import { isRefusal, type Refused } from "./refusal.ts";
import type { Bucket } from "./route.ts";
import { parseRoute, type Route } from "./route.ts";
import { scrollOf, usePlace } from "./router.ts";
import { ActivityScreen } from "./screens/activity.tsx";
import { AgendaScreen } from "./screens/agenda.tsx";
import { AtOnce } from "./screens/at-once.tsx";
import { BriefScreen } from "./screens/brief.tsx";
import { ClaimsScreen } from "./screens/claims.tsx";
import { Connect, NotTrusted } from "./screens/connect.tsx";
import { HistoryScreen } from "./screens/history.tsx";
import { InboxScreen } from "./screens/inbox.tsx";
import { FileScreen } from "./screens/inbox-file.tsx";
import { ItemScreen } from "./screens/item.tsx";
import { List } from "./screens/list.tsx";
import { LogScreen } from "./screens/log.tsx";
import { MailRead, MailSetup } from "./screens/mail.tsx";
import { HubPage, LaterPage, Menu, ServicePage } from "./screens/menu.tsx";
import { NotListed } from "./screens/not-listed.tsx";
import { NotFound, Original, Sources } from "./screens/plain.tsx";
import { ProposalScreen } from "./screens/proposal.tsx";
import { ProposalsScreen } from "./screens/proposals.tsx";
import { RecordScreen } from "./screens/record.tsx";
import { Settings } from "./screens/settings.tsx";
import { SignIn } from "./screens/sign-in.tsx";
import { SignInEnds } from "./screens/sign-in-ends.tsx";
import { TaskScreen } from "./screens/task.tsx";
import { TasksScreen } from "./screens/tasks.tsx";
import { Today } from "./screens/today.tsx";
import { WikiScreen } from "./screens/wiki.tsx";
import type { Copy, Store } from "./store.ts";
import { createText } from "./text.ts";
import type { Uploads } from "./upload.ts";

/** Before the first answer: loading, or no connection and no copy (UX 03.5). No number is shown, also no zero. */
function Opening() {
  const { store, state, text } = useApp();
  const { t } = text;
  return (
    <>
      <Header>
        <div className="header-row">
          <Mark />
          <div className="header-title">
            <h1 tabIndex={-1}>Aidar</h1>
            <p>{t("tagline")}</p>
          </div>
        </div>
      </Header>
      <main id="content" className="bare">
        <Waiting failure={state.failure} retry={store.start} />
        {state.failure && (
          <div className="actions">
            <Outside className="button" href="https://chatgpt.com/">
              ChatGPT
            </Outside>
            <Outside className="button" href="https://claude.ai/">
              Claude
            </Outside>
          </div>
        )}
      </main>
    </>
  );
}

function Routed({ route, copy, from }: { route: Route; copy: Copy; from: Bucket | null }) {
  switch (route.screen) {
    case "today":
      return <Today copy={copy} />;
    case "attention":
      return <List copy={copy} bucket={route.bucket} />;
    case "agenda":
      return <AgendaScreen days={route.days} />;
    case "item":
      return <ItemScreen copy={copy} id={route.id} evidence={route.evidence} from={from} />;
    case "brief":
      return <BriefScreen id={route.id} />;
    case "claims":
      return <ClaimsScreen key={route.id} by={route.by} id={route.id} />;
    case "wiki":
      return <WikiScreen id={route.id} />;
    case "history":
      return <HistoryScreen {...route} />;
    case "sources":
      return <Sources copy={copy} />;
    case "menu":
      return <Menu copy={copy} />;
    case "settings":
      return <Settings copy={copy} />;
    case "signInEnds":
      return <SignInEnds copy={copy} />;
    case "activity":
      return <ActivityScreen group={route.group} until={route.until} />;
    case "tasks":
      return <TasksScreen group={route.group} />;
    case "proposals":
      return <ProposalsScreen group={route.group} />;
    case "proposal":
      return <ProposalScreen key={route.id} id={route.id} />;
    case "record":
      return <RecordScreen key={route.id} kind={route.kind} id={route.id} />;
    case "inbox":
      return <InboxScreen group={route.group} />;
    case "file":
      return <FileScreen key={route.id} id={route.id} />;
    case "task":
      return <TaskScreen key={route.id} id={route.id} />;
    case "log":
      return <LogScreen key={route.date} date={route.date} kind={route.kind} />;
    case "mailRead":
      return <MailRead copy={copy} />;
    case "mailSetup":
      return <MailSetup copy={copy} />;
    case "atOnce":
      return <AtOnce />;
    case "connect":
      return route.request ? <Connect key={route.request} request={route.request} /> : <NotTrusted />;
    case "hub":
      return <HubPage key={route.hub} hub={route.hub} />;
    case "service":
      return <ServicePage number={route.number} />;
    case "original":
      return <Original reason={route.reason} />;
    case "later":
      return <LaterPage surface={route.surface} />;
    case "notFound":
      return <NotFound />;
  }
}

/** The screen without the parts that change in place: a filter, the sheet over a record or the days of a question. */
const screenOf = (route: Route) => {
  const { screen, ...which } = route;
  if ("id" in which) return `${screen} ${which.id}`;
  if (screen === "tasks" || screen === "agenda" || screen === "inbox") return screen;
  if (route.screen === "log") return `log ${route.date}`;
  return screen === "attention" || screen === "original" ? screen : `${screen} ${Object.values(which).join()}`;
};

/** `sent`: the service has just refused this account, whoever was signed in here before. */
type AppProps = { store: Store; uploads: Uploads; sent: Refused | null };
export function AidarApp({ store, uploads, sent }: AppProps) {
  const state = useSyncExternalStore(store.subscribe, store.get);
  const { href, place: at } = usePlace();
  const address = useMemo(() => new URL(href), [href]);
  const route = useMemo(() => parseRoute(address), [address]);
  const [chosen, setChosen] = useState(() => kept(KEYS.language));
  const [look, setLook] = useState(readLook);
  const [unsaved, setUnsaved] = useState(0);
  /** Shows a choice only when the device kept it, so that the next start looks the same. */
  const settle = (saved: boolean, show: () => void) => {
    setUnsaved(saved ? 0 : unsaved + 1);
    if (saved) show();
  };
  const locale = bestLocale(chosen, state.session?.locale ?? null, navigator.languages);
  const { header } = state.copy?.home.data ?? {};
  const zone = header?.zone ?? "UTC";
  const text = useMemo(() => createText(locale, zone), [locale, zone]);
  const app: App = {
    ...{ store, uploads, state, text, place: { today: header?.local_date ?? "", zone, locale } },
    ...{ look, unsaved },
    chooseLocale: (next: Locale) => settle(keep(KEYS.language, next), () => setChosen(next)),
    chooseLook: (change: Partial<Look>) => {
      const next = { ...look, ...change };
      settle(keepLook(next), () => setLook(next));
    },
  };

  useLayoutEffect(() => applyLook(look), [look]);
  useEffect(() => {
    // Another tab of this device made a choice. A null key means that everything was cleared.
    const follow = ({ key }: StorageEvent) => {
      if (key !== null && !Object.values<string>(KEYS).includes(key)) return;
      setLook(readLook());
      setChosen(kept(KEYS.language));
    };
    addEventListener("storage", follow);
    return () => removeEventListener("storage", follow);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "en" ? "en" : "zh-Hans";
  }, [locale]);

  const [refused, setRefused] = useState(sent);
  const notListed = refused !== null || (state.phase === "out" && isRefusal(address.searchParams));

  const signedIn = state.phase === "in";
  const screen = notListed ? "not listed" : signedIn ? screenOf(route) : state.phase;
  // The place is restored before the page is painted, so that Back shows no jump.
  useLayoutEffect(() => {
    scrollTo(0, scrollOf(at.key));
  }, [at.key]);
  useEffect(() => {
    if (route.screen !== "attention") store.forgetRecount();
    if (route.screen !== "mailRead") store.forgetRefusal();
  }, [store, route.screen]);
  useEffect(() => {
    // A new screen is announced by its heading. A person who reads by touch sees no change.
    if (screen) document.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  }, [screen]);

  return (
    <AppContext value={app}>
      <a className="skip" href="#content">
        {text.t("skip")}
      </a>
      <div className="status-band" />
      {notListed ? (
        <NotListed refused={refused} leave={() => setRefused(null)} />
      ) : route.screen === "connect" && !route.request ? (
        <NotTrusted />
      ) : state.phase === "out" ? (
        <SignIn address={address} />
      ) : signedIn && state.copy ? (
        <Routed route={route} copy={state.copy} from={at.from} />
      ) : (
        <Opening />
      )}
    </AppContext>
  );
}
