import { enterAsGuest } from "@/server/user/sign-in";
import { post } from "@/server/route";

export const POST = post("guest", enterAsGuest);
