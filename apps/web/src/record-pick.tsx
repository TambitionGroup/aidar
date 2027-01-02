// A field that names a vehicle, a contract, a case or a trip (API 04, POST /records/choices). The list comes from the
// service, and a search makes a long one shorter.
import { useEffect, useState } from "react";
import { formatDate } from "./format.ts";
import { Note, useApp } from "./parts.tsx";
import { useProposalWords } from "./proposal-words.ts";
import { Button, Field, Pick } from "./sheet.tsx";
import type { RecordChoice } from "./types.ts";

/** The records that were chosen on a form, so that the form knows their titles and who can see the entry. */
export type Picked = { of: (id: string | undefined) => RecordChoice | undefined; add: (one: RecordChoice) => void };
export function usePicked(): Picked {
  const [all, setAll] = useState<Record<string, RecordChoice>>({});
  return {
    of: (id) => (id ? all[id] : undefined),
    add: (one) => setAll((before) => ({ ...before, [one.id]: one })),
  };
}

const TYPING = 400;
const LONGEST = 100;
type Found = { choices: readonly RecordChoice[]; more: boolean } | "reading" | "failed";
type Props = {
  /** The name of the field is the kind of the record. */
  name: string;
  value: string;
  onChange: (id: string) => void;
  /** What the form offers by itself: the present record first. */
  held: readonly { id: string; title: string }[];
  picked: Picked;
};
export function RecordPick({ name, value, onChange, held, picked }: Props) {
  const { store, text, place } = useApp();
  const { t } = text;
  const words = useProposalWords();
  const [typed, setTyped] = useState("");
  const [long, setLong] = useState(false);
  const [found, setFound] = useState<Found>("reading");
  const [tries, setTries] = useState(0);
  const search = typed.trim().slice(0, LONGEST);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another try asks the same question again.
  useEffect(() => {
    let wanted = true;
    const ask = async () => {
      const body = { kind: name, ...(search && { search }) };
      const sent = await store.look<{ choices: RecordChoice[]; more: boolean }>({
        ...{ path: "/api/v1/records/choices", body },
      });
      if (!wanted) return;
      if (!sent || "failure" in sent) return setFound("failed");
      setFound(sent.value);
      if (sent.value.more) setLong(true);
    };
    const wait = setTimeout(() => void ask(), search ? TYPING : 0);
    return () => {
      wanted = false;
      clearTimeout(wait);
    };
  }, [store, name, search, tries]);

  const list = typeof found === "string" ? [] : found.choices;
  const said = ({ title, state, date }: RecordChoice) =>
    [
      text.title(title),
      date && formatDate(date, place.zone, place.locale),
      state === "closed" && t(name === "case" ? "pick_closed" : "pick_ended"),
    ]
      .filter(Boolean)
      .join(", ");
  const chosen = picked.of(value);
  const options = [
    ...held.map(({ id, title }) => ({ value: id, name: title })),
    ...(chosen ? [{ value: chosen.id, name: said(chosen) }] : []),
    ...list.map((one) => ({ value: one.id, name: said(one) })),
  ];
  const choose = (id: string) => {
    const one = list.find((choice) => choice.id === id);
    if (one) picked.add(one);
    onChange(id);
  };
  return (
    <>
      <Pick
        label={words.label(name)}
        value={value}
        options={[
          { value: "", name: t("not_recorded") },
          ...options.filter(({ value: id }, at) => options.findIndex((one) => one.value === id) === at),
        ]}
        onChange={choose}
      />
      {long && <Field label={t("pick_search", { field: words.field(name) })} value={typed} onChange={setTyped} />}
      {found === "failed" && (
        <div>
          <p role="status">{t("pick_failed")}</p>
          <div className="actions">
            <Button
              words={t("retry")}
              press={() => {
                setFound("reading");
                setTries((before) => before + 1);
              }}
            />
          </div>
        </div>
      )}
      {typeof found !== "string" && list.length === 0 && <Note>{t(search ? "pick_no_match" : "pick_none")}</Note>}
    </>
  );
}
