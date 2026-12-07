import { dropAlert } from "@/server/app/change";
import { post } from "@/server/route";

export const POST = post("removing an alert", dropAlert);
