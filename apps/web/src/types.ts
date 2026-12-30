// The shapes of the contract, as types only: nothing of the schema library reaches the bundle.
import type * as contract from "@aidar/contracts";

type Name =
  | ("Coverage" | "Session" | "Home" | "Attention" | "EventDetail")
  | ("MeetingBrief" | "Claims" | "ClaimReceipt" | "WikiPage" | "HistoryAnswer");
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
export type Attention = Envelope<Of<"Attention">>;
export type Detail = Envelope<Of<"EventDetail">>;
export type Item = Home["data"]["next_items"][number];
export type Unfiled = NonNullable<Home["data"]["unfiled_urgent"]>[number];
export type Brief = Envelope<Of<"MeetingBrief">>;
export type BriefLine = Brief["data"]["items"][number];
export type Claims = Envelope<Of<"Claims">>;
export type Claim = Claims["data"]["claims"][number];
export type ClaimReceipt = Of<"ClaimReceipt">;
export type ReviewClaimInput = (typeof contract)["ReviewClaimInput"]["_zod"]["input"];
export type WikiPage = Envelope<Of<"WikiPage">>;
export type HistoryAnswer = Envelope<Of<"HistoryAnswer">>;
