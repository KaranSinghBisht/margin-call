/** Makes a connected phone ring. */

import { openTo } from "../bets/world/countries";
import { KnownError } from "../log";
import { needDesk } from "../line/session";
import type { Line } from "../line/lines";
import { minutesFor } from "../phone/rates";
import { isRefused } from "../phone/twilio";
import { languageOf } from "../phone/voice";
import type { Services } from "../services";
import { noteCall } from "../watch/memory";
import { countEnded, countPlaced, type Counted } from "./credits";
import { reportEnded } from "./reports";
import { link, newId, type OpeningTicket } from "./tickets";

type About = Pick<OpeningTicket, "callId" | "symbol" | "practice"> & Partial<Pick<OpeningTicket, "because">>;

/** Throws if the call can't be placed, and then counts it as over. */
export async function ring(services: Services, user: string, line: Line, about: About): Promise<void> {
  const { store, now } = services;
  const desk = needDesk(services);
  const { callId } = about;
  try {
    const phone = desk.vault.decrypt(line.phone, user);
    if (!phone) throw new KnownError("a stored phone number can't be decrypted; has PHONE_ENCRYPTION_KEY changed?");
    const counted: Counted = { pool: about.symbol && !about.practice && line.settings.account === "phoenix" ? "real" : "play", phoneIndex: line.phoneIndex, weight: minutesFor(phone) };
    const ticket = { because: null, ...about, user, account: line.settings.account, since: line.since, language: languageOf(phone), world: openTo(phone), hop: 1 };
    const call = { to: phone, url: link(desk, "voice", ticket, now()), statusCallback: link(desk, "status", { callId, ...counted }, now()) };
    await countPlaced(services, counted);
    await desk.twilio.placeCall(call).catch(async (error: unknown) => {
      if (isRefused(error)) await countEnded(services, counted, 0);
      throw error;
    });
  } catch (error) {
    await reportEnded(store, callId, now());
    throw error;
  }
}

/** A call the person asked for. The watcher is told first, so it doesn't ring at the same time. */
export async function ringBack(services: Services, user: string, line: Line): Promise<void> {
  const callId = newId();
  await noteCall(services.store, user, { callId, placedAt: services.now(), symbol: "", chat: true });
  await ring(services, user, line, { callId, symbol: null, practice: null });
}

/** The recorded night on the real phone. The watcher isn't told, because a real warning must still get through. */
export const ringPractice = (services: Services, user: string, line: Line) =>
  ring(services, user, line, { callId: newId(), symbol: "SOL", practice: "ringing" });
