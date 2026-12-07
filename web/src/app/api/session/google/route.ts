import { enterWithGoogle } from "@/server/user/sign-in";
import { post } from "@/server/route";

export const POST = post("Google sign-in", enterWithGoogle);
