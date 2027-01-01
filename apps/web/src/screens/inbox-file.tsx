// One file of the Inbox (UX 21.1, A question about a file): where it is, what comes next, and the answers that only a
// person gives. Nobody reads a file that waits for an answer (PUB-03, BOX-01, FAM-01).
import { useState } from "react";
import { formatDay } from "../format.ts";
import { Chip, Choice, Note, Panel, Table, useAnswer, useApp } from "../parts.tsx";
import { Button, Pick, Problem, Refusal, Said } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { TextKey } from "../text.ts";
import type { Inbox, InboxItem, IntakeDecisionInput, IntakeReceipt } from "../types.ts";
import { Answered } from "./answered.tsx";
import { INBOX_TONE, NextStep, Original, reasonOf, useInboxWords } from "./inbox-words.tsx";
import { NotFound } from "./plain.tsx";

export function FileScreen({ id }: { id: string }) {
  const { t } = useApp().text;
  const question = { path: `/api/v1/inbox?intake_id=${encodeURIComponent(id)}` };
  const answer = useAnswer<Inbox>(question);
  // The form and the receipt stay while the page asks again after an answer.
  const step = useStep<IntakeReceipt>(question);
  if (answer.value?.data.items.length === 0) return <NotFound />;
  return (
    <Answered
      answer={answer}
      tab="/inbox"
      title={t("s_inbox")}
      back="/inbox"
      head={({ data: { items } }) => ({ ...(items[0] && { title: items[0].name }) })}
    >
      {({ data: { items } }) => items[0] && <OneFile item={items[0]} step={step} />}
    </Answered>
  );
}

type Step = ReturnType<typeof useStep<IntakeReceipt>>;
function OneFile({ item, step }: { item: InboxItem; step: Step }) {
  const { text, place } = useApp();
  const { t } = text;
  const words = useInboxWords();
  const { question, state, evidence } = item;
  const { receipt, refused, off, act } = step;
  const why = reasonOf(item);
  const send = (input: IntakeDecisionInput) =>
    act(`/api/v1/intake/${encodeURIComponent(item.intake_id)}/decisions`, input);
  const expected_version = item.row_version;
  const row = (key: TextKey, value: React.ReactNode) => ({ id: key, cells: [t(key), value] });
  return (
    <>
      {receipt && <Said>{t(saidOf(receipt))}</Said>}
      {question && <Asked item={item} />}
      {refused && <Refusal refused={refused} />}
      {question?.kind === "original" ? (
        <div className="actions">
          <Button words={t("box_is_original")} off={off} press={() => send({ answer: "original", expected_version })} />
        </div>
      ) : (
        <WhoseIsIt key={item.intake_id} item={item} off={off} send={send} />
      )}
      {state !== "complete" && (
        <div className="actions">
          <Button words={t("box_not_read")} off={off} press={() => send({ answer: "not_to_read", expected_version })} />
        </div>
      )}
      <Panel title={t("box_this_file")}>
        <Table
          label={t("box_this_file")}
          columns={[
            { head: t("urg_fact"), width: 38 },
            { head: t("urg_recorded_as"), width: 62 },
          ]}
          rows={[
            row(
              "box_state",
              <>
                <Chip tone={INBOX_TONE[state]} bare>
                  {t(`box_${state}`)}
                </Chip>
                {why && <small>{t(why)}</small>}
              </>,
            ),
            row("box_next", <NextStep item={item} here />),
            row("box_folder", words.place(item)),
            row("box_seen_by", t(item.private ? "box_private" : item.person ? "box_by_health" : "box_by_all")),
            row("box_arrived_on", formatDay(item.received_at, place)),
          ]}
        />
        {evidence && <Original evidence={evidence} />}
        <Note>{t("original_note")}</Note>
      </Panel>
    </>
  );
}
const saidOf = ({ disposition, state }: IntakeReceipt): TextKey => {
  if (disposition === "not_to_read") return "box_said_not";
  return state === "received" ? "box_said_waits" : "box_said";
};

/** Why the file waits for a person. */
function Asked({ item: { question } }: { item: InboxItem }) {
  const { text, place } = useApp();
  const { t } = text;
  const { nameOf } = useInboxWords();
  if (question?.kind === "moved")
    return <p>{t("box_q_moved", { folder: question.to_folder, name: nameOf(question.to_person) })}</p>;
  if (question?.kind === "original") return <p>{t("box_q_original")}</p>;
  if (!question?.named_at) return <p>{t("box_q_health")}</p>;
  const by = question.named_by ?? t("log_a_client");
  return <p>{t("box_q_named", { by, when: formatDay(question.named_at, place) })}</p>;
}

type WhoseProps = { item: InboxItem; off: boolean; send: (input: IntakeDecisionInput) => Promise<unknown> };
/** Both answers together, and nobody is chosen at the start. */
function WhoseIsIt({ item, off, send }: WhoseProps) {
  const { t } = useApp().text;
  const { subjects } = useInboxWords();
  const asked = item.question !== null;
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState("");
  const [health, setHealth] = useState<"" | "yes" | "no">("");
  if (!asked && !open)
    return (
      <div className="actions">
        <Button words={t(item.unsorted ? "box_say_whose" : "box_change_whose")} press={() => setOpen(true)} />
      </div>
    );
  const person = subjects.find(({ id }) => id === subject);
  const closed = health === "yes" && person !== undefined && !(person.health.read && person.health.write);
  return (
    <div className="panel fields">
      <Pick
        label={t("box_whose")}
        value={subject}
        options={[{ value: "", name: t("box_nobody") }, ...subjects.map(({ id, name }) => ({ value: id, name }))]}
        onChange={setSubject}
      />
      <div className="field wide">
        <p>{t("box_health")}</p>
        <Choice
          label={t("box_health")}
          options={[
            { value: "yes", name: t("yes") },
            { value: "no", name: t("pro_no") },
          ]}
          value={health}
          choose={setHealth}
        />
      </div>
      {closed && <Problem>{t("box_off_health")}</Problem>}
      {health === "yes" && person && !closed && <Note>{t("box_then_health", { name: person.name })}</Note>}
      {health === "no" && <Note>{t("box_then_all")}</Note>}
      <div className="actions">
        <Button
          words={t(asked ? "box_let_read" : "save")}
          off={off || !person || health === "" || closed}
          press={async () => {
            const sent = await send({
              ...{ answer: "sort", expected_version: item.row_version, subject, health: health === "yes" },
            });
            if (!sent) return;
            setOpen(false);
            setSubject("");
            setHealth("");
          }}
        />
      </div>
    </div>
  );
}
