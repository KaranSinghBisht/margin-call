/** Someone rang our number. Set this address as the "A call comes in" webhook in Twilio. */

import { incoming } from "@/server/call/incoming";
import { post } from "@/server/route";

/** The call back is placed a few seconds after the response. */
export const maxDuration = 30;

export const POST = post("phone/incoming", incoming);
