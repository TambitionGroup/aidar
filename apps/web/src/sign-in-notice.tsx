// The line on the end of Microsoft sign-in (UX 21.10). It is no item of the day and stands in no count.
import { Icon } from "./icons.tsx";
import { Link, useApp } from "./parts.tsx";
import { SIGN_IN_ENDS } from "./route.ts";
import type { Copy } from "./store.ts";
import type { TextKey } from "./text.ts";
import type { SignInNotice } from "./types.ts";

export const signInNotice = ({ home }: Copy): SignInNotice | null =>
  (home.data as { sign_in_notice?: SignInNotice }).sign_in_notice ?? null;

function lineOf({ days_left: days, level }: SignInNotice): TextKey {
  if (days === null) return "ms_unknown";
  if (level === "ended" || days < 0) return "ms_ended";
  if (days === 0) return "ms_today";
  if (level === "note") return "ms_note";
  return days === 1 ? "ms_soon_one" : "ms_soon";
}

/** `early`: the place of a note, which needs nothing yet. Every later level stands with the notices above the counts. */
export function SignInLine({ copy, early = false }: { copy: Copy; early?: boolean }) {
  const { t } = useApp().text;
  const notice = signInNotice(copy);
  if (!notice || (notice.level === "note") !== early) return null;
  return (
    <Link className="line tone-partial" to={SIGN_IN_ENDS}>
      <Icon name="partial" size={16} />
      <span>{t(lineOf(notice), { count: notice.days_left ?? 0 })}</span>
      <Icon name="chevron" size={14} />
    </Link>
  );
}
