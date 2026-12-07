/** Places calls through Twilio's REST API. */

import { KnownError } from "../log";
import { goTo } from "./twiml";

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  /** Our number, in international format. */
  from: string;
}

export interface OutgoingCall {
  to: string;
  /** Answers with the first TwiML once the person picks up. */
  url: string;
  /** Gets the final status: completed, busy, no-answer, failed or canceled. */
  statusCallback: string;
}

export interface Phone {
  placeCall(call: OutgoingCall): Promise<void>;
  /** Our number, for people who want to call in. */
  number: string;
  /** For checking webhook signatures. */
  authToken: string;
}

/** Twilio refused a call, so no phone rang. */
export class CallRefused extends KnownError {
  override name = "CallRefused";
  constructor(
    readonly status: number,
    readonly code: number | null,
  ) {
    // Twilio's own message can contain the phone number. Its numeric code can't.
    super(`Twilio answered ${status}${code ? `, code ${code}` : ""}`);
  }
  /** A trial can only call numbers that were verified in its console. */
  get unverified() {
    return this.code === 21219;
  }
  /** The complaint is about a number or the account, so asking in another way won't help. */
  get final() {
    return this.status >= 500 || [401, 429].includes(this.status) || (this.code !== null && this.code >= 21210 && this.code <= 21219);
  }
}

/** By name, because the site and a script can each have their own copy of the class in one process. */
export const isRefused = (error: unknown): error is CallRefused => error instanceof Error && error.name === "CallRefused";

/** Twilio hangs up after this, whatever our side does. Calls say goodbye after eight minutes. */
const LONGEST_CALL_S = 10 * 60;

export function twilioPhone({ accountSid, authToken, from }: TwilioConfig, send: typeof fetch = fetch): Phone {
  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls.json`;
  const authorization = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`;

  async function create(fields: Record<string, string>): Promise<void> {
    const response = await send(endpoint, {
      method: "POST",
      headers: { authorization },
      body: new URLSearchParams(fields),
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    if (response.ok) return;
    const problem: unknown = await response.json().catch(() => null);
    const code = typeof problem === "object" && problem !== null && "code" in problem ? Number(problem.code) : NaN;
    throw new CallRefused(response.status, Number.isInteger(code) ? code : null);
  }

  return {
    number: from,
    authToken,
    /** Sends only fields a trial knows. Its docs contradict themselves on Twiml and Url, so a refusal of one tries the other. */
    async placeCall({ to, url, statusCallback }) {
      const call = { To: to, From: from, StatusCallback: statusCallback, TimeLimit: String(LONGEST_CALL_S) };
      try {
        await create({ ...call, Twiml: goTo(url) });
      } catch (error) {
        if (!isRefused(error) || error.final) throw error;
        await create({ ...call, Url: url });
      }
    },
  };
}
