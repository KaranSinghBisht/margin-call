import { showLine } from "@/server/line/manage";
import { get } from "@/server/route";

export const GET = get("line", showLine);
