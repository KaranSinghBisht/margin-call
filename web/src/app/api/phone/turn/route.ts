/** The person pressed a key, spoke or stayed silent. */

import { answered } from "@/server/call/turn";
import { post } from "@/server/route";

export const POST = post("phone/turn", answered);
