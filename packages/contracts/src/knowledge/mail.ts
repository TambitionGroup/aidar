// A reading of mail on request (section 05C and 07, step XO-08): the press of a person, the external task that it starts,
// and what the run of that task claims. Aidar itself never reads a mailbox. Owned by the thread for sources and knowledge.
import * as z from "zod";
import {
  FolderClass,
  Id,
  Instant,
  Label,
  OpenMessages,
  object,
  Provider,
  Reference,
  RequestKey,
  Total,
} from "../base.ts";

/** The one address a task can have. The host is fixed in the service too, and only the part trig_... is stored. */
export const TASK_ADDRESS =
  /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/(trig_[A-Za-z0-9]{8,100})\/fire$/;
export const MAIL_READ_MAX = 50;

const request = { request_id: Id, provider: Provider, asked_at: Instant };
const Result = object({
  read: Total.describe("Messages that the run has read, also those that Aidar knew already"),
  entries: Total.describe("New or changed entries"),
  held: Total.describe("Entries that are held and not in effect"),
  more: z.boolean().describe("More new mail is left. Another press goes on from there"),
  covered: z
    .array(
      object({
        connection_id: Id,
        alias: Label,
        through: Instant.nullable().describe("Its mail is covered up to this time. Null while nothing is covered"),
      }),
    )
    .describe("The accounts of this request"),
});
const mailRead = <More extends z.ZodRawShape>(more: More) =>
  z
    .discriminatedUnion("state", [
      object({
        ...request,
        state: z.literal("not_started"),
        reason: z.enum(["refused", "limited", "unavailable"]),
        ...{ run_url: z.null(), result: z.null() },
        ...more,
      }),
      object({
        ...request,
        state: z.enum(["asked", "not_begun", "reading", "done", "done_with_gaps", "not_finished", "uncertain"]),
        reason: z.null(),
        run_url: z
          .string()
          .regex(/^https:\/\/claude\.ai\/[\x21-\x7e]{1,500}$/)
          .nullable(),
        result: Result.nullable().describe("Null until the run has reported"),
        ...more,
      }),
    ])
    .describe("The state is computed when it is read. Aidar never starts again by itself");

export const MailReadInput = object({ provider: Provider });
export const MailRead = mailRead({});
export const MailPress = mailRead({
  already_open: z.boolean().describe("An earlier request was still open, so nothing was started"),
  receipt_id: Id,
  committed_at: Instant,
});

const Button = object({
  state: z
    .enum(["ready", "busy", "set_up_needed"])
    .describe("busy: a request is open. set_up_needed: the task is not entered, or its client is no longer connected"),
  last: MailRead.nullable(),
});
export const MailButtons = object({ google: Button.optional(), microsoft: Button.optional() })
  .refine((buttons) => Object.keys(buttons).length > 0, "at least one provider")
  .meta({
    minProperties: 1,
    description: "One for each provider at which the person has a mail connection. Left out without any",
  });

export const MailReaderInput = object({
  address: z.string().regex(TASK_ADDRESS).describe("The address of the task, as the vendor shows it").optional(),
  token: z
    .string()
    .regex(/^[\x21-\x7e]{40,500}$/)
    .meta({ writeOnly: true, description: "It can start this one task. It is stored encrypted and never returned" })
    .optional(),
  client: Id.describe("The connected client that the task uses. It becomes the writer of mail_request"),
})
  .superRefine(({ address, token }, context) => {
    if ((address === undefined) !== (token === undefined))
      context.addIssue({ code: "custom", path: [address === undefined ? "address" : "token"], input: undefined });
  })
  .meta({
    dependentRequired: { address: ["token"], token: ["address"] },
    description: "Without address and token only the client changes, and the task that is set up stays",
  });
export const MailReader = object({
  set_up_at: Instant,
  client_id: Id.nullable().describe("Null when its access has ended"),
  last_start: object({
    state: z.enum(["sent", "refused", "limited", "unavailable", "unknown"]),
    at: Instant,
  }).nullable(),
});
export const UnmuteReceipt = object({ receipt_id: Id, source_id: Id, key: Id, committed_at: Instant });
export const MailReaderReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  mail_reader: MailReader.nullable().describe("Null after it was removed. The token itself ends only at the vendor"),
});

// What the run that a press has woken asks for
export const ClaimMailReadInput = object({ request_key: RequestKey });
export const MailReadClaim = object({
  receipt_id: Id,
  committed_at: Instant,
  read_request_id: Id.describe("Name it in submit_event, report_coverage and close_run"),
  lease_until: Instant.describe("Nothing is accepted for this request after it"),
  max_messages: z.literal(MAIL_READ_MAX).describe("In the whole run, the oldest first"),
  folders: z
    .array(
      object({
        binding: Id,
        source_alias: Label,
        folder_class: FolderClass,
        position: Reference.nullable().describe("The range starts here when it is not null"),
        start_from: Instant.describe(
          "Without a position, or when the provider no longer accepts it, read from this time on",
        ),
        open_messages: OpenMessages,
      }),
    )
    .describe("Read these only"),
  left_out: z
    .array(Id)
    .describe("Connections of the request that this client may not read. The run then ends with gaps"),
});
export const NoMailRead = object({ read_request_id: z.null() }).describe("No request is open. End without reading");

export const mailSchemas = {
  ClaimMailReadInput,
  MailPress,
  MailRead,
  MailReadClaim,
  MailReader,
  MailReaderInput,
  MailReaderReceipt,
  UnmuteReceipt,
  MailReadInput,
  NoMailRead,
};

export type MailReadData = z.infer<typeof MailRead>;
export type MailReaderInputData = z.infer<typeof MailReaderInput>;
