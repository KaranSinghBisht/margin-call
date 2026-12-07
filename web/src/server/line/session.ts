/** The phone of whoever is signed in. */

import { HttpError } from "../http/http";
import type { PhoneDesk, Services } from "../services";
import { needSession } from "../user/session";
import { getLine, type Line } from "./lines";

export interface OwnLine {
  user: string;
  line: Line;
  desk: PhoneDesk;
}

export function needDesk({ desk }: Services): PhoneDesk {
  if (!desk) throw new HttpError(503, "not-set-up");
  return desk;
}

export async function needLine(request: Request, services: Services): Promise<OwnLine> {
  const desk = needDesk(services);
  const { user } = needSession(request, services);
  const line = await getLine(services.store, user);
  if (!line) throw new HttpError(404, "no-line");
  return { user, line, desk };
}
