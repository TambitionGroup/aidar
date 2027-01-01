// The records that may be the same as the one that is to be saved, each with the way to link to it (BOX-04, NUM-03).
import { Table, useApp } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import type { SimilarRecord } from "../types.ts";
import { useValues } from "../values.ts";

type Props = { similar: readonly SimilarRecord[]; off: boolean; link: (id: string) => Promise<void> };
export function SimilarTable({ similar, off, link }: Props) {
  const { text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { day, value } = useValues();
  return (
    <Table
      label={t("pro_similar")}
      columns={[
        { head: t("pro_record"), width: 42 },
        { head: t("pro_date_amount"), width: 28 },
        { head: t("pro_choose"), width: 30 },
      ]}
      rows={similar.map(({ id, kind, title, date, amount }) => ({
        id,
        cells: [
          <>
            {text.title(title)} <small className="block">{words.record(kind)}</small>
          </>,
          <>
            {date ? day(date) : t("task_no_date")}{" "}
            {amount && <small className="block">{value("amount", amount)}</small>}
          </>,
          <button
            key="link"
            type="button"
            className="button small"
            aria-label={`${t("pro_link")}: ${text.title(title)}`}
            aria-disabled={off || undefined}
            onClick={() => !off && link(id)}
          >
            {t("pro_link")}
          </button>,
        ],
      }))}
    />
  );
}
