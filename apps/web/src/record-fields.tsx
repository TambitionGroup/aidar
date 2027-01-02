// The fields of the form of a record, as record-form.ts names them.
import type { ReactNode } from "react";
import type { Draft } from "./draft.ts";
import { useApp } from "./parts.tsx";
import { useProposalWords } from "./proposal-words.ts";
import { type Line, more, packed, type Row, rowsOf, type Shape } from "./record-form.ts";
import { type Picked, RecordPick } from "./record-pick.tsx";
import { Field, Pick } from "./sheet.tsx";
import type { TextKey } from "./text.ts";

const PARTS = ["timeline", "decision", "obstacle", "fix", "open_question"];
const TYPES = [
  ...["compliance", "identity_document", "warranty", "return", "bill", "contract"],
  ...["health", "appointment", "birthday", "contact", "points"],
];
type Choices = { id: string; title: string }[];
type FieldsProps = {
  lines: readonly Line[];
  draft: Draft;
  /** The records that the form itself offers for a field of this name: the present one first. */
  records: (name: string) => Choices;
  picked: Picked;
};
export function RecordFields({ lines, draft, records, picked }: FieldsProps) {
  return lines.map(([name, shape]) => <One key={name} {...{ name, shape, draft, records, picked }} />);
}
function One({
  name,
  shape,
  draft: { form, put },
  records,
  picked,
}: Omit<FieldsProps, "lines"> & { name: string; shape: Shape }) {
  const { state, text } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const label = words.label(name);
  const own = { label, value: form[name] ?? "", onChange: put(name) };
  const rest = (part: string) => ({ value: form[more(name, part)] ?? "", onChange: put(more(name, part)) });
  const pick = (values: readonly string[], prefix: string): ReactNode => (
    <Pick
      {...own}
      options={[
        { value: "", name: t("not_recorded") },
        ...values.map((value) => ({ value, name: t(`${prefix}${value}` as TextKey) })),
      ]}
    />
  );
  const among = (choices: Choices): ReactNode => (
    <Pick
      {...own}
      options={[
        { value: "", name: t("not_recorded") },
        ...choices.map(({ id, title }) => ({ value: id, name: title })),
      ]}
    />
  );
  switch (shape) {
    case "long":
      return <Field {...own} long />;
    case "day":
      return <Field {...own} type="date" />;
    case "moment":
      return (
        <div className="field-pair">
          <Field {...own} type="date" />
          <Field {...rest("time")} label={t("pro_time_of")} type="time" />
        </div>
      );
    case "number":
    case "year":
      return <Field {...own} inputMode="decimal" />;
    case "money":
      return (
        <div className="field-pair">
          <Field {...own} inputMode="decimal" />
          <Field {...rest("currency")} label={t("task_currency")} />
        </div>
      );
    case "yes":
      return pick(["yes", "no"], "pro_");
    case "person":
      return among((state.session?.subjects ?? []).map(({ id, name: title }) => ({ id, title })));
    case "service":
      return among(
        Array.from({ length: 13 }, (_, at) => ({
          id: `SVC-${`${at + 1}`.padStart(2, "0")}`,
          title: text.serviceAt(at + 1).name,
        })),
      );
    case "record":
      return <RecordPick {...{ name, picked }} value={own.value} onChange={own.onChange} held={records(name)} />;
    case "case_part":
      return pick(PARTS, "part_");
    case "type":
      return pick(TYPES, "date_type_");
    case "signed":
      return pick(["yes", "no", "not_said"], "signed_");
    case "class":
      return pick(["business_candidate", "commuting", "business_documented"], "class_");
    case "repeats":
      return (
        <div className="field-pair">
          <Field {...own} label={t("task_every")} inputMode="numeric" />
          <Pick
            {...rest("unit")}
            label={t("task_unit")}
            options={(["day", "week", "month", "year"] as const).map((value) => ({ value, name: t(`unit_${value}`) }))}
          />
          <Pick
            {...rest("from")}
            label={t("task_from")}
            options={(["due", "done"] as const).map((value) => ({ value, name: t(`from_${value}`) }))}
          />
        </div>
      );
    case "birthday":
      return (
        <div className="field-pair">
          <Field {...rest("day")} label={t("pro_birth_day")} inputMode="numeric" />
          <Field {...own} label={t("pro_birth_month")} inputMode="numeric" />
          <Field {...rest("year")} label={t("pro_birth_year")} inputMode="numeric" />
        </div>
      );
    case "triggers":
    case "expiries":
      return <Rows {...{ name, shape }} value={own.value} onChange={own.onChange} />;
    default:
      return <Field {...own} />;
  }
}

/** One line more than there are, so that another one can be added. */
function Rows({
  name,
  shape,
  value,
  onChange,
}: {
  name: string;
  shape: Shape;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useApp().text;
  const words = useProposalWords();
  const rows = rowsOf(value);
  const first = shape === "triggers" ? "words" : "amount";
  const put = (at: number, change: Partial<Row>) => {
    const next = [...rows, { on: "" }].map((row, place) => (place === at ? { ...row, ...change } : row));
    onChange(packed(next.filter((row) => row.on || row.words || row.amount)));
  };
  return (
    <fieldset className="field wide rows">
      <legend>{words.label(name)}</legend>
      {[...rows, { on: "" } as Row].map((row, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a line has no name of its own, and its place is its number.
        <div key={at} className="field-pair">
          <Field
            label={`${t(first === "words" ? "pro_words" : "task_amount")} ${at + 1}`}
            value={row[first] ?? ""}
            onChange={(typed) => put(at, { [first]: typed })}
          />
          <Field
            label={`${words.label("on")} ${at + 1}`}
            type="date"
            value={row.on}
            onChange={(on) => put(at, { on })}
          />
        </div>
      ))}
    </fieldset>
  );
}
