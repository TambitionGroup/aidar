// The question about a sender, when a person says that an urgent mark was wrong: the same one wherever it is said
// (UX 03.7; MED-07).
import type { Issue } from "../api.ts";
import { Choice, Note, useApp } from "../parts.tsx";

export type Counts = "yes" | "no";
export function SenderQuestion({ value, choose }: { value: Counts; choose: (value: Counts) => void }) {
  const { t } = useApp().text;
  return (
    <div>
      <p aria-hidden="true">{t("act_sender")}</p>
      <Choice
        label={t("act_sender")}
        options={[
          { value: "yes", name: t("yes") },
          { value: "no", name: t("pro_no") },
        ]}
        value={value}
        choose={choose}
      />
      {value === "no" && <Note>{t("act_sender_no")}</Note>}
    </div>
  );
}

/** Why the sender could not be stopped, when that is what was refused. */
export function senderTrouble(issues: Issue[]): "act_senders_full" | "act_sender_stays" | null {
  const sender = issues.find(({ path }) => path[0] === "sender_counts");
  if (!sender) return null;
  return sender.reason === "issue.out_of_range" ? "act_senders_full" : "act_sender_stays";
}
