// One item of the ordered list, on Today and in the attention list. The service sets the order and the words.
import { formatDay, formatTime } from "./format.ts";
import { Icon } from "./icons.tsx";
import { Chip, iconOf, Link, Outside, toneOf, useApp } from "./parts.tsx";
import { type Bucket, itemPath, originalAddress, reviewPath } from "./route.ts";
import type { TextKey } from "./text.ts";
import type { Item, Unfiled } from "./types.ts";

/** A failure is no record: what is known about it stands with its source. */
export const targetOf = ({ next_action, record_id }: Item): string =>
  next_action?.kind === "open_failure"
    ? "/sources"
    : next_action?.kind === "review_claim"
      ? reviewPath("claim", record_id)
      : itemPath(record_id);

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

export function ShortRow({ item }: { item: Item }) {
  const { text } = useApp();
  const tone = toneOf(item.status);
  const icon = iconOf(tone);
  return (
    <li>
      <Link className="row" to={targetOf(item)} from="needs_attention">
        <span className="rank">{item.rank}</span>
        <span className="row-body">
          <strong>{text.title(item.title)}</strong>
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
          <strong>{text.title(item.title)}</strong>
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
