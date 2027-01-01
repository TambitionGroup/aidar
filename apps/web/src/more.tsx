// The further pages of one list. When the list changed between two pages, it begins again and says so.
import { useEffect, useState } from "react";
import { useApp } from "./parts.tsx";
import { keyOf } from "./store.ts";

export function useMore<Value>(path: string) {
  const { store, state } = useApp();
  const [known, setKnown] = useState({ path, cursors: [] as string[], again: false });
  const { cursors, again } = known.path === path ? known : { cursors: [] as string[], again: false };
  const question = (cursor: string) => ({ path: `${path}${path.includes("?") ? "&" : "?"}cursor=${cursor}` });
  const slots = cursors.map((cursor) => state.answers[keyOf(question(cursor))]);
  const stale = slots.some((slot) => slot?.failure === "STALE_CURSOR");
  // A change elsewhere on the page drops every further page. The list then stands at its first page again.
  const dropped = cursors.length > 0 && slots.every((slot) => slot === undefined);
  useEffect(() => {
    if (!stale && !dropped) return;
    setKnown({ path, cursors: [], again: stale });
    if (stale) store.open({ path });
  }, [store, path, stale, dropped]);
  const last = slots.at(-1);
  const ask = (cursor: string) => {
    store.open(question(cursor));
    setKnown({ path, again, cursors: cursors.includes(cursor) ? cursors : [...cursors, cursor] });
  };
  return {
    ...{ ask, again, loading: last?.loading === true, failure: stale ? undefined : last?.failure },
    pages: slots.flatMap((slot) => (slot?.value === undefined ? [] : [slot.value as Value])),
  };
}
export type More<Value> = ReturnType<typeof useMore<Value>>;

export function BeganAgain({ more }: { more: { again: boolean } }) {
  const { t } = useApp().text;
  return (
    more.again && (
      <p className="line" role="status">
        {t("log_again")}
      </p>
    )
  );
}
type ButtonProps = { more: Omit<More<unknown>, "pages">; next: string | null };
export function MoreButton({ more: { loading, failure, ask }, next }: ButtonProps) {
  const { state, text } = useApp();
  const { t } = text;
  const blocked = loading || !state.online;
  return (
    <>
      {failure && (
        <p className="line tone-failed" role="alert">
          {t(failure === "OFFLINE" ? "offline_title" : "failed_title")}
        </p>
      )}
      {next && (
        <button
          type="button"
          className="button"
          aria-disabled={blocked || undefined}
          onClick={() => !blocked && ask(next)}
        >
          {t("log_more")}
        </button>
      )}
    </>
  );
}
