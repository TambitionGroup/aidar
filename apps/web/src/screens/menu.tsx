// SCR-MENU, the two areas that are lists of surfaces, and the page that stands in for a surface of a later step.
import { useState } from "react";
import { Icon, type IconName } from "../icons.tsx";
import { Link, Name, Panel, Screen, SubHeader, useApp } from "../parts.tsx";
import { attentionPath, type Bucket, type Hub, type Later, servicePath } from "../route.ts";
import { navigate } from "../router.ts";
import type { Copy } from "../store.ts";
import { ENTRIES, HEALTH, KNOWLEDGE, SERVICE_ICONS, SURFACES, type SurfaceName } from "../surfaces.ts";

type RowProps = { to: string; icon: IconName; title: string; about?: string; built?: boolean | undefined };
function SurfaceRow({ to, icon, title, about, built = false }: RowProps) {
  const { t } = useApp().text;
  return (
    <li>
      <Link className="row middle" to={to}>
        <span className="row-icon">
          <Icon name={icon} />
        </span>
        <span className="row-body">
          <strong>
            <Name>{title}</Name>
          </strong>
          {about && <span className="sub">{about}</span>}
        </span>
        {!built && <span className="soon">{t("later")}</span>}
        <Icon name="chevron" />
      </Link>
    </li>
  );
}
type SurfacesProps = { title: string; names: readonly SurfaceName[]; brief?: boolean };
function Surfaces({ title, names, brief = false }: SurfacesProps) {
  const { t } = useApp().text;
  return (
    <section className="panel list" aria-label={title}>
      <ul>
        {names.map((name) => {
          const { path, icon, built } = SURFACES[name];
          return (
            <SurfaceRow
              key={name}
              {...{ icon, built }}
              to={path}
              title={t(`s_${name}`)}
              {...(!brief && { about: t(`about_${name}`) })}
            />
          );
        })}
      </ul>
    </section>
  );
}

export function SignOut() {
  const { store, text } = useApp();
  const { t } = text;
  const [failed, setFailed] = useState(false);
  const leave = async () => {
    setFailed(false);
    if (await store.signOut()) navigate("/", { replace: true });
    else setFailed(true);
  };
  return (
    <>
      <div className="position">
        <button type="button" className="button" onClick={leave}>
          {t("sign_out")}
        </button>
        <p>{t("sign_out_clears")}</p>
      </div>
      {failed && (
        <p className="line tone-failed" role="alert">
          {t("sign_out_failed")}
        </p>
      )}
    </>
  );
}

export function Menu({ copy: { home } }: { copy: Copy }) {
  const { store, state, text } = useApp();
  const { t } = text;
  const sub = t("menu_sub", { count: SERVICE_ICONS.length, scope: text.word(home.data.header.scope_key) });
  return (
    <Screen tab="/menu" header={<SubHeader title={t("menu")} sub={sub} />}>
      <section className="panel list" aria-label={t("services")}>
        <ul>
          {SERVICE_ICONS.map((icon, at) => {
            const { name, about } = text.serviceAt(at + 1);
            return <SurfaceRow key={name} to={servicePath(at + 1)} title={name} {...{ icon, about }} />;
          })}
        </ul>
      </section>
      <Surfaces title={t("more_parts")} names={ENTRIES} brief />
      <button type="button" className="button" onClick={store.refresh} disabled={state.checking}>
        {t("refresh")}
      </button>
      <SignOut />
    </Screen>
  );
}

const HUBS = { knowledge: KNOWLEDGE, health: HEALTH };
export function HubPage({ hub }: { hub: Hub }) {
  const { t } = useApp().text;
  return (
    <Screen tab={`/${hub}`} header={<SubHeader title={t(hub)} sub={t(`${hub}_sub`)} />}>
      <Surfaces title={t(hub)} names={HUBS[hub]} />
    </Screen>
  );
}

/** Says what will stand here, and that nothing is held back in the meantime. */
function NotBuilt({ title, about, tab, back, now }: Record<"title" | "about" | "tab" | "back", string> & Now) {
  const { text } = useApp();
  const { t } = text;
  return (
    <Screen tab={tab} header={<SubHeader title={title} back={back} />}>
      <Panel title={t("later_title")}>
        <p>{about}</p>
        <p className="muted">{t("later_body")}</p>
        <div className="actions">
          {now && (
            <Link className="button primary" to={attentionPath(now)}>
              {text.word(`bucket.${now}`)}
            </Link>
          )}
          <Link className="button" to="/">
            {t("to_today")}
          </Link>
        </div>
      </Panel>
    </Screen>
  );
}
type Now = { now?: Bucket | undefined };

export function ServicePage({ number }: { number: number }) {
  const { name, about } = useApp().text.serviceAt(number);
  return <NotBuilt title={name} about={about} tab="/menu" back="/menu" />;
}

const areaOf = (surface: Later): string => {
  for (const [hub, names] of Object.entries(HUBS)) if (names.some((name) => name === surface)) return `/${hub}`;
  return surface === "inbox" ? "/inbox" : surface === "search" ? "/" : "/menu";
};
export function LaterPage({ surface }: { surface: Later }) {
  const { t } = useApp().text;
  const tab = areaOf(surface);
  const now = surface in SURFACES ? SURFACES[surface as SurfaceName].now : undefined;
  const back = tab === "/inbox" ? "/" : tab;
  return <NotBuilt title={t(`s_${surface}`)} about={t(`about_${surface}`)} {...{ tab, back, now }} />;
}
