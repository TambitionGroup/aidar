// A simulated task list of a provider with its record of completions, and the part of the slot operator that lists it whole
// (pack R2; Data Design 08, Reading a task list). Nothing here is evidence about a real task list or a real AI client.
import { type Listed, readWhole } from "./lists.ts";
import type { Run } from "./operator.ts";

// biome-ignore lint/suspicious/noExplicitAny: the answers are checked by the client of the protocol, not here.
type Any = any;
type Due = { day: string; time: string | null; zone: string | null } | null;
/** An open task as report_tasks takes it. A task that repeats keeps its reference, and its due date moves on. */
export type SimulatedTask = { task_ref: string; due: Due; repeats: object | null; [field: string]: unknown };
type Found =
  SimulatedTask | { completed_at: string; now: SimulatedTask | null } | { not_completed: true; now: SimulatedTask };

const MOST = 500;
const SLOTS = ["08:00", "22:00"];
const place = (due: Due) => `${due?.day ?? ""} ${due?.time ?? ""}`;

export class SimulatedTaskList {
  readonly list_ref: string;
  list_name = "Tasks";
  #open = new Map<string, SimulatedTask>();
  /** What the provider recorded about an occurrence: when it was completed, or null when it was moved. */
  #record = new Map<string, string | null>();
  #closed = new Set<string>();
  #hidden = new Set<string>();
  #fault: { kind: "down" | "slow"; after: number } | null = null;
  readonly #request: () => boolean;
  constructor(binding: string, request: () => boolean) {
    this.list_ref = `project/${binding}`;
    this.#request = request;
  }

  /** Adds a task, or changes the one with this reference. The record says nothing about it. */
  put(...tasks: SimulatedTask[]): void {
    for (const task of tasks) this.#open.set(task.task_ref, task);
  }
  remove(...refs: string[]): void {
    for (const ref of refs) this.#open.delete(ref);
  }
  /** Completes the task as it stands. One that repeats goes on with the next date. */
  complete(ref: string, at: string, next: Due = null): void {
    this.#write(ref, at, next);
  }
  move(ref: string, due: Due): void {
    this.#write(ref, null, due);
  }
  #write(ref: string, completed_at: string | null, due: Due): void {
    const task = this.#open.get(ref);
    if (!task) throw new Error(`no open task ${ref}`);
    this.#record.set(`${ref} ${place(task.due)}`, completed_at);
    if (due) this.#open.set(ref, { ...task, due });
    else this.#open.delete(ref);
  }
  unreadable(ref: string, yes: boolean): void {
    this.#closed[yes ? "add" : "delete"](ref);
  }
  /** The next lists leave this task out, although it is open. */
  overlook(ref: string, yes: boolean): void {
    this.#hidden[yes ? "add" : "delete"](ref);
  }
  fail(kind: "down" | "slow" | null, after = 0): void {
    this.#fault = kind && { kind, after };
  }

  list(): Listed<SimulatedTask> {
    if (!this.#request()) return { state: "signed_out" };
    if (this.#fault?.kind === "down") return { state: "down" };
    const items = [...this.#open.values()].filter((task) => !this.#hidden.has(task.task_ref));
    const most = Math.min(this.#fault?.after ?? MOST, MOST);
    if (this.#fault || items.length > most) return { state: "slow", items: items.slice(0, most) };
    return { state: "complete", items };
  }
  /** What became of one occurrence, as the operator reports it. A later date alone says nothing about the earlier one. */
  find(ref: string, day: string | null, time: string | null): Found | "gone" | "cannot_read" | "signed_out" {
    if (!this.#request()) return "signed_out";
    if (this.#closed.has(ref)) return "cannot_read";
    const now = this.#open.get(ref) ?? null;
    const wanted = place(day === null ? null : { day, time, zone: null });
    const completed_at = this.#record.get(`${ref} ${wanted}`);
    if (completed_at) return { completed_at, now };
    if (!now) return "gone";
    if (!now.repeats || place(now.due) === wanted) return now;
    return completed_at === null ? { not_completed: true, now } : "cannot_read";
  }
}

/** Lists one task list whole, in the two slots of the day that read it. */
export async function readTasks(run: Run, boundary: Any, local_time: string, Stop: new (why: string) => Error) {
  if (!SLOTS.includes(local_time)) return;
  const provider = run.setting.mailbox.tasks(boundary.binding);
  await readWhole(run, boundary, local_time, Stop, {
    ...{ folder_class: "tasks", tool: "report_tasks", items: "tasks", count: "open_item", provider },
    ...{ list: () => provider.list(), part: {}, last: {} },
    names: ["task_ref", "occurrence_on", "occurrence_time"],
    find: ({ task_ref, occurrence_on, occurrence_time }) => provider.find(task_ref, occurrence_on, occurrence_time),
  });
}
