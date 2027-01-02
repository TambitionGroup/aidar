// A sheet over the page, with a form in it, and the fields of a form.
import {
  type CSSProperties,
  type FormEvent,
  type HTMLAttributes,
  type ReactNode,
  useEffect,
  useId,
  useRef,
} from "react";
import type { FailureCode, Issue } from "./api.ts";
import { Icon } from "./icons.tsx";
import { useApp } from "./parts.tsx";
import { isUnsure } from "./store.ts";

type DialogProps = {
  title: string;
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};
/** A sheet over the page. Escape, the button and a press beside it close it. */
export function Dialog({ title, onClose, className = "sheet", style, children }: DialogProps) {
  const { t } = useApp().text;
  const heading = useId();
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the Escape key arrives as the cancel event.
    <dialog
      ref={(dialog) => {
        sheet.current = dialog;
        if (dialog && !dialog.open) dialog.showModal();
      }}
      className={className}
      style={style}
      aria-labelledby={heading}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === sheet.current && onClose()}
    >
      <div className="sheet-body">
        <div className="panel-head">
          <h2 id={heading}>{title}</h2>
          <button type="button" className="round" aria-label={t("close")} onClick={onClose}>
            <Icon name="close" size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

type SheetProps = { title: string; onSubmit: () => void; onClose: () => void; children: ReactNode };
/** A sheet with a form in it. */
export const Sheet = ({ title, onSubmit, onClose, children }: SheetProps) => (
  <Dialog title={title} onClose={onClose}>
    <form
      className="fields"
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  </Dialog>
);

/** The forms on the page that hold something typed and not sent. A sheet needs none: nothing below it can be pressed. */
const typed = new Set<object>();
export const hasUnsent = (): boolean => typed.size > 0;
export function useUnsent(holds: boolean): void {
  useEffect(() => {
    if (!holds) return;
    const form = {};
    typed.add(form);
    return () => {
      typed.delete(form);
    };
  }, [holds]);
}

type FieldProps = {
  label: string;
  type?: "text" | "date" | "time";
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  /** For a text of some sentences. */
  long?: boolean;
};
export function Field({ label, type = "text", value, onChange, min, max, inputMode, long = false }: FieldProps) {
  const id = useId();
  return (
    <div className={long ? "field wide" : "field"}>
      <label htmlFor={id}>{label}</label>
      {long ? (
        <textarea {...{ id, value }} rows={3} onChange={({ target }) => onChange(target.value)} />
      ) : (
        <input {...{ id, type, value, min, max, inputMode }} onChange={({ target }) => onChange(target.value)} />
      )}
    </div>
  );
}
type PickProps = {
  label: string;
  value: string;
  options: { value: string; name: string }[];
  onChange: (value: string) => void;
};
export function Pick({ label, value, options, onChange }: PickProps) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={({ target }) => onChange(target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

export type Refused = { failure: FailureCode; issues: Issue[]; current: Record<string, unknown> };
/** Why a change was not taken: the outcome is not known, or the reasons of the service in words. */
export function Refusal({ refused: { failure, issues }, children }: { refused: Refused; children?: ReactNode }) {
  const { text } = useApp();
  const { t } = text;
  const reasons = [...new Set(issues.map(({ reason }) => text.word(reason)))].filter(Boolean);
  const moved = failure === "STALE_VERSION" || failure === "NOT_FOUND";
  const said = isUnsure(failure)
    ? [t("outcome_unknown")]
    : [t("not_saved_change"), ...reasons, moved && !children && t("amount_moved")];
  return (
    <Problem>
      {said.filter(Boolean).join(" ")} {children}
    </Problem>
  );
}
export const Problem = ({ children }: { children: ReactNode }) => (
  <p className="line tone-failed" role="alert">
    <Icon name="failed" size={16} />
    <span>{children}</span>
  </p>
);
/** What a change did, in the place where a refusal would stand. */
export const Said = ({ children }: { children: ReactNode }) => (
  <div className="line tone-ok" role="status">
    <Icon name="check" size={16} />
    <span>{children}</span>
  </div>
);

/** One step of a page. It stays readable while it cannot be taken. */
export function Button({ words, press, off = false }: { words: string; press: () => void; off?: boolean }) {
  return (
    <button type="button" className="button" aria-disabled={off || undefined} onClick={() => !off && press()}>
      {words}
    </button>
  );
}
