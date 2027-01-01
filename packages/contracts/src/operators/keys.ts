// The request keys of an operator (External Operator Contracts 03). The same thing always gets the same key, so a second
// delivery is recognised and a lost answer can be looked up. The packs print the patterns, the simulated operator uses
// them, and a person or an AI can build each key by hand.
type Key = { pattern: string; use: string; example: Record<string, string | number> };

const DIGEST = "6b1f0c9a42d7e853"; // the last characters, as in a real key
const KEY = {
  mail_event: {
    pattern: "{role}/event/{binding}/{reference}/{attachment}/{revision}",
    use: "submit_event. attachment is - for the mail itself. revision is 1, and rises when the same message is read again under a new attempt.",
    example: { role: "R1", binding: "b-7", reference: "m-20", attachment: "-", revision: 1 },
  },
  mail_mark: {
    pattern: "{role}/mark/{binding}/{reference}/{attachment}/{revision}",
    use: "submit_event with an urgent mark, which is always sent apart from a fact of the same mail. The parts are those of the key of an event.",
    example: { role: "R1", binding: "b-7", reference: "m-20", attachment: "-", revision: 1 },
  },
  slot_coverage: {
    pattern: "{role}/coverage/{binding}/{folder_class}/{policy}/{date}/{hour}",
    use: "report_coverage of a slot. policy is policy_digest of get_context, hour is the slot, such as 09.",
    example: { role: "R2", binding: "b-3", folder_class: "inbox", policy: DIGEST, date: "2027-03-13", hour: "09" },
  },
  calendar: {
    pattern: "{role}/calendar/{binding}/{policy}/{date}/{hour}/{mode}/{part}",
    use: "report_calendar. mode is list or check, part the number of the part from 1, also for the answers to missing entries.",
    example: { role: "R2", binding: "b-5", policy: DIGEST, date: "2027-03-13", hour: "09", mode: "list", part: 1 },
  },
  tasks: {
    pattern: "{role}/tasks/{binding}/{policy}/{date}/{hour}/{mode}/{part}",
    use: "report_tasks. mode is list or check, part the number of the part from 1, also for the answers to missing tasks.",
    example: { role: "R2", binding: "b-6", policy: DIGEST, date: "2027-03-13", hour: "08", mode: "list", part: 1 },
  },
  event_coverage: {
    pattern: "{role}/coverage/{binding}/{folder_class}/{reference}/{attempt}",
    use: "report_coverage of one message. attempt is 1, or next_attempt of get_context. For a notification that names no message its own reference stands here, with attempt 1.",
    example: { role: "R1", binding: "b-7", folder_class: "inbox", reference: "m-20", attempt: 1 },
  },
  event_range: {
    pattern: "{role}/range/{binding}/{folder_class}/{reference}/{attempt}",
    use: "report_coverage of the range that closes notifications without a message. reference is the notification or message that started this run. attempt is 1. Before a later one ask get_receipt: a completed range is not read again, and after any other outcome the number rises by one.",
    example: { role: "R1", binding: "b-7", folder_class: "inbox", reference: "n-41", attempt: 1 },
  },
  closing: {
    pattern: "{role}/close/{kind}/{date}/{event_ref}",
    use: "close_run. event_ref is the slot hour for a slot, the reference of the notification for an event, the edition for a brief, and the read request for a reading on request.",
    example: { role: "R2", kind: "mail_slot", date: "2027-03-13", event_ref: "09" },
  },
  brief: {
    pattern: "{role}/brief/{scope}/{date}/{edition}",
    use: "publish_brief.",
    example: { role: "R3", scope: "personal", date: "2027-03-13", edition: "original" },
  },
  effect: {
    pattern: "{role}/effect/{effect}/{attempt}/{check}/{read}",
    use: "report_effect. check is the number of the check, - for a write. read is the time of the reading after it in UTC, - without one.",
    example: { role: "R4", effect: "e-5", attempt: 1, check: "-", read: "20270313T130500Z" },
  },
  intake_claim: {
    pattern: "{role}/claim/{reference}/{date}/{number}",
    use: "claim_intake. reference is what you name: the destination, the intake_id, the provider_ref or the name. number counts your claims of it on this day from 1. The same key again only renews the lease that it gave.",
    example: { role: "R5", reference: "d-2", date: "2027-03-13", number: 1 },
  },
  intake_findings: {
    pattern: "{role}/findings/{intake}/{revision}/{lease}",
    use: "submit_findings. revision is the expected revision, lease the generation of the lease.",
    example: { role: "R5", intake: "i-9", revision: "4", lease: 2 },
  },
  meeting_claims: {
    pattern: "{role}/claims/{binding}/{reference}/{digest}",
    use: "submit_meeting_claims. digest is the digest of the revision of the note.",
    example: { role: "R6", binding: "b-9", reference: "n-31", digest: DIGEST },
  },
  reading_coverage: {
    pattern: "{role}/coverage/{request}/{binding}/{folder_class}",
    use: "report_coverage of a reading on request. request is the read request.",
    example: { role: "R10", request: "q-2", binding: "b-3", folder_class: "inbox" },
  },
} satisfies Record<string, Key>;

export type KeyName = keyof typeof KEY;
export const KEYS: Record<KeyName, Key> = KEY;

/**
 * Of a longer part a key takes the last characters, because the references of one mailbox can begin alike. Two parts with
 * the same end give the same key with other content, which Aidar answers with CONFLICT_KEY and never with a receipt.
 */
export const LONGEST: Record<string, number> = {
  reference: 120,
  event_ref: 120,
  attachment: 20,
  policy: 16,
  digest: 16,
};

/** The parts that a provider names. A character that a key does not allow becomes a tilde, and nothing reads it back. */
const REFERENCES = ["reference", "event_ref", "attachment"];

export function requestKey(name: KeyName, parts: Record<string, string | number>): string {
  return KEYS[name].pattern.replace(/\{(\w+)\}/g, (_all, part: string) => {
    const given = String(parts[part] ?? "");
    const value = REFERENCES.includes(part) ? given.replace(/[^A-Za-z0-9_.:~-]/g, "~") : given;
    // The stroke divides the parts and is allowed in none of them.
    if (!/^[A-Za-z0-9_.:~-]+$/.test(value)) throw new Error(`${name}: ${part} is missing or not allowed`);
    return value.slice(-(LONGEST[part] ?? value.length));
  });
}
