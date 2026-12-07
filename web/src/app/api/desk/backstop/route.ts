import { backstop } from "@/server/app/change";
import { post } from "@/server/route";

export const POST = post("play backstop", backstop);
