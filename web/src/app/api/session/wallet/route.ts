import { enterWithWallet } from "@/server/user/sign-in";
import { post } from "@/server/route";

export const POST = post("wallet sign-in", enterWithWallet);
