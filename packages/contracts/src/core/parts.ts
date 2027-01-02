// Parts that more than one file of this folder uses.
import * as z from "zod";
import { Count, Id, Label, object } from "../base.ts";

export { Title } from "../base.ts";

export const BUCKETS = [
  "needs_attention",
  "overdue",
  "due_today",
  "waiting_on_others",
  "approval_needed",
  "active_reminders",
  "agenda_today",
  "pending_writeback",
  "processing_failures",
] as const;
export const counts = object(
  Object.fromEntries(BUCKETS.map((b) => [b, Count])) as Record<(typeof BUCKETS)[number], typeof Count>,
);
export const Service = z.string().regex(/^SVC-(0[1-9]|1[0-3])$/);
export const Action = object({
  label_key: z.string().regex(/^[a-z_.]{1,100}$/),
  kind: z.string().regex(/^[a-z_]{1,64}$/),
});
/** Where the button of a row leads, so that its words can name it */
export const Opens = object({
  kind: z.enum([
    "proposal",
    "claim",
    "renewal",
    "amount",
    "appointment",
    "difference",
    "item",
    "file",
    "link",
    "line",
    "source",
  ]),
  id: Id.describe(
    "The proposal, the statement, the event (renewal, amount, appointment, difference), the open item, the item of the Inbox, the link, the exception line or the source",
  ),
}).describe("Left out when the row leads nowhere");
/** A word of the stored vocabulary, as in a kind or a state */
export const Word = z.string().regex(/^[a-z_]{1,64}$/);

/** Beside an item in every list. A reader shows it as not verified */
export const SaidThrough = Label.optional().describe(
  "The client through which it was said. Not verified. Left out once the person confirms it or a document says the same, and for every other record",
);
