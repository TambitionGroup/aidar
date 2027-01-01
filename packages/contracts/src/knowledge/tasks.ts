// The reading of a task list (section 07, report_tasks; Data Design 08, Reading a task list; step XO-05). An operator lists
// every open task, and Aidar compares the list with the open items that it holds. Owned by the thread for sources and
// knowledge.
import * as z from "zod";
import {
  freeText,
  Id,
  Instant,
  Label,
  LocalDate,
  LocalTime,
  object,
  Reference,
  RequestKey,
  Total,
  typedText,
  Zone,
} from "../base.ts";

export const TASK_PART = 100;
export const TASK_CHECK = 50;

export const Task = object({
  task_ref: Reference.describe("The reference of the task at the provider. A task that repeats keeps it"),
  title: freeText(300).nullable().describe("As it stands. Null when the task has none"),
  due: object({
    day: LocalDate,
    time: LocalTime.nullable().describe("Null for a task without a time of day"),
    zone: Zone.nullable().describe("Null without a time, and when the provider names none"),
  })
    .nullable()
    .describe("Null for a task without a due date"),
  repeats: object({ words: freeText(200).nullable().describe("The rule in the words of the provider") })
    .nullable()
    .describe("Null for a task that does not repeat"),
  about_health: z.enum(["yes", "no", "not_said"]).describe("By the title alone"),
  link: typedText(2000).nullable().describe("The address of the task at the provider, when the provider gives one"),
}).describe("One open task of this person. No description, no comment and no name of anybody");

/** Which task, and for one that repeats which occurrence. */
const TaskPlace = {
  task_ref: Reference,
  occurrence_on: LocalDate.nullable().describe("The due date as last read. Null for a task without one"),
  occurrence_time: LocalTime.nullable().describe("The time of day as last read. Null for none"),
};

export const ReportTasksInput = object({
  request_key: RequestKey,
  binding: Id.describe("The source of class tasks in get_context"),
  list_ref: Reference.describe("The reference of this list or project at the provider"),
  list_name: Label.describe("Its name at the provider"),
  slot: object({ local_date: LocalDate, local_time: LocalTime }),
  report: z.union([
    object({
      mode: z.literal("list"),
      read_started_at: Instant.describe("When the reading of this list began. The same in every part"),
      part: z.int().min(1).max(100).describe("The number of this part, from 1"),
      tasks: z.array(Task).max(TASK_PART),
      last: object({
        total: Total.describe("How many tasks all parts hold"),
        outcome: z.enum(["completed", "partial", "failed"]),
      })
        .nullable()
        .describe("Null in every part but the last one"),
    }),
    object({
      mode: z.literal("check"),
      read_started_at: Instant.describe("read_started_at of the list whose answer named the missing tasks"),
      answers: z
        .array(
          object({
            ...TaskPlace,
            found: z
              .union([
                z.literal("gone").describe("Only when the provider says that this task does not exist"),
                z.literal("cannot_read").describe("After an error, and when it cannot be told what became of it"),
                object({
                  completed_at: Instant.describe("The time that the provider gives for the completion of this one"),
                  now: Task.nullable().describe(
                    "A task that repeats, as it stands now. Null when nothing is left of it",
                  ),
                }),
                object({
                  not_completed: z.literal(true).describe("The provider shows that this one was moved"),
                  now: Task,
                }),
                Task.describe("The open task itself, when it was only missing in the list"),
              ])
              .describe("For a task that repeats a later date alone does not say that the earlier one was done"),
          }),
        )
        .min(1)
        .max(TASK_CHECK),
    }),
  ]),
});

const Position = z.int().min(1).max(TASK_PART);
export const TasksReceipt = object({
  receipt_id: Id,
  committed_at: Instant,
  new: Total,
  changed: Total,
  same: Total,
  held: z
    .array(object({ entry: Position, reason: z.literal("no_health_right") }))
    .max(TASK_PART)
    .describe("The numbers of the tasks of this part that were not stored"),
  links_left_out: z.array(Position).max(TASK_PART).describe("Tasks whose link is no address of this provider"),
  verified_through: Instant.nullable(),
  missing: object({ total: Total, tasks: z.array(object(TaskPlace)).max(TASK_CHECK) })
    .optional()
    .describe(
      "With the last part of a complete list: what Aidar holds and the list does not. Look up each one by its task_ref, and one that repeats also by its date and time",
    ),
  question: z
    .literal(true)
    .optional()
    .describe("Too much would end at once. A person is asked first, and nothing was ended"),
});

export const taskSchemas = { ReportTasksInput, TasksReceipt };
