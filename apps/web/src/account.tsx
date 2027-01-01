// SCR-HOME/account (UX 21.12): who is signed in, and the two ways out. It shows no count and nothing about health.
import { type CSSProperties, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./icons.tsx";
import { Link, Panel, useApp } from "./parts.tsx";
import { navigate } from "./router.ts";
import { Dialog, hasUnsent, Problem } from "./sheet.tsx";

const PROVIDERS = { google: "Google", microsoft: "Microsoft" } as const;

/** The name and the two buttons, in the same words wherever they stand. */
function Account() {
  const { store, state, text } = useApp();
  const { t } = text;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The way out that waits for an answer, because something typed on the page would be lost. */
  const [asked, setAsked] = useState<{ another: boolean } | null>(null);
  const providers = state.session?.sign_in_with ?? [];
  const off = !state.online;

  async function leave(another: boolean): Promise<void> {
    if (off || busy) return;
    setFailed(false);
    if (!asked && hasUnsent()) return setAsked({ another });
    setBusy(true);
    const left = await store.signOut({ another, say: true });
    if (left) return navigate("/", { replace: true });
    setBusy(false);
    setAsked(null);
    setFailed(true);
  }
  const button = (words: string, press: () => void) => (
    <button type="button" className="button" aria-disabled={off || busy || undefined} onClick={press}>
      {words}
    </button>
  );
  return (
    <>
      <dl className="pairs">
        <div>
          <dt>{t("account_name")}</dt>
          <dd>{state.session?.display_name ?? "–"}</dd>
        </div>
        {providers.length > 0 && (
          <div>
            <dt>{t("account_with")}</dt>
            <dd>{providers.map((provider) => PROVIDERS[provider]).join(", ")}</dd>
          </div>
        )}
      </dl>
      {asked ? (
        <>
          <p role="alert">{t("sign_out_unsent")}</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => setAsked(null)}>
              {t("stay")}
            </button>
            {button(t("sign_out"), () => leave(asked.another))}
          </div>
        </>
      ) : (
        <div className="actions">
          {button(t("sign_out"), () => leave(false))}
          {button(t("use_another"), () => leave(true))}
        </div>
      )}
      {failed && <Problem>{t("sign_out_failed")}</Problem>}
      {off && <p className="line tone-unknown">{t("sign_out_offline")}</p>}
      <p className="muted">{t("sign_out_clears")}</p>
    </>
  );
}

export function AccountPanel() {
  return (
    <Panel title={useApp().text.t("your_account")}>
      <Account />
    </Panel>
  );
}

/** The name at the top right. It opens a sheet on the phone, and on a wide screen a panel below it. */
export function AccountButton() {
  const { state, text } = useApp();
  const { t } = text;
  const button = useRef<HTMLButtonElement>(null);
  /** Where the panel of a wide screen stands: below the button, and even with its right side. */
  const [at, setAt] = useState<{ top: string; right: string } | null>(null);
  const open = () => {
    const { bottom = 0, right = 0 } = button.current?.getBoundingClientRect() ?? {};
    setAt({ top: `${bottom + 8}px`, right: `${document.documentElement.clientWidth - right}px` });
  };
  const scope = state.copy?.home.data.header.scope_key;
  return (
    <>
      <button type="button" className="scope" aria-haspopup="dialog" ref={button} onClick={open}>
        <span>
          {state.session?.display_name ?? t("your_account")}
          {scope && <small>{text.word(scope)}</small>}
        </span>
        {state.session?.display_name && <span className="visually-hidden">, {t("your_account")}</span>}
        <Icon name="down" size={16} />
      </button>
      {/* Outside the header, whose colours would reach into it. */}
      {at &&
        createPortal(
          <Dialog
            title={t("your_account")}
            className="sheet below"
            style={{ "--below-top": at.top, "--below-right": at.right } as CSSProperties}
            onClose={() => setAt(null)}
          >
            <div className="column">
              <Account />
              <Link className="button wide" to="/settings">
                {t("account_settings")}
              </Link>
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
