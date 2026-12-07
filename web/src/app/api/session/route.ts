import { showSession } from "@/server/app/desk";
import { get } from "@/server/route";

export const GET = get("session", showSession);
