/** A call ended: completed, busy, no answer or failed. */

import { callStatus } from "@/server/call/status";
import { post } from "@/server/route";

export const POST = post("phone/status", callStatus);
