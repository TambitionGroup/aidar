// The shapes of the contract, as types only: nothing of the schema library reaches the bundle.
import type * as contract from "@aidar/contracts";

type Name =
  | ("Coverage" | "Session" | "Home" | "Attention" | "EventDetail")
  | ("MeetingBrief" | "Claims" | "ClaimReceipt" | "WikiPage" | "HistoryAnswer")
  | ("Sources" | "UnmuteReceipt" | "WriteTargetReceipt" | "Clients" | "ConnectionOffer" | "ConnectionAnswer")
  | (
      | "DailyLog"
      | "AmountReceipt"
      | "Activity"
      | "ExceptionReceipt"
      | "Tasks"
      | "Task"
      | "ItemReceipt"
      | "CaseReceipt"
      | "RecordReceipt"
      | "CorrectionReceipt"
      | "ExperienceReceipt"
    )
  | ("Difference" | "DifferenceReceipt" | "SimilarRecords" | "RecordChoices" | "RecordDetail")
  | ("Agenda" | "SameReceipt" | "NoticeReceipt" | "ProposeEntryReceipt")
  | ("Proposals" | "Proposal" | "DecisionReceipt")
  | ("Inbox" | "IntakeReceipt" | "InboxCheck" | "UploadReceipt" | "UploadedItem");
type Of<Key extends Name> = (typeof contract)[Key]["_zod"]["output"];
export type Envelope<Data> = {
  as_of: string;
  snapshot: string | null;
  valid_until: string | null;
  coverage: Of<"Coverage">;
  next_cursor: string | null;
  data: Data;
};
export type Session = Of<"Session">;
export type Home = Envelope<Of<"Home">>;
/** What the first account of the access list learns about the client secret of Microsoft (A-80, A-84). In no count. */
export type SignInNotice = NonNullable<Home["data"]["sign_in_notice"]>;
export type Changes = NonNullable<Home["data"]["changes"]>;
export type LogSummary = NonNullable<Home["data"]["log_summary"]>;
export type DailyLog = Envelope<Of<"DailyLog">>;
export type Activity = Envelope<Of<"Activity">>;
export type ExceptionReceipt = Of<"ExceptionReceipt">;
export type CloseExceptionInput = (typeof contract)["CloseExceptionInput"]["_zod"]["input"];
export type Tasks = Envelope<Of<"Tasks">>;
export type Task = Envelope<Of<"Task">>;
export type TaskRow = Task["data"]["row"];
export type Opens = NonNullable<TaskRow["opens"]>;
export type ItemReceipt = Of<"ItemReceipt">;
export type ChangeItemInput = (typeof contract)["ChangeItemInput"]["_zod"]["input"];
export type Proposals = Envelope<Of<"Proposals">>;
export type ProposalRow = Proposals["data"]["rows"][number];
export type Proposal = Envelope<Of<"Proposal">>;
export type ProposedField = Proposal["data"]["fields"][number];
export type FieldValue = NonNullable<ProposedField["value"]>;
export type ProposedChange = NonNullable<Proposal["data"]["change"]>;
export type Times = NonNullable<ProposedChange["after"]>;
export type DecisionReceipt = Of<"DecisionReceipt">;
export type DecideProposalInput = (typeof contract)["DecideProposalInput"]["_zod"]["input"];
export type LogEntry = DailyLog["data"]["entries"][number];
export type MailButtons = NonNullable<Home["data"]["mail_buttons"]>;
export type MailProvider = keyof MailButtons;
export type MailButton = NonNullable<MailButtons[MailProvider]>;
export type UnmuteReceipt = Of<"UnmuteReceipt">;
export type WriteTargetReceipt = Of<"WriteTargetReceipt">;
export type MailReader = NonNullable<Sources["data"]["mail_reader"]>;
export type Attention = Envelope<Of<"Attention">>;
export type Detail = Envelope<Of<"EventDetail">>;
export type CaseDetail = NonNullable<Detail["data"]["case"]>;
export type Item = Home["data"]["next_items"][number];
export type Unfiled = NonNullable<Home["data"]["unfiled_urgent"]>[number];
export type UnfiledMore = NonNullable<Home["data"]["unfiled_urgent_more"]>[number];
export type Brief = Envelope<Of<"MeetingBrief">>;
export type BriefLine = Brief["data"]["items"][number];
export type Claims = Envelope<Of<"Claims">>;
export type Claim = Claims["data"]["claims"][number];
export type AmountReceipt = Of<"AmountReceipt">;
export type ChooseAmountInput = (typeof contract)["ChooseAmountInput"]["_zod"]["input"];
export type ClaimReceipt = Of<"ClaimReceipt">;
export type ReviewClaimInput = (typeof contract)["ReviewClaimInput"]["_zod"]["input"];
export type WikiPage = Envelope<Of<"WikiPage">>;
export type HistoryAnswer = Envelope<Of<"HistoryAnswer">>;
export type Clients = Envelope<Of<"Clients">>;
export type Client = Clients["data"]["clients"][number];
export type Writer = Clients["data"]["writers"][number];
export type ConnectionOffer = Of<"ConnectionOffer">;
export type ConnectionAnswer = Of<"ConnectionAnswer">;
export type ConnectionDecision = (typeof contract)["ConnectionDecision"]["_zod"]["input"];
export type Sources = Envelope<Of<"Sources">>;
export type Source = Sources["data"]["sources"][number];
export type CaseReceipt = Of<"CaseReceipt">;
export type ChangeCaseInput = (typeof contract)["ChangeCaseInput"]["_zod"]["input"];
export type Difference = Of<"Difference">;
export type DifferenceReceipt = Of<"DifferenceReceipt">;
export type AnswerDifferenceInput = (typeof contract)["AnswerDifferenceInput"]["_zod"]["input"];
export type RecordChoice = Of<"RecordChoices">["choices"][number];
export type SimilarRecord = Of<"SimilarRecords">["similar"][number];
export type RecordDetail = Envelope<Of<"RecordDetail">>;
export type ChangeRecordInput = (typeof contract)["ChangeRecordInput"]["_zod"]["input"];
export type RecordReceipt = Of<"RecordReceipt">;
export type CorrectionReceipt = Of<"CorrectionReceipt">;
export type ExperienceReceipt = Of<"ExperienceReceipt">;
export type Agenda = Envelope<Of<"Agenda">>;
export type AgendaEntry = Agenda["data"]["entries"][number];
export type AgendaDay = Agenda["data"]["days"][number];
export type SameAppointmentInput = (typeof contract)["SameAppointmentInput"]["_zod"]["input"];
export type SameReceipt = Of<"SameReceipt">;
export type ProposeEntryReceipt = Of<"ProposeEntryReceipt">;
export type ProposeEntryInput = (typeof contract)["ProposeEntryInput"]["_zod"]["input"];
export type Notice = NonNullable<Detail["data"]["notice"]>;
export type NoticeReceipt = Of<"NoticeReceipt">;
export type CloseNoticeInput = (typeof contract)["CloseNoticeInput"]["_zod"]["input"];
export type OnToday = NonNullable<Home["data"]["urgent_notices"]>[number];
export type Inbox = Envelope<Of<"Inbox">>;
export type InboxItem = Inbox["data"]["items"][number];
export type InboxFolder = Inbox["data"]["bindings"][number];
export type IntakeReceipt = Of<"IntakeReceipt">;
export type IntakeDecisionInput = (typeof contract)["IntakeDecisionInput"]["_zod"]["input"];
export type InboxCheck = Of<"InboxCheck">;
export type UploadReceipt = Of<"UploadReceipt">;
export type UploadedItem = Of<"UploadedItem">;
