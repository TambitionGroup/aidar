// What is still open in a case, before the person closes it (UX 16.7). Closing ends none of these items.
import { formatDate } from "../format.ts";
import { Link, Table, useApp } from "../parts.tsx";
import { taskPath } from "../route.ts";
import type { CaseDetail } from "../types.ts";

export function CaseItems({ items }: { items: CaseDetail["open_items"] }) {
  const { text, place } = useApp();
  const { t } = text;
  if (items.length === 0) return <p>{t("case_none_open")}</p>;
  return (
    <>
      <Table
        label={t("case_still_open")}
        columns={[
          { head: t("pro_li_item"), width: 56 },
          { head: t("task_state"), width: 44 },
        ]}
        rows={items.map(({ id, title, state, due }) => ({
          id,
          cells: [
            <Link key="item" className="more" to={taskPath(id)}>
              {text.title(title)}
            </Link>,
            <>
              {t(`task_${state}`)}{" "}
              <small className="block">
                {due ? t("due_day", { day: formatDate(due, place.zone, place.locale, false) }) : t("task_no_date")}
              </small>
            </>,
          ],
        }))}
      />
      <p>{t("case_ends_none")}</p>
    </>
  );
}
