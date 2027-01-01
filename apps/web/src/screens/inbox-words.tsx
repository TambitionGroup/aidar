// What the Inbox and the page of one file say alike: the folder, the state, its reason and what comes next.
import { Link, Outside, type Tone, useApp } from "../parts.tsx";
import { filePath, itemPath, originalAddress } from "../route.ts";
import type { TextKey } from "../text.ts";
import type { InboxFolder, InboxItem } from "../types.ts";

export const INBOX_TONE: Record<InboxItem["state"], Tone> = {
  ...{ received: "plain", processing: "pending", needs_answer: "approval" },
  ...{ partly_read: "partial", failed: "failed", complete: "ok" },
};
export const INBOX_STATES = Object.keys(INBOX_TONE) as InboxItem["state"][];
const REASON: Record<string, TextKey> = {
  ...{ archive: "box_why_archive", protected: "box_why_protected", damaged: "box_why_damaged" },
  ...{ unsupported: "box_why_unsupported", no_access: "box_why_no_access" },
};
/** The reason of a file that failed. The question of one that needs an answer says more than its reason. */
export const reasonOf = ({ state, held_reason }: InboxItem): TextKey | null =>
  state === "failed" ? (REASON[held_reason ?? ""] ?? "box_why_other") : null;

type Place = { destination: InboxFolder["destination"] | null; person: string | null };
export function useInboxWords() {
  const { state, text } = useApp();
  const { t } = text;
  const subjects = state.session?.subjects ?? [];
  const nameOf = (id: string) => subjects.find((one) => one.id === id)?.name ?? t("act_other_person");
  return {
    ...{ subjects, nameOf },
    place({ destination, person }: Place): string {
      if (destination === null) return t("box_to_none");
      const to = t(`box_to_${destination}`);
      return person ? t("box_to_person", { to, name: nameOf(person) }) : to;
    },
  };
}

/** What comes next for a file: a link where the person can do it here, and words where another one has to. */
export function NextStep({ item, here = false }: { item: InboxItem; here?: boolean }) {
  const { text } = useApp();
  const { t } = text;
  const { next_step, evidence, duplicate_of, filed_as, question } = item;
  if (duplicate_of)
    return (
      <>
        {t("box_same_as")}{" "}
        <Link className="more" to={filePath(duplicate_of.intake_id)}>
          {duplicate_of.name}
        </Link>
      </>
    );
  if (filed_as?.kind === "event")
    return (
      <Link className="more" to={itemPath(filed_as.id)}>
        {t("box_open_record")}
      </Link>
    );
  switch (next_step) {
    case "answer": {
      const asked = t(question?.kind === "original" ? "box_next_original" : "box_next_answer");
      if (here) return asked;
      return (
        <>
          {asked}{" "}
          <Link className="more" to={filePath(item.intake_id)}>
            {t("box_answer")}
          </Link>
        </>
      );
    }
    case "open_file":
      return evidence && !here ? <Original evidence={evidence} /> : t("box_next_look");
    case "none":
      return t(filed_as ? "box_filed" : "box_nothing");
    default:
      return t(`box_next_${next_step}`);
  }
}
export const Original = ({ evidence }: { evidence: string }) => (
  <Outside className="more" href={originalAddress(evidence)}>
    {useApp().text.t("box_original")}
  </Outside>
);
