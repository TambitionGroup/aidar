// What the button of a row opens. Its words name that, and never say only "Decide" (UX 04).
import { activityPath, itemPath, reviewPath, taskPath } from "./route.ts";
import type { Opens } from "./types.ts";

/** Null for what has no page yet: the row then leads to its record. */
export function wayTo({ kind, id }: Opens): string | null {
  switch (kind) {
    case "claim":
      return reviewPath("claim", id);
    case "item":
      return taskPath(id);
    case "line":
      return activityPath("exceptions");
    case "source":
      return "/sources";
    case "file":
    case "link":
      return null;
    default:
      return itemPath(id); // an event, and until PA-02 also a proposal: the page of a record shows its values
  }
}
