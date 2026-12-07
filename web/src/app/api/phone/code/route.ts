/** The call in which someone types the code on their screen. */

import { takeCode } from "@/server/line/setup";
import { post } from "@/server/route";

export const POST = post("phone/code", takeCode);
