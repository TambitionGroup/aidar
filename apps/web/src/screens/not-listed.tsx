// SCR-SIGNIN/not-listed (UX 21.3). Like the sign-in page it names nobody and links to nothing inside Aidar.
import { useState } from "react";
import { Chip, Panel, Table, useApp } from "../parts.tsx";
import type { Refused } from "../refusal.ts";
import { navigate } from "../router.ts";
import type { TextKey } from "../text.ts";
import { Front } from "./sign-in.tsx";

const STEPS: [TextKey, TextKey][] = [
  ["copy_number", "who_copy"],
  ["give_number", "who_give"],
  ["add_number", "who_add"],
  ["again_sign_in", "who_again"],
];
const NOTES: [TextKey, TextKey][] = [
  ["the_number", "number_is"],
  ["saved_about_you", "saved_nothing"],
  ["had_access", "had_access_means"],
];
type Props = { refused: Refused | null; leave: () => void };

/** Without a number Aidar knows neither who asks nor whether the account is on the list, and says neither. */
export function NotListed({ refused, leave }: Props) {
  const { t } = useApp().text;
  const signIn = () => {
    leave();
    navigate("/");
  };
  return (
    <Front>
      <section className="panel lead">
        {refused ? (
          <Refusal {...refused} signIn={signIn} />
        ) : (
          <>
            <h2>{t("number_gone")}</h2>
            <p>{t("number_gone_why")}</p>
            <button type="button" className="button primary wide" onClick={signIn}>
              {t("sign_in")}
            </button>
          </>
        )}
      </section>
      <Panel title={t("how_to_get_in")}>
        <Table
          label={t("how_to_get_in")}
          columns={[
            { head: t("step"), width: 46 },
            { head: t("who"), width: 54 },
          ]}
          rows={STEPS.map(([step, who]) => ({ id: step, cells: [t(step), t(who)] }))}
        />
      </Panel>
      <Panel title={t("good_to_know")}>
        <dl className="pairs">
          {NOTES.filter(([name]) => refused || name !== "saved_about_you").map(([name, meaning]) => (
            <div key={name}>
              <dt>{t(name)}</dt>
              <dd>{t(meaning)}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </Front>
  );
}

function Refusal({ provider, entry, signIn }: Refused & { signIn: () => void }) {
  const { store, text } = useApp();
  const { t } = text;
  const [told, setTold] = useState<TextKey | null>(null);
  const [failed, setFailed] = useState(false);
  const name = { provider: provider === "google" ? "Google" : "Microsoft" };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(entry);
      setTold("copied");
    } catch {
      setTold("not_copied");
    }
  };
  return (
    <>
      <div className="lead-top">
        <Chip tone="unavailable">{t("not_on_list")}</Chip>
      </div>
      <h2>{t("refused_title", name)}</h2>
      <p>{t("refused_why", name)}</p>
      <h3>{t("your_number")}</h3>
      <p className="account" translate="no">
        {entry}
      </p>
      <div className="column">
        <button type="button" className="button primary wide" onClick={copy}>
          {t("copy_number")}
        </button>
        <p role="status">{told && t(told)}</p>
        <button
          type="button"
          className="button wide"
          onClick={async () => {
            // Somebody else may still be signed in on this phone. Their pages must not open for the one who was refused.
            if (await store.signOut({ another: true })) signIn();
            else setFailed(true);
          }}
        >
          {t("use_another")}
        </button>
        {failed && (
          <p className="line tone-failed" role="alert">
            {t("another_failed")}
          </p>
        )}
      </div>
    </>
  );
}
