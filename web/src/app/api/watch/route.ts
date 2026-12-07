import { post } from "@/server/route";
import { watch } from "@/server/watch/handler";

export const maxDuration = 60;

export const POST = post("watch", watch);
