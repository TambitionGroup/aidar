// A screen that stands on one answer of the service: before it arrives, when it is refused and when only a copy is left.
import type { ReactNode } from "react";
import type { FailureCode } from "../api.ts";
import { Icon } from "../icons.tsx";
import { type Asked, Screen, SubHeader, useApp, Waiting } from "../parts.tsx";
import { NotFound } from "./plain.tsx";

/** The address opens nothing for this person. The screen says the same for each reason. */
export const isClosed = (failure: FailureCode | undefined): boolean =>
  failure !== undefined && ["NOT_FOUND", "INVALID", "DENIED"].includes(failure);

export function OlderCopy({ failure }: { failure: FailureCode | undefined }) {
  const { t } = useApp().text;
  if (!failure) return null;
  return (
    <p className="line tone-stale" role="status">
      <Icon name="stale" size={16} />
      <span>{t(failure === "OFFLINE" ? "offline_title" : "failed_title")}</span>
    </p>
  );
}

type Props<Value> = {
  answer: Asked<Value>;
  tab: string;
  /** The heading before the answer, and the heading with it. */
  title: string;
  head?: (value: Value) => { title?: string; sub?: ReactNode };
  back: string;
  /** What stays in its place while another question is answered. */
  above?: ReactNode;
  children: (value: Value) => ReactNode;
};
export function Answered<Value>({ answer, tab, title, head, back, above, children }: Props<Value>) {
  const { value, failure, again } = answer;
  if (isClosed(failure)) return <NotFound />;
  const header = <SubHeader title={title} back={back} {...(value !== undefined && head?.(value))} />;
  return (
    <Screen tab={tab} header={header}>
      {above}
      {value === undefined ? (
        <Waiting failure={failure} retry={again} />
      ) : (
        <>
          <OlderCopy failure={failure} />
          {children(value)}
        </>
      )}
    </Screen>
  );
}
