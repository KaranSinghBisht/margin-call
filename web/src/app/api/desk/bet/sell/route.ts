import { soldBet } from "@/server/app/bets";
import { post } from "@/server/route";

export const POST = post("bet-sell", soldBet);
