import { post } from "@/server/route";
import { buildGuardTransaction } from "@/server/site/guard";

export const POST = post("guard/transaction", buildGuardTransaction);
