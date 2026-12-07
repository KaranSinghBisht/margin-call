import { get } from "@/server/route";
import { account } from "@/server/site/account";

export const GET = get("account", account);
