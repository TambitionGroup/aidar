// "Propose to my calendar" (UX 21.1, 16.2; ACT-11). It makes a proposal and writes nothing: the card of the proposal
// then waits for the approval.
import { type ReactNode, useState } from "react";
import { Link, useAnswer, useApp, Waiting } from "../parts.tsx";
import { useProposalWords } from "../proposal-words.ts";
import { proposalPath } from "../route.ts";
import { Button, Field, Pick, Problem, Refusal, Said, Sheet } from "../sheet.tsx";
import { useStep } from "../step.ts";
import type { Question } from "../store.ts";
import type { ProposeEntryInput, ProposeEntryReceipt, Source, Sources } from "../types.ts";

type Kind = "event" | "deadline";
type Props = { kind: Kind; id: string; version: number; shown: Question };
export function Propose({ kind, id, version, shown }: Props) {
  const { text, state } = useApp();
  const { t } = text;
  const { off, receipt, refused, clear, act } = useStep<ProposeEntryReceipt>(shown);
  // The version that stood on the page when the sheet was opened, never one that came under it.
  const [open, setOpen] = useState<number | null>(null);
  const path = `/api/v1/records/${kind}/${encodeURIComponent(id)}/calendar-proposals`;
  async function send(input: Omit<ProposeEntryInput, "expected_version">): Promise<void> {
    if (open !== null && (await act(path, { expected_version: open, ...input }))) setOpen(null);
  }
  return (
    <div data-propose>
      {receipt && <Made receipt={receipt} />}
      <div className="actions">
        <Button
          words={t(`prp_${kind}`)}
          off={!state.online}
          press={() => {
            clear();
            setOpen(version);
          }}
        />
      </div>
      {open !== null && (
        <Where kind={kind} off={off} send={send} close={() => setOpen(null)}>
          {refused && <Refusal refused={refused} />}
        </Where>
      )}
    </div>
  );
}

function Made({ receipt }: { receipt: ProposeEntryReceipt }) {
  const { text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const { proposal, missing, operator_available, operator_reason } = receipt;
  const reason = REASONS.find((one) => one === operator_reason);
  return (
    <Said>
      {t("dif_done_send")}{" "}
      <Link className="more" to={proposalPath(proposal)}>
        {t("dif_open_proposal")}
      </Link>{" "}
      {missing.length > 0 && (
        <span className="block">{t("pro_never_fills", { fields: missing.map(words.field).join(", ") })}</span>
      )}{" "}
      {!operator_available && reason && <span className="block">{t(`pro_not_${reason}`)}</span>}
    </Said>
  );
}
const REASONS = ["no_writer", "client_paused", "no_health_right", "target_not_allowed", "text_needed"] as const;

type WhereProps = {
  kind: Kind;
  off: boolean;
  send: (input: Omit<ProposeEntryInput, "expected_version">) => Promise<void>;
  close: () => void;
  children: ReactNode;
};
/** A calendar takes both. A task list takes only a deadline. */
const takes = (kind: Kind, source: Source) =>
  source.write_target?.write_allowed === true &&
  (source.kind === "calendar" || (kind === "deadline" && source.kind === "tasks"));
function Where({ kind, off, send, close, children }: WhereProps) {
  const { t } = useApp().text;
  const { value, failure, again } = useAnswer<Sources>({ path: "/api/v1/sources" });
  const [chosen, setChosen] = useState("");
  const [words, setWords] = useState("");
  const [unchosen, setUnchosen] = useState(false);
  const targets = value?.data.sources.filter((source) => takes(kind, source)) ?? [];
  const only = targets.length === 1 ? targets[0]?.source_id : undefined;
  const target = targets.some(({ source_id }) => source_id === chosen) ? chosen : (only ?? "");
  const save = () => {
    if (off || targets.length === 0) return;
    setUnchosen(!target);
    const said = words.trim();
    if (target) void send({ target, ...(said && { text: said }) });
  };
  return (
    <Sheet title={t(`prp_${kind}`)} onSubmit={save} onClose={close}>
      {!value ? (
        <Waiting failure={failure} retry={again} />
      ) : targets.length === 0 ? (
        <p>
          {t(`prp_none_${kind}`)}{" "}
          <Link className="more" to="/sources">
            {t("pro_open_sources")}
          </Link>
        </p>
      ) : (
        <>
          <p>{t("prp_mean")}</p>
          <Pick
            label={t("pro_target")}
            value={target}
            options={[
              ...(only ? [] : [{ value: "", name: t("pro_choose") }]),
              ...targets.map(({ source_id, write_target, alias }) => ({
                value: source_id,
                name: write_target?.list_name ?? alias,
              })),
            ]}
            onChange={setChosen}
          />
          <Field long label={t("prp_text")} value={words} onChange={setWords} />
          {unchosen && !target ? <Problem>{t("prp_where")}</Problem> : children}
          <div className="actions">
            <button type="submit" className="button primary" aria-disabled={off || undefined}>
              {t("prp_go")}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
