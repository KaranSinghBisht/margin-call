import { forgetMe } from "@/server/app/change";
import { post } from "@/server/route";

export const POST = post("deleting an account", forgetMe);
