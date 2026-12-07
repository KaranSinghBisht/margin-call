/** Hands a call over to the live voice, and takes it back if that fails. */

import { menu } from "@/core";
import { link, newId, type OpeningTicket, type Ticket } from "../call/tickets";
import { twimlOf, type Step } from "../call/step";
import { onThePhone } from "../call/webhook";
import { LOST_YOU, ONE_MOMENT } from "../call/words";
import { KnownError, reportError } from "../log";
import { hangUp, sayThenGo, talkLive } from "../phone/twiml";
import { forTheEar, liveVoiceIn, voiceIn } from "../phone/voice";
import type { PhoneDesk, Services } from "../services";
import { saveCall, savedCall, type SavedCall } from "./saved";
import { inWords } from "./spell";

type Talk = Extract<Step, { kind: "talk" }>;

/** TwiML that connects the call to the live voice, or null when that's off or there is nothing left to talk about. */
export async function goLive({ store, now }: Services, desk: PhoneDesk, ticket: OpeningTicket, { output, counts, practice }: Talk): Promise<string | null> {
  if (!desk.liveVoice || output.end) return null;
  const { callId, user, account, since, language, world } = ticket;
  const id = newId();
  const call = { callId, user, account, since, language, world, practice, hop: 0, state: output.state, counts };
  await saveCall(store, id, { call, said: output.say, startedAt: null, waiting: null });
  return talkLive({
    socket: `${desk.baseUrl.replace(/^http/, "ws")}/api/phone/live`,
    after: link(desk, "after", { callId, language, live: id }, now()),
    voice: liveVoiceIn(language, desk.liveVoice),
    greeting: inWords(forTheEar(output.say)),
    call: id,
  });
}

/** The opening and this webhook have used two of a trial's webhooks. */
const HOP = 3;

/** Twilio says that the live voice is done. If it broke, the call goes on with the ordinary voice. */
export const afterLive = (request: Request, services: Services) =>
  onThePhone("after", request, services, async ({ ticket, fields, desk }) => {
    const saved = fields.get("SessionStatus") === "failed" ? await savedCall(services.store, ticket.live) : null;
    if (!saved) return hangUp();
    reportError("the live voice", new KnownError(`Twilio's code ${fields.get("ErrorCode")?.replace(/\D/g, "") || "is missing"}`));
    return goOn(desk, services.now(), saved);
  });

function goOn(desk: PhoneDesk, now: number, { call, said, startedAt, waiting }: SavedCall): string {
  const ticket: Ticket = { ...call, hop: HOP };
  if (waiting) return sayThenGo(ONE_MOMENT, voiceIn(call.language, desk.voice), link(desk, "result", { ...ticket, ...waiting }, now));
  // Whatever was read back may not have been heard, so it has to be asked for again.
  const state = { ...call.state, pending: null };
  const say = startedAt === null ? said : `${LOST_YOU}${menu(state)}`;
  const step: Step = { kind: "talk", output: { say, state, action: null, needsModel: false, end: false }, counts: call.counts, practice: call.practice };
  return twimlOf(desk, now, ticket, step, () => link(desk, "after", { callId: call.callId, language: call.language, live: "" }, now));
}
