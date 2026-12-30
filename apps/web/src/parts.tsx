// The pieces that every screen is made of.
import { type AnchorHTMLAttributes, createContext, type MouseEvent, type ReactNode, use, useEffect } from "react";
import type { Place } from "./format.ts";
import { Arches, Icon, type IconName } from "./icons.tsx";
import type { Locale } from "./locale.ts";
import type { Bucket } from "./route.ts";
import { goBack, navigate } from "./router.ts";
import { keyOf, type Question, type Slot, type State, type Store } from "./store.ts";
import type { Text, TextKey } from "./text.ts";

export type App = {
  store: Store;
  state: State;
  text: Text;
  place: Place;
  chooseLocale: (locale: Locale) => void;
};
export const AppContext = createContext<App | null>(null);
export function useApp(): App {
  const app = use(AppContext);
  if (!app) throw new Error("used outside of the app");
  return app;
}

export type Asked<Value> = Slot<Value> & { question: Question; again: () => void };
/** Asks when the screen opens or the question changes. Null asks nothing. */
export function useAnswer<Value>(question: Question | null): Asked<Value> {
  const { store, state } = useApp();
  const key = question && keyOf(question);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the question.
  useEffect(() => {
    if (question) store.open(question);
  }, [store, key]);
  const slot = (key === null ? {} : state.answers[key]) as Slot<Value> | undefined;
  return { ...slot, question: question ?? { path: "" }, again: () => question && store.open(question) };
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; from?: Bucket | null; replace?: boolean };
/** A link inside Aidar. A click with a modifier key still opens a tab of the browser. */
export function Link({ to, from = null, replace = false, ...rest }: LinkProps) {
  const open = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to, { from, replace });
  };
  return <a href={to} onClick={open} {...rest} />;
}
/** A page of a provider. It opens beside Aidar and learns nothing about the page it was opened from. */
export const Outside = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => (
  <a target="_blank" rel="noopener noreferrer" {...props} />
);

export type Tone =
  | "overdue"
  | "due"
  | "waiting"
  | "approval"
  | "pending"
  | "ok"
  | "suggestion"
  | "unknown"
  | "stale"
  | "partial"
  | "failed"
  | "plain";
const TONE_ICON: Record<Tone, IconName | null> = {
  ...{ overdue: "overdue", due: "clock", waiting: "waiting", approval: "approval", pending: "pending", ok: "check" },
  ...{ suggestion: "suggestion", unknown: "unknown", stale: "stale", partial: "partial", failed: "failed" },
  plain: null,
};
const STATUS_TONE: Record<string, Tone> = {
  ...{ overdue: "overdue", due_today: "due", failed: "failed", approval_needed: "approval", waiting: "waiting" },
  ...{ pending: "pending", reminder: "plain", planned: "plain", open: "plain" },
};
export const toneOf = (status: string): Tone => STATUS_TONE[status] ?? "plain";
export const iconOf = (tone: Tone): IconName | null => TONE_ICON[tone];

/** A state in words with a shape of its own, never in colour alone (VIS-05). */
export function Chip({ tone, children, bare = false }: { tone: Tone; children: ReactNode; bare?: boolean }) {
  const icon = TONE_ICON[tone];
  return (
    <span className={`chip tone-${tone}${bare ? " chip-bare" : ""}`}>
      {icon && <Icon name={icon} size={14} />}
      <span>{children}</span>
    </span>
  );
}

export function Panel({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {aside && <div className="panel-aside">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

type Column = { head: string; width: number; right?: boolean };
type Row = { id: string; cells: ReactNode[] };
type TableProps = { label: string; columns: Column[]; rows: Row[]; foot?: ReactNode[] };
export function Table({ label, columns, rows, foot }: TableProps) {
  const side = (at: number) => (columns[at]?.right ? "right" : undefined);
  return (
    <table className="table" aria-label={label}>
      <thead>
        <tr>
          {columns.map(({ head, width }, at) => (
            <th key={head} scope="col" className={side(at)} style={{ width: `${width}%` }}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, cells }) => (
          <tr key={id}>
            {cells.map((cell, at) =>
              at === 0 ? (
                <th key={columns[at]?.head} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={columns[at]?.head} className={side(at)}>
                  {cell}
                </td>
              ),
            )}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr>
            {foot.map((cell, at) =>
              at === 0 ? (
                <th key={columns[at]?.head} scope="row">
                  {cell}
                </th>
              ) : (
                <td key={columns[at]?.head} className={side(at)}>
                  {cell}
                </td>
              ),
            )}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

export const Note = ({ children, icon = "clock" }: { children: ReactNode; icon?: IconName }) => (
  <p className="note">
    <Icon name={icon} size={12} />
    <span>{children}</span>
  </p>
);

/** The header of every screen but Today. */
export function SubHeader({ title, sub, back = "/" }: { title: string; sub?: ReactNode; back?: string }) {
  const { t } = useApp().text;
  return (
    <header className="header">
      <Arches />
      <div className="header-row">
        <button type="button" className="round" aria-label={t("back")} onClick={() => goBack(back)}>
          <Icon name="back" size={22} />
        </button>
        <div className="header-title">
          <h1 tabIndex={-1}>{title}</h1>
          {sub && <p>{sub}</p>}
        </div>
        <Link to="/search" className="round" aria-label={t("search_all")}>
          <Icon name="search" size={20} />
        </Link>
      </div>
    </header>
  );
}

const TABS: { to: string; key: TextKey; icon: IconName }[] = [
  { to: "/", key: "today", icon: "sun" },
  { to: "/agenda", key: "agenda", icon: "calendar" },
  { to: "/knowledge", key: "knowledge", icon: "book" },
  { to: "/health", key: "health", icon: "heart" },
  { to: "/inbox", key: "inbox", icon: "inbox" },
];
export function TabBar({ active }: { active: string }) {
  const { t } = useApp().text;
  return (
    <nav className="tabs" aria-label={t("main")}>
      {TABS.map(({ to, key, icon }) => (
        <Link key={to} to={to} aria-current={to === active ? "page" : undefined}>
          <Icon name={icon} size={22} />
          <span>{t(key)}</span>
        </Link>
      ))}
    </nav>
  );
}

export function Screen({ header, tab = "/", children }: { header: ReactNode; tab?: string; children: ReactNode }) {
  return (
    <>
      {header}
      <main id="content">{children}</main>
      <TabBar active={tab} />
    </>
  );
}

/** What stands in the place of content that is on its way or could not be read. */
export function Waiting({ failure, retry }: { failure?: string | null | undefined; retry: () => void }) {
  const { t } = useApp().text;
  if (!failure)
    return (
      <p className="loading" role="status" aria-busy="true">
        {t("loading")}
      </p>
    );
  const offline = failure === "OFFLINE";
  return (
    <section className="panel" role="alert">
      <h2>{t(offline ? "offline_title" : "failed_title")}</h2>
      <p className="lines">{t(offline ? "offline_empty" : "failed_body")}</p>
      <button type="button" className="button primary" onClick={retry}>
        {t("retry")}
      </button>
    </section>
  );
}
