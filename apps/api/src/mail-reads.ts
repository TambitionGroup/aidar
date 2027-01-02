// A press on a mail button and the task behind it (API contract 05C, Mail reading on request). Aidar reads no mailbox. It
// stores what the person asks for and starts the task of this person once.
import { toRefusal } from "./caller.ts";
import type { UserCall } from "./handlers.ts";
import { type MailRead, OPERATIONS, type Refused, type Stored } from "./operations.ts";
import { keepTask, startTask } from "./task-start.ts";

export async function pressMailButton({ app, person, body, repeatable }: UserCall) {
  const input = body as { provider: string };
  const { result } = await app.data.call(person, OPERATIONS.requestMailRead, { ...repeatable, input });
  if (!("start" in result) || !result.start) return result;

  const outcome = await startTask(app, result.start);
  const { already_open, receipt_id, committed_at, request_id } = result.data;
  let data: MailRead = result.data;
  try {
    const recorded = (await app.data.call(person, OPERATIONS.recordMailStart, { id: request_id, ...outcome })).result;
    if (recorded.outcome === "committed") data = recorded.data;
  } catch (error) {
    // The request stands and its start stays unknown. An error here would ask the person to press again.
    toRefusal(error);
  }
  return { outcome: result.outcome, data: { ...data, already_open, receipt_id, committed_at } };
}

export async function setMailReader({ app, person, body, repeatable }: UserCall): Promise<Stored<object> | Refused> {
  const { address, token, client } = body as { address?: string; token?: string; client: string };
  const kept = address && token ? await keepTask(app, address, token) : { task_ref: null, token: null, key_no: null };
  return (await app.data.call(person, OPERATIONS.setMailReader, { ...repeatable, ...kept, client })).result;
}
