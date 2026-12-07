import { showDesk } from "@/server/app/desk";
import { get } from "@/server/route";

export const GET = get("desk", showDesk);
