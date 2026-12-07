/** A cut or a hold was sent, and the person is waiting to hear how it went. */

import { settled } from "@/server/call/result";
import { post } from "@/server/route";

export const POST = post("phone/result", settled);
