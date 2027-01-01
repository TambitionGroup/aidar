// Proposals with their revisions, attempts and checks, written directly by the container superuser. Test support only.
import { createHash, randomUUID } from "node:crypto";
import type pg from "pg";
import { type Row, Rows } from "./rows.ts";
import type { Actor } from "./seed.ts";

export type Attempt = {
  item?: number;
  attempt?: number;
  revision?: number;
  state: "prepared" | "verified" | "uncertain" | "hold" | "failed";
  ended?: "withdrawn" | "closed" | "moved";
  late?: boolean;
  error?: string;
  wrote?: boolean;
  check?: "absent" | "present" | "different" | "unavailable" | "asked";
  at?: string;
};
export type Given = {
  kind?: string;
  state?: string;
  title?: string;
  content?: Row;
  /** The number of revisions, and the one that a person approved. */
  revisions?: number;
  approved?: number;
  by?: "user" | "client";
  attempts?: Attempt[];
  items?: (Row & { no?: number })[];
  evidence?: string;
} & Row;

const AT = "2027-03-09T10:00:00-05:00";
/** Kinds whose approval changes something at a provider */
const AT_PROVIDER = ["calendar_change", "task_change", "writeback_list"];

export function proposalRows(admin: pg.Client, actor: Actor) {
  const rows = new Rows(admin, { tenant_id: actor.tenant, actor: actor.account });
  async function proposal(given: Given = {}): Promise<string> {
    const {
      kind = "writeback_list",
      state = "proposed",
      title = "Write two things back",
      content = {},
      ...rest
    } = given;
    const { revisions = 1, approved, by = "user", attempts = [], items = [], evidence, ...columns } = rest;
    const { proposal_id } = await rows.make("life.proposal", {
      ...{
        kind,
        state,
        changes_provider: AT_PROVIDER.includes(kind),
        first_proposed_at: AT,
        current_revision_no: revisions,
      },
      ...(kind === "entry" ? { entry_type: "deadline" } : {}),
      ...(kind === "entry" || kind === "rule" ? { owner_account_id: actor.account } : {}),
      ...columns,
    });
    for (let revision_no = 1; revision_no <= revisions; revision_no++) {
      await rows.make("life.proposal_revision", {
        ...{ proposal_id, revision_no, title, made_at: AT, evidence_id: evidence },
        ...{ content: JSON.stringify(content), digest: createHash("sha256").update(title).digest() },
      });
      for (const [i, { no = i + 1, ...item }] of items.entries()) {
        await rows.make("life.proposal_item", {
          ...{ proposal_id, revision_no, item_no: no, writeback_kind: "original_copy", object_kind: "event" },
          ...{ object_ref: `sample-${no}`, content: JSON.stringify({ title: `Item ${no}` }), ...item },
        });
      }
    }
    if (approved) {
      await rows.make("life.proposal_decision", {
        ...{ proposal_id, decision_no: 1, revision_no: approved, decision: "approve" },
        ...{ actor_kind: by, decided_at: AT },
      });
    }
    for (const attempt of attempts) await attemptOf(proposal_id as string, attempt, approved);
    return proposal_id as string;
  }
  async function attemptOf(proposal_id: string, given: Attempt, approved = 1): Promise<string> {
    const { item = 0, attempt = 1, revision = approved, state, ended, late = false, error, wrote, check } = given;
    const { effect_id } = await rows.make("life.effect", {
      ...{ proposal_id, revision_no: revision, item_no: item, attempt_no: attempt, state, wrote },
      ...{ writeback_kind: "original_copy", attempted_action: "{}", recorded_at: given.at ?? AT },
      error_class: error ?? (state === "failed" ? "provider_refused" : null),
      provider_readback: state === "verified" ? "{}" : null,
      ...(ended ? { ended_as: ended, ended_at: AT, late_open: late } : {}),
    });
    if (check) {
      const done = check !== "asked";
      await rows.make("life.effect_check", {
        ...{ effect_id, check_no: 1, asked_at: AT, checked_at: done ? AT : null, outcome: done ? check : null },
      });
    }
    return effect_id as string;
  }
  /** What a person said through a client. */
  async function told(client: string | null, at = AT): Promise<string> {
    const evidence_id = randomUUID();
    await rows.make("source.evidence", {
      ...{ evidence_id, kind: "user_statement", stated_by: actor.account, source_at: at, reported_through: client },
    });
    return evidence_id;
  }
  return { rows, proposal, attemptOf, told };
}
