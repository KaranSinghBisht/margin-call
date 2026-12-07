import { post } from "@/server/route";
import { think } from "@/server/site/think";

export const POST = post("think", think);
