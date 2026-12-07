/** The call that reads out the 6-digit code. */

import { readOutCode } from "@/server/line/setup";
import { post } from "@/server/route";

export const POST = post("phone/code", readOutCode);
