// The shapes of the contract, as types only: nothing of the schema library reaches the bundle.
import type * as contract from "@aidar/contracts";

type Of<Name extends "Coverage" | "Session" | "Home" | "Attention" | "EventDetail"> =
  (typeof contract)[Name]["_zod"]["output"];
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
