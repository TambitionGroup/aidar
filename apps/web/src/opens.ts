// What the button of a row opens. Its words name that, and never say only "Decide" (UX 04).
import {
  activityPath,
  enteredPath,
  filePath,
  hasEnteredPage,
  itemPath,
  proposalPath,
  reviewPath,
  taskPath,
} from "./route.ts";
import type { Opens } from "./types.ts";

/** Null for what has no page yet: the row then leads to its record. */
export function wayTo({ kind, id }: Opens): string | null {
  switch (kind) {
    case "claim":
      return reviewPath("claim", id);
    case "item":
      return taskPath(id);
    case "proposal":
      return proposalPath(id);
    case "line":
      return activityPath("exceptions");
    case "source":
      return "/sources";
    case "file":
      return filePath(id);
    case "link":
      return null;
    default:
      return itemPath(id); // an event
  }
}

const ON_A_PAGE = ["event", "case", "decision", "review", "experience"];
/** The page of a record. Null for a kind whose page is not built yet. */
export function recordPath({ kind, id }: { kind: string; id: string }): string | null {
  if (kind === "deadline") return taskPath(id);
  if (hasEnteredPage(kind)) return enteredPath(kind, id);
  return ON_A_PAGE.includes(kind) ? itemPath(id) : null;
}
