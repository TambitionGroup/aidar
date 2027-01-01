// Parts that more than one file of this folder uses.
import * as z from "zod";
import { Count, object, Text } from "../base.ts";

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
export const Title = z.union([object({ text: Text }), object({ neutral_key: z.string().regex(/^[a-z_.]{1,100}$/) })]);
export const Service = z.string().regex(/^SVC-(0[1-9]|1[0-3])$/);
export const Action = object({
  label_key: z.string().regex(/^[a-z_.]{1,100}$/),
  kind: z.string().regex(/^[a-z_]{1,64}$/),
});
/** A word of the stored vocabulary, as in a kind or a state */
export const Word = z.string().regex(/^[a-z_]{1,64}$/);
