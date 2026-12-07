import { startSetup } from "@/server/line/setup";
import { post } from "@/server/route";

export const POST = post("line/start", startSetup);
