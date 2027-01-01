// The words that the list of proposals, the page of one and its sheets share (UX 16.2, 16.4).

import type { Tone } from "./parts.tsx";
import { useApp } from "./parts.tsx";
import type { TextKey } from "./text.ts";
import { UI } from "./text.ts";
import type { ProposalRow } from "./types.ts";

export const STAGE_TONE = {
  ...{ written_late: "failed", failed: "failed", outcome_unknown: "unknown", correction_waits: "approval" },
  ...{ awaits_you: "approval", cannot_be_written: "pending", approved: "pending", confirmed: "ok" },
  ...{ counted_at_once: "ok", recorded: "ok", rejected: "unavailable", declined: "unavailable" },
  ...{ dropped: "unavailable", withdrawn: "unavailable", closed: "unavailable" },
} as const satisfies Record<ProposalRow["stage"], Tone>;

const isKey = (key: string): key is TextKey => key in UI.en;
export function useProposalWords() {
  const { t } = useApp().text;
  const field = (name: string): string => t(isKey(`f_${name}`) ? (`f_${name}` as TextKey) : "f_other");
  return {
    /** What the card is: an entry says what it will become. */
    kind: ({ kind, type }: ProposalRow): string => t(type ? `rk_${type}` : `pro_kind_${kind}`),
    /** The name of a field inside a sentence. One of a later release is called another field, and is never left out. */
    field,
    /** The same name at the head of a row or above a field of a form. */
    label: (name: string): string => field(name).replace(/^./, (first) => first.toLocaleUpperCase()),
    /** The kind of a record, where the service names one that this page knows. */
    record: (kind: string): string => (isKey(`rk_${kind}`) ? t(`rk_${kind}` as TextKey) : ""),
    revision: (revision: number): string => t("pro_revision", { revision }),
    items: (count: number): string => (count === 1 ? t("pro_items_one") : t("pro_items", { count })),
  };
}
