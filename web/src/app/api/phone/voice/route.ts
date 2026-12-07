/** The person picked up. */

import { pickedUp } from "@/server/call/open";
import { post } from "@/server/route";

export const POST = post("phone/voice", pickedUp);
