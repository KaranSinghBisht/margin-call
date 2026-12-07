/** The live voice has finished or failed. */

import { afterLive } from "@/server/live/handover";
import { post } from "@/server/route";

export const POST = post("phone/after", afterLive);
