import { signIn } from "@/server/line/manage";
import { post } from "@/server/route";

export const POST = post("line/session", signIn);
