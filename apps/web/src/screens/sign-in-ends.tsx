// SCR-SIGNIN/ends (UX 21.10): what stops on the day, what goes on, and the renewal in its order. Aidar has no field for
// the secret.
import { addDays, formatDate, formatShort } from "../format.ts";
import { Chip, Note, Panel, Screen, SubHeader, Table, useApp } from "../parts.tsx";
import { signInNotice } from "../sign-in-notice.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import { NotFound } from "./plain.tsx";

const EFFECTS: [TextKey, boolean, TextKey][] = [
  ["ms_new", false, "ms_stops"],
  ["ms_google", true, "ms_goes_on"],
  ["ms_others", false, "ms_others_stop"],
  ["ms_records", true, "ms_untouched"],
  ["ms_mail", true, "ms_mail_goes_on"],
];
const STEPS: [TextKey, TextKey][] = [
  ["ms_step_1", "ms_entra"],
  ["ms_step_2", "ms_each_settings"],
  ["ms_step_3", "ms_each"],
  ["ms_step_4", "ms_cloudflare"],
  ["ms_step_5", "ms_entra"],
];

export function SignInEnds({ copy }: { copy: Copy }) {
  const { text, place } = useApp();
  const { t } = text;
  const notice = signInNotice(copy);
  if (!notice) return <NotFound />;
  const { days_left: days } = notice;
  const ended = notice.level === "ended";
  const last = days === null ? null : addDays(copy.home.data.header.local_date, days);
  const day = last ? formatDate(last, place.zone, place.locale) : "";
  const [mark, title, body]: [string, string, TextKey] =
    days === null
      ? [t("ms_mark_unknown"), t("ms_title_unknown"), "ms_body_unknown"]
      : ended
        ? [t("ms_mark_ended"), t("ms_title_ended", { day }), "ms_body_ended"]
        : [
            days === 0 ? t("ms_mark_today") : t(days === 1 ? "ms_mark_one" : "ms_mark", { count: days }),
            t("ms_title", { day }),
            "ms_body",
          ];
  return (
    <Screen
      header={
        <SubHeader title={t(ended ? "ms_page_ended" : last ? "ms_page" : "ms_page_unknown")} sub={t("ms_only_you")} />
      }
    >
      <section className="panel lead">
        <div className="lead-top">
          <Chip tone={ended ? "failed" : "partial"}>{mark}</Chip>
        </div>
        <h2>{title}</h2>
        <p>{t(body)}</p>
      </section>
      <Panel title={t("ms_effects")}>
        <Table
          label={t("ms_effects")}
          columns={[
            { head: t("ms_part"), width: 48 },
            {
              head: ended ? t("ms_now") : last ? t("ms_after", { day: formatShort(last, place.locale) }) : t("ms_then"),
              width: 52,
            },
          ]}
          rows={EFFECTS.map(([part, goesOn, what]) => ({
            id: part,
            cells: [
              t(part),
              <Chip key={part} bare tone={goesOn ? "ok" : "failed"}>
                {t(what)}
              </Chip>,
            ],
          }))}
        />
      </Panel>
      <Panel title={t("ms_renew")}>
        <Table
          label={t("ms_renew")}
          columns={[
            { head: t("step"), width: 62 },
            { head: t("ms_where"), width: 38 },
          ]}
          rows={STEPS.map(([step, where]) => ({ id: step, cells: [t(step), t(where)] }))}
        />
        <Note>
          <b>{t("ms_never")}</b> {t("ms_no_field")}
        </Note>
      </Panel>
      <Note>{t("ms_reminder")}</Note>
    </Screen>
  );
}
