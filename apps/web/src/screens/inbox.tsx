// SCR-INBOX (UX 21.1). The files of the Inbox join with the reading of the service; what a person enters is here already.
import { Link, Panel, Screen, SubHeader, useApp } from "../parts.tsx";
import { AddRecord } from "./add-record.tsx";

export function InboxScreen() {
  const { t } = useApp().text;
  return (
    <Screen tab="/inbox" header={<SubHeader title={t("s_inbox")} back="/" />}>
      <Panel title={t("add_title")}>
        <p>{t("add_about")}</p>
        <AddRecord shown={null} />
      </Panel>
      <Panel title={t("later_title")}>
        <p>{t("about_inbox")}</p>
        <p className="muted">{t("later_body")}</p>
        <div className="actions">
          <Link className="button" to="/">
            {t("to_today")}
          </Link>
        </div>
      </Panel>
    </Screen>
  );
}
