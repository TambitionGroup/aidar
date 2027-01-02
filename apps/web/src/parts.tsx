// The pieces that every screen is made of.
import {
  type AnchorHTMLAttributes,
  createContext,
  Fragment,
  type MouseEvent,
  type ReactNode,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { AccountButton } from "./account.tsx";
import type { Look } from "./appearance.ts";
import { countView } from "./counts.ts";
import type { Place } from "./format.ts";
import { Art, Icon, type IconName, Mark } from "./icons.tsx";
import type { Locale } from "./locale.ts";
import type { Bucket } from "./route.ts";
import { goBack, navigate } from "./router.ts";
import { keyOf, type Question, type Slot, type State, type Store } from "./store.ts";
import type { Text, TextKey } from "./text.ts";
import type { Uploads } from "./upload.ts";

export type App = {
  store: Store;
  uploads: Uploads;
  state: State;
  text: Text;
  place: Place;
  look: Look;
  chooseLocale: (locale: Locale) => void;
  chooseLook: (change: Partial<Look>) => void;
  /** How many choices the device did not keep since the last one that it kept. */
  unsaved: number;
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
  // A change elsewhere on the page drops every answer that may rest on it. The open question is then asked again.
  const dropped = key !== null && state.answers[key] === undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the question.
  useEffect(() => {
    if (question && dropped && !store.get().answers[keyOf(question)]) store.open(question);
  }, [dropped]);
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
  | "unavailable"
  | "plain";
const TONE_ICON: Record<Tone, IconName | null> = {
  ...{ overdue: "overdue", due: "clock", waiting: "waiting", approval: "approval", pending: "pending", ok: "check" },
  ...{ suggestion: "suggestion", unknown: "unknown", stale: "stale", partial: "partial", failed: "failed" },
  unavailable: "slash",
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
/** Named also in words: with the largest text sizes each row becomes a block, and a browser then forgets the table. */
const ROLES = {
  ...{ table: { role: "table" }, group: { role: "rowgroup" }, row: { role: "row" } },
  ...{ head: { role: "columnheader" }, name: { role: "rowheader" }, cell: { role: "cell" } },
};
export function Table({ label, columns, rows, foot }: TableProps) {
  const line = (cells: ReactNode[]) =>
    cells.map((cell, at) => {
      const { head = "", right } = columns[at] ?? {};
      return at === 0 ? (
        <th key={head} scope="row" {...ROLES.name}>
          {cell}
        </th>
      ) : (
        <td key={head} data-head={head} className={right ? "right" : undefined} {...ROLES.cell}>
          {cell}
        </td>
      );
    });
  return (
    <table className="table" aria-label={label} {...ROLES.table}>
      <thead {...ROLES.group}>
        <tr {...ROLES.row}>
          {columns.map(({ head, width, right }) => (
            <th
              key={head}
              scope="col"
              className={right ? "right" : undefined}
              style={{ width: `${width}%` }}
              {...ROLES.head}
            >
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody {...ROLES.group}>
        {rows.map(({ id, cells }) => (
          <tr key={id} {...ROLES.row}>
            {line(cells)}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot {...ROLES.group}>
          <tr {...ROLES.row}>{line(foot)}</tr>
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

/** The band of the brand, with the drawing of the theme. */
export const Header = ({ children }: { children: ReactNode }) => (
  <header className="header">
    <Art theme={useApp().look.theme} />
    {children}
  </header>
);

/** The header of every screen but Today. */
export function SubHeader({ title, sub, back = "/" }: { title: string; sub?: ReactNode; back?: string }) {
  const { t } = useApp().text;
  const wide = useWide();
  return (
    <Header>
      <div className="header-row">
        <button type="button" className="round" aria-label={t("back")} onClick={() => goBack(back)}>
          <Icon name="back" size={22} />
        </button>
        <div className="header-title">
          <h1 tabIndex={-1}>
            <Name>{title}</Name>
          </h1>
          {sub && <p>{sub}</p>}
        </div>
        <Link to="/search" className="round" aria-label={t("search_all")}>
          <Icon name="search" size={20} />
        </Link>
        {wide && <AccountButton />}
      </div>
    </Header>
  );
}

const TABS: { to: string; key: TextKey; icon: IconName }[] = [
  { to: "/", key: "today", icon: "sun" },
  { to: "/agenda", key: "agenda", icon: "calendar" },
  { to: "/knowledge", key: "knowledge", icon: "book" },
  { to: "/health", key: "health", icon: "heart" },
  { to: "/inbox", key: "inbox", icon: "inbox" },
];
/** From this width on the areas stand on the left (UX 11). The style sheet draws the same line. */
const wide = matchMedia("(min-width: 1024px)");
const watchWidth = (changed: () => void) => {
  wide.addEventListener("change", changed);
  return () => wide.removeEventListener("change", changed);
};
export const useWide = (): boolean => useSyncExternalStore(watchWidth, () => wide.matches);

/** The count of what needs attention. A zero and an unknown count have no badge: the words on Today say which it is. */
function Badge() {
  const { store, state, text } = useApp();
  const count = state.copy?.home.data.counts.needs_attention;
  if (!count?.value) return null;
  const { figure, state: known } = countView(count);
  const stale = store.isStale();
  const said = [text.t("attention"), known === "partial" && text.t("partial"), stale && text.t("stale")];
  return (
    <span className={stale ? "badge old" : "badge"}>
      {figure}
      <span className="visually-hidden">, {said.filter(Boolean).join(", ")}</span>
    </span>
  );
}

const ALL = { to: "/menu", key: "menu", icon: "list" } as const;
function Areas({ active, rail }: { active: string; rail: boolean }) {
  const { t } = useApp().text;
  // The bar of the phone has no place for the menu. It is opened from Today and belongs to it.
  const current = rail || active !== ALL.to ? active : "/";
  return (
    <nav className={rail ? "tabs rail" : "tabs"} aria-label={t("main")}>
      {rail && (
        <p className="rail-name">
          <Mark />
          Aidar
        </p>
      )}
      {(rail ? [...TABS, ALL] : TABS).map(({ to, key, icon }) => (
        <Link key={to} to={to} aria-current={to === current ? "page" : undefined}>
          <Icon name={icon} size={22} />
          <span>{t(key)}</span>
          {to === "/" && <Badge />}
        </Link>
      ))}
    </nav>
  );
}

type ScreenProps = { header: ReactNode; tab?: string; children: ReactNode; aside?: ReactNode };
/** With an aside, the two parts stand side by side as soon as there is room for both. */
export function Screen({ header, tab = "/", children, aside }: ScreenProps) {
  const rail = useWide();
  const areas = <Areas active={tab} rail={rail} />;
  return (
    <>
      {rail && areas}
      {header}
      <main id="content" className={aside ? "columns" : undefined}>
        {children}
        {aside && <div className="column">{aside}</div>}
      </main>
      {!rail && areas}
    </>
  );
}

/** One choice of a few. All of them stay in view. */
export function Choice<Value extends string>({
  label,
  options,
  value,
  choose,
}: {
  label: string;
  options: { value: Value; name: string; lang?: string }[];
  value: Value;
  choose: (value: Value) => void;
}) {
  return (
    <fieldset className="choice">
      <legend className="visually-hidden">{label}</legend>
      {options.map(({ value: own, name, lang }) => (
        <button key={own} type="button" lang={lang} aria-pressed={own === value} onClick={() => choose(own)}>
          {name}
        </button>
      ))}
    </fieldset>
  );
}

type SwitchProps = { label: string; on: boolean; toggle: () => void; disabled?: boolean };
/** One permission. Its state stands in words, and the label says what it permits. */
export function Switch({ label, on, toggle, disabled = false }: SwitchProps) {
  const { t } = useApp().text;
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} disabled={disabled} onClick={toggle}>
      <span className="visually-hidden">{label}</span>
      <span aria-hidden="true">{t(on ? "on" : "off")}</span>
    </button>
  );
}

/** The domain of an address, always as a whole. It breaks into lines behind a dot or a hyphen, and nothing is cut. */
export const Domain = ({ children }: { children: string }) => (
  <span className="domain">{breakable(children.split(/(?<=[.-])/))}</span>
);
/** A name of several words written as one breaks between its words only, and only where the line has no room for it. */
export const Name = ({ children }: { children: string }) => breakable(children.split(/(?<=[a-z])(?=[A-Z])/));
const breakable = (parts: string[]) =>
  parts.map((part, at) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one name keep their order.
    <Fragment key={at}>
      {at > 0 && <wbr />}
      {part}
    </Fragment>
  ));

/** A choice that the device did not keep goes back to its former value (UX 21.7). */
export function NotSaved() {
  const { unsaved, text } = useApp();
  return unsaved > 0 ? (
    <p key={unsaved} className="line tone-failed" role="alert">
      <Icon name="failed" size={16} />
      <span>{text.t("not_saved")}</span>
    </p>
  ) : null;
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

/** What was last read stays while the page asks again after a change, so that nothing typed is lost. */
export function useKept<Value>({ value, failure }: { value?: Value | undefined; failure?: string | undefined }) {
  const [kept, keep] = useState(value);
  if (value !== undefined && value !== kept) keep(value);
  return value ?? (failure ? undefined : kept);
}
