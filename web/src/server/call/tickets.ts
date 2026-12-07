/** What travels in the URLs of a call. Sealed, so nobody can read or change it, and only good for one kind of request. */

import { randomBytes } from "node:crypto";
import type { Action, AlertRule, CallState, PositionFacts } from "@/core";
import type { AccountKind } from "../line/lines";
import type { Voice } from "../phone/voice";
import type { PhoneDesk } from "../services";
import type { Counted } from "./credits";
import type { PracticeStage } from "./practice";

/** In every ticket of a call. */
export interface Ticket {
  callId: string;
  user: string;
  /** Which of their accounts this call is about. */
  account: AccountKind;
  /** When the line was connected. If it has been removed or changed since, the call ends. */
  since: number;
  language: Voice["language"];
  /** World may be used with this phone. Missing counts as no. */
  world?: boolean;
  /** Webhooks so far. A trial ends the call at the tenth. */
  hop: number;
  /** Where a practice call has got to, or null for the real account. */
  practice: PracticeStage | null;
}

export interface OpeningTicket extends Ticket {
  /** The position a warning is about, or null when the person asked for the call. */
  symbol: string | null;
  /** The alert that rang, if one did. */
  because: AlertRule | null;
}

/** A call that is waiting for an answer. */
export interface OpenCall extends Ticket {
  state: CallState;
  /** How often each guard had acted when the prompt was spoken, by subaccount. The guard refuses a cut if that has changed. */
  counts: Record<string, string>;
}

export interface TurnTicket extends OpenCall {
  /** Each prompt can be answered once. */
  nonce: string;
}

/** A transaction that the network hasn't confirmed yet. */
export interface Waiting {
  state: CallState;
  action: Action;
  signature: string;
  /** The trader account that the transaction is about. */
  subaccount: number;
  /** The position as it was before a cut. */
  before: PositionFacts | null;
}

export type ResultTicket = Ticket & Waiting;

export interface Tickets {
  voice: OpeningTicket;
  turn: TurnTicket;
  result: ResultTicket;
  /** The live voice has finished, or failed. `live` is the key its call was saved under. */
  after: Pick<Ticket, "callId" | "language"> & { live: string };
  /** `phoneIndex` is null for calls that don't count towards the free minutes. */
  status: { callId: string } & Counted;
  code: { setup: string; language: Voice["language"] };
}

const CALL_MS = 15 * 60_000;
const STATUS_MS = 2 * 3600_000;

export const newId = () => randomBytes(12).toString("base64url");

/** The address of a phone webhook with its sealed ticket. */
export function link<K extends keyof Tickets>(desk: PhoneDesk, path: K, ticket: Tickets[K], now: number): string {
  return `${desk.baseUrl}/api/phone/${path}?t=${desk.tokens.seal(path, ticket, now + (path === "status" ? STATUS_MS : CALL_MS))}`;
}
