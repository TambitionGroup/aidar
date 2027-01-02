// One item of the ordered list, on Today and in the attention list. The service sets the order and the words.
import { formatDay, formatTime } from "./format.ts";
import { Icon } from "./icons.tsx";
import { wayTo } from "./opens.ts";
import { Chip, iconOf, Link, Outside, toneOf, useApp } from "./parts.tsx";
import { activityPath, attentionPath, type Bucket, itemPath, originalAddress, reviewPath } from "./route.ts";
import type { TextKey } from "./text.ts";
import type { Item, OnToday, Unfiled, UnfiledMore } from "./types.ts";

type Target = Pick<Item, "next_action" | "record_id" | "opens">;
/** What these name is no record: a failure and a line of the exceptions. */
const ELSEWHERE: Record<string, string> = {
  open_failure: "/sources", // what is known about a failure stands with its source
  close_line: activityPath("exceptions"),
};
export const hasPage = ({ next_action }: Target): boolean => !(next_action && next_action.kind in ELSEWHERE);
/** The words on the button of an item. */
export function useButton() {
  const { t, word } = useApp().text;
  return ({ opens, next_action }: Target): string =>
    opens ? t(`opens_${opens.kind}`) : (next_action && word(next_action.label_key)) || t("open");
}
export function targetOf({ next_action, record_id, opens }: Target): string {
  const named = opens && wayTo(opens);
  if (named) return named;
  const elsewhere = next_action && ELSEWHERE[next_action.kind];
  if (elsewhere) return elsewhere;
  return next_action?.kind === "review_claim" ? reviewPath("claim", record_id) : itemPath(record_id);
}

function useWhen() {
  const { text, place } = useApp();
  return ({ deadline, starts_at, ends_at }: Item): string => {
    if (starts_at) {
      const end = ends_at ? `–${formatTime(ends_at, place.zone, place.locale)}` : "";
      return text.t("at", { when: formatDay(starts_at, place) + end });
    }
    return deadline ? text.t("due", { when: formatDay(deadline, place) }) : text.t("no_deadline");
  };
}

/** Who told Aidar, beside the title of an item that no person has confirmed yet. */
export function SaidThrough({ client }: { client: string | null | undefined }) {
  const { t } = useApp().text;
  return client ? <small className="block">{t("task_said_through", { name: client })}</small> : null;
}

export function ShortRow({ item }: { item: Item }) {
  const { text } = useApp();
  const tone = toneOf(item.status);
  const icon = iconOf(tone);
  return (
    <li>
      <Link className="row" to={targetOf(item)} from="needs_attention">
        <span className="rank">{item.rank}</span>
        <span className="row-body">
          <strong>{text.title(item.title)}</strong> <SaidThrough client={item.said_through} />
          <span>{text.phrase(item.reason)}</span>
        </span>
        <span className={`tone-${tone} row-state`} role="img" aria-label={text.word(`status.${item.status}`)}>
          {icon ? <Icon name={icon} /> : text.word(`status.${item.status}`)}
        </span>
      </Link>
    </li>
  );
}

export function FullRow({ item, from }: { item: Item; from: Bucket }) {
  const { text } = useApp();
  const when = useWhen();
  const about = [when(item), text.service(item.service)].filter(Boolean).join(" · ");
  return (
    <li>
      <Link className="row" to={targetOf(item)} from={from}>
        <span className="rank">{item.rank}</span>
        <span className="row-body">
          <strong>{text.title(item.title)}</strong> <SaidThrough client={item.said_through} />
          <span>{about}</span>
          <span>{text.phrase(item.reason)}</span>
          <span className="tags">
            {item.buckets
              .filter((bucket) => bucket !== "needs_attention")
              .map((bucket) => (
                <span className="tag" key={bucket}>
                  {text.t(`c_${bucket}` as TextKey)}
                </span>
              ))}
          </span>
        </span>
        <span className="row-state">
          <Chip tone={toneOf(item.status)} bare>
            {text.word(`status.${item.status}`)}
          </Chip>
        </span>
      </Link>
    </li>
  );
}

/** They stand before everything else. One about health says nothing of what it is about. */
export function UrgentLines({ lines, from = null }: { lines: OnToday[] | undefined; from?: Bucket | null }) {
  const { t } = useApp().text;
  return lines?.map((line) => (
    <Link key={line.id} className="line tone-overdue" to={itemPath(line.record_id)} from={from} data-urgent>
      <Icon name="overdue" size={16} />
      <span>
        <b>{t(line.area === "vehicle" ? "urg_vehicle" : "urg_health")}</b>
      </span>
      <Icon name="chevron" size={14} />
    </Link>
  ));
}

/** An item that a source marked urgent and that could not be filed. It never says what the item is about. */
export function UnfiledLines({ lines }: { lines: Unfiled[] | undefined }) {
  const { text } = useApp();
  return lines?.map((line) => (
    <Outside key={line.exception_id} className="line tone-overdue" href={originalAddress(line.evidence)}>
      <Icon name="overdue" size={16} />
      <span>{text.word(line.text_key)}</span>
      <Icon name="external" size={14} />
    </Outside>
  ));
}
/** Everybody can send a mail that calls itself urgent. So Today has three lines of a mailbox, and a number for the others. */
export function UnfiledMoreLines({ lines }: { lines: UnfiledMore[] | undefined }) {
  const { t } = useApp().text;
  return lines?.map(({ source_id, source_alias: source, count }) => (
    <Link key={source_id} className="line tone-overdue" to={attentionPath("needs_attention")}>
      <Icon name="overdue" size={16} />
      <span>{t(count === 1 ? "unfiled_one_more" : "unfiled_more", { count, source })}</span>
      <Icon name="chevron" size={14} />
    </Link>
  ));
}
