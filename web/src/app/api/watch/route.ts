import { get, post } from "@/server/route";
import { watch, watching } from "@/server/watch/handler";

export const maxDuration = 60;

export const POST = post("watch", watch);
export const GET = get("watch", watching);
