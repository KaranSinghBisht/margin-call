import { confirmSetup } from "@/server/line/setup";
import { post } from "@/server/route";

export const POST = post("line/confirm", confirmSetup);
