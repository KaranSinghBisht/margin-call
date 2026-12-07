/**
 * Someone rings our number. The call is turned away before it's answered, so it costs them nothing, and the connected phone
 * is rung straight back. Caller ID can be faked, so this only ever calls a number that its owner connected.
 */

import { toE164 } from "@/core";
import { HttpError } from "../http/http";
import { getLine, userOfPhone } from "../line/lines";
import { rejectCall } from "../phone/twiml";
import type { PhoneDesk, Services } from "../services";
import { mayAsk } from "./budget";
import { openToday, secondsLeft } from "./credits";
import { ringBack } from "./place";
import { fromTwilio, twimlResponse } from "./webhook";

/** Long enough for their phone to show that the first call has ended. */
const BEFORE_RINGING_MS = 3_000;

const FEW_MINUTES = { name: "ring-back", max: 3, seconds: 300 };
const PER_DAY = { name: "ring-back-day", max: 30, seconds: 24 * 3600 };

export async function incoming(request: Request, services: Services): Promise<Response> {
  const { desk } = services;
  if (!desk) return new Response("The phone line isn't set up.", { status: 503 });
  try {
    const from = (await fromTwilio(request, "incoming", desk)).get("From");
    services.later(() => answerLater(services, desk, from ?? ""));
    return twimlResponse(rejectCall());
  } catch (error) {
    if (error instanceof HttpError) return new Response(error.message, { status: error.status });
    throw error;
  }
}

async function answerLater(services: Services, desk: PhoneDesk, from: string): Promise<void> {
  const { store, sleep } = services;
  const phone = toE164(from);
  const user = phone && (await userOfPhone(store, desk.vault.index(phone)));
  const line = user && (await getLine(store, user));
  if (!line || (await secondsLeft(store, line)) === 0 || !(await openToday(services, "play")) || !(await mayAsk(store, line, [FEW_MINUTES, PER_DAY]))) return;
  await sleep(BEFORE_RINGING_MS);
  await ringBack(services, user, line);
}
