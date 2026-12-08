import { movePrices } from "@/server/app/change";
import { post } from "@/server/route";

export const POST = post("pretend prices", movePrices);
