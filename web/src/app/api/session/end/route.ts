import { leave } from "@/server/user/sign-in";
import { post } from "@/server/route";

export const POST = post("signing out", leave);
