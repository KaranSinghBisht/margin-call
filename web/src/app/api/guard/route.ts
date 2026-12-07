import { get } from "@/server/route";
import { showGuards } from "@/server/site/guard";

export const GET = get("guard", showGuards);
