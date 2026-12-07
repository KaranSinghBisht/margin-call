/** The frame around every phone webhook: is it Twilio, is the ticket good, and what to say if something breaks. */

import { HttpError, readForm } from "../http/http";
import { KnownError, reportError } from "../log";
import { isFromTwilio } from "../phone/signature";
import { sayAndHangUp } from "../phone/twiml";
import { voiceIn, type Voice } from "../phone/voice";
import type { PhoneDesk, Services } from "../services";
import type { Tickets } from "./tickets";
import { WENT_WRONG } from "./words";

/** A trial gives a webhook five seconds, and the request and the answer have to travel too. */
const WEBHOOK_MS = 4_300;

export interface Webhook<K extends keyof Tickets> {
  ticket: Tickets[K];
  fields: URLSearchParams;
  desk: PhoneDesk;
  /** Answer before this moment. */
  deadline: number;
}

export const twimlResponse = (twiml: string) => new Response(twiml, { headers: { "content-type": "text/xml; charset=utf-8", "cache-control": "no-store" } });

/** Plain text, because it shows up in Twilio's debugger. */
const refuse = (status: number, reason: string) => new Response(reason, { status, headers: { "cache-control": "no-store" } });

/** Checks the signature over the public address, since a proxy may have changed what this server sees. */
export async function fromTwilio(request: Request, path: string, desk: PhoneDesk): Promise<URLSearchParams> {
  const fields = await readForm(request);
  const signature = request.headers.get("x-twilio-signature");
  if (isFromTwilio(desk.twilio.authToken, signature, `${desk.baseUrl}/api/phone/${path}${new URL(request.url).search}`, fields)) return fields;
  const problem = signature ? "the signature doesn't match; check TWILIO_AUTH_TOKEN, and that PUBLIC_BASE_URL is the address Twilio calls" : "there was no X-Twilio-Signature";
  reportError(`webhook ${path}`, new KnownError(problem));
  throw new HttpError(403, "This request isn't signed by Twilio.");
}

/** Runs a webhook that answers with TwiML. */
export async function onThePhone<K extends keyof Tickets>(
  path: K,
  request: Request,
  { desk, now }: Services,
  run: (webhook: Webhook<K>) => Promise<string>,
): Promise<Response> {
  const deadline = now() + WEBHOOK_MS;
  if (!desk) return refuse(503, "The phone line isn't set up.");
  let voice: Voice = voiceIn("en-US", desk.voice);
  try {
    const fields = await fromTwilio(request, path, desk);
    const ticket = desk.tokens.open(path, new URL(request.url).searchParams.get("t") ?? "", now()) as Tickets[K] | null;
    if (!ticket) return refuse(403, "This link has expired.");
    if ("language" in ticket) voice = voiceIn(ticket.language, desk.voice);
    return twimlResponse(await run({ ticket, fields, desk, deadline }));
  } catch (error) {
    if (error instanceof HttpError) return refuse(error.status, error.message);
    reportError(`webhook ${path}`, error);
    return twimlResponse(sayAndHangUp(WENT_WRONG, voice));
  }
}
