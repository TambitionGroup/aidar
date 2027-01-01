// The two mail buttons (UX 21.9, MAIL-07). A press wakes the person's own task in the AI client once. Aidar reads no mailbox.
import { useState } from "react";
import { formatNear, type Place } from "./format.ts";
import { Icon } from "./icons.tsx";
import { iconOf, Link, type Tone, useApp } from "./parts.tsx";
import { MAIL_READ, MAIL_SETUP } from "./route.ts";
import { navigate } from "./router.ts";
import type { Text } from "./text.ts";
import type { MailButton, MailButtons, MailProvider } from "./types.ts";

export const MAIL_NAMES: Record<MailProvider, string> = { microsoft: "Outlook", google: "Gmail" };
type Given = { provider: MailProvider; button: MailButton };
export const buttonsOf = (buttons: MailButtons | undefined): Given[] =>
  (["microsoft", "google"] as const).flatMap((provider) => {
    const button = buttons?.[provider];
    return button ? [{ provider, button }] : [];
  });

type Word = { tone: Tone; words: string };
/** The last reading in a word and a time: how far the mail is covered, or when the person pressed. */
function wordOf({ state, last }: MailButton, { t }: Text, place: Place): Word {
  if (state === "set_up_needed") return { tone: "unknown", words: t("mail_set_up_first") };
  if (!last) return { tone: "plain", words: t("mail_never") };
  const asked = { time: formatNear(last.asked_at, place) };
  switch (last.state) {
    case "asked":
      return { tone: "waiting", words: t("mail_asked", asked) };
    case "reading":
      return { tone: "waiting", words: t("mail_reading") };
    case "not_begun":
      return { tone: "waiting", words: t("mail_not_begun", asked) };
    case "not_finished":
      return { tone: "failed", words: t("mail_stopped", asked) };
    case "not_started":
      return { tone: "failed", words: t("mail_not_started", asked) };
    case "uncertain":
      return { tone: "unknown", words: t("mail_uncertain", asked) };
  }
  // With several accounts the one that is furthest behind counts. One of which nothing is covered has no time.
  const reached = last.result?.covered.map(({ through }) => (through === null ? null : Date.parse(through))) ?? [];
  const known = reached.filter((one) => one !== null);
  const all = known.length > 0 && known.length === reached.length;
  const time = all ? formatNear(new Date(Math.min(...known)).toISOString(), place) : "–";
  if (last.state === "done_with_gaps")
    return { tone: "partial", words: t(last.result?.more ? "mail_only_to" : "mail_gaps", { time }) };
  const count = last.result?.read;
  const key = count === 0 ? "mail_done_none" : count === 1 ? "mail_done_one" : "mail_done";
  return { tone: "ok", words: t(key, { time, count: count ?? "–" }) };
}

function OneButton({ provider, button }: Given) {
  const { store, state, text, place } = useApp();
  const { t } = text;
  const [sending, setSending] = useState(false);
  const { tone, words } = wordOf(button, text, place);
  const press = async () => {
    if (sending) return;
    const { pathname } = location;
    setSending(true);
    const started = await store.readMail(provider);
    setSending(false);
    // The reason stands with the results. A person who has gone elsewhere meanwhile is left there.
    if (started === false && pathname !== MAIL_READ && location.pathname === pathname) navigate(MAIL_READ);
  };
  const ready = button.state === "ready";
  const says = !state.online ? "needs_connection" : ready ? "mail_wakes" : null;
  const content = (
    <>
      <strong>{t("mail_read", { name: MAIL_NAMES[provider] })}</strong>{" "}
      <small className={`tone-${tone}`}>
        <Icon name={iconOf(tone) ?? "mail"} size={12} />
        <span>{words}</span>
      </small>
      {says && <span className="visually-hidden">. {t(says)}</span>}
    </>
  );
  if (!state.online || ready)
    return (
      <button
        type="button"
        className="mail"
        disabled={!state.online}
        aria-disabled={sending || undefined}
        onClick={press}
      >
        {content}
      </button>
    );
  return (
    <Link className="mail" to={button.state === "busy" ? MAIL_READ : MAIL_SETUP}>
      {content}
    </Link>
  );
}

export const MailButtonsOf = ({ buttons }: { buttons: MailButtons | undefined }) =>
  buttonsOf(buttons).map((one) => <OneButton key={one.provider} {...one} />);

/** The row on Today. Without a mail connection of the person it is absent. */
export function MailRow({ buttons }: { buttons: MailButtons | undefined }) {
  const { t } = useApp().text;
  if (buttonsOf(buttons).length === 0) return null;
  return (
    <section className="mail-row" aria-label={t("mail_now")}>
      <MailButtonsOf buttons={buttons} />
      <Link className="mail-more" to={MAIL_READ} aria-label={t("mail_results")}>
        <Icon name="chevron" />
      </Link>
    </section>
  );
}
