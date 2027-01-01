// SCR-SETTINGS (UX 21.7): what is chosen on this device, what the device keeps, and what comes with a later step.
import { DENSITIES, PLAIN, THEMES } from "../appearance.ts";
import { LOCALES } from "../locale.ts";
import { Choice, Link, NotSaved, Panel, Screen, SubHeader, Table, useApp } from "../parts.tsx";
import type { Copy } from "../store.ts";
import type { TextKey } from "../text.ts";
import { SignOut } from "./menu.tsx";

export function LanguageChoice() {
  const { text, chooseLocale } = useApp();
  return (
    <>
      <Choice
        label={text.t("language")}
        value={text.locale}
        choose={chooseLocale}
        options={LOCALES.map((value) => ({ value, name: value === "en" ? "English" : "简体中文", lang: value }))}
      />
      <NotSaved />
    </>
  );
}

const KEPT: [TextKey, TextKey][] = [
  ["kept_records", "kept_records_how"],
  ["kept_choices", "kept_choices_how"],
  ["kept_session", "kept_session_how"],
];
const LATER: [TextKey, TextKey][] = [
  ["set_cards", "set_cards_what"],
  ["set_zone", "set_zone_what"],
  ["set_widget", "set_widget_what"],
  ["set_export", "set_export_what"],
  ["set_notes", "set_notes_what"],
  ["set_retention", "set_retention_what"],
  ["set_close", "set_close_what"],
];

export function Settings({ copy: { home } }: { copy: Copy }) {
  const { state, text, place, look, chooseLook } = useApp();
  const { t } = text;
  const { sources_total: total = 0, sources_verified: verified = 0 } = home.coverage;
  const role = state.session?.workspace.role ?? "viewer";
  const pairs = (rows: [TextKey, TextKey][]) => rows.map(([name, what]) => ({ id: name, cells: [t(name), t(what)] }));
  return (
    <Screen tab="/menu" header={<SubHeader title={t("s_settings")} sub={t("settings_sub")} back="/menu" />}>
      <Panel title={t("appearance")}>
        <h3>{t("language")}</h3>
        <LanguageChoice />
        <h3>{t("theme")}</h3>
        <Choice
          label={t("theme")}
          value={look.theme}
          choose={(theme) => chooseLook({ theme })}
          options={THEMES.map((value) => ({ value, name: t(`theme_${value}`) }))}
        />
        <h3>{t("density")}</h3>
        <Choice
          label={t("density")}
          value={look.density}
          choose={(density) => chooseLook({ density })}
          options={DENSITIES.map((value) => ({ value, name: t(`density_${value}`) }))}
        />
        <p className="muted">{t("appearance_note")}</p>
        <button type="button" className="button" onClick={() => chooseLook(PLAIN)}>
          {t("appearance_reset")}
        </button>
      </Panel>
      <Panel title={t("account")}>
        <dl className="pairs">
          <div>
            <dt>{t("account")}</dt>
            <dd>{state.session?.display_name ?? "–"}</dd>
          </div>
          <div>
            <dt>{t("workspace")}</dt>
            <dd>{t(`role_${role}`)}</dd>
          </div>
          <div>
            <dt>{t("zone")}</dt>
            <dd>{place.zone.replaceAll("/", "/\u200b").replaceAll("_", " ")}</dd>
          </div>
        </dl>
        <p className="muted">{t("zone_note")}</p>
      </Panel>
      <Panel title={t("connections")}>
        <p>{total === 0 ? t("coverage_none") : t("sources_of", { verified, total })}</p>
        <Link className="button" to="/sources">
          {t("s_sources")}
        </Link>
      </Panel>
      <Panel title={t("kept_here")}>
        <Table
          label={t("kept_here")}
          columns={[
            { head: t("kept_what"), width: 36 },
            { head: t("kept_how"), width: 64 },
          ]}
          rows={pairs(KEPT)}
        />
      </Panel>
      <Panel title={t("without_connection")}>
        <p>{t("without_connection_body")}</p>
      </Panel>
      <Panel title={t("later_title")}>
        <Table
          label={t("later_title")}
          columns={[
            { head: t("setting"), width: 36 },
            { head: t("setting_what"), width: 64 },
          ]}
          rows={pairs(LATER)}
        />
      </Panel>
      <SignOut />
    </Screen>
  );
}
