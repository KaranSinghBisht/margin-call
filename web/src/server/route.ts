/** Turns a handler into what a `route.ts` file exports. */

import { connection } from "next/server";
import { answer } from "./http/http";
import { services, type Services } from "./services";

type Handler = (request: Request, services: Services) => Promise<Response>;

export const post = (where: string, handler: Handler) => (request: Request) => answer(where, async () => handler(request, await services()));

/** Next starts GET handlers while building the site. `connection` makes them wait for a real request. */
export const get = (where: string, handler: Handler) => async (request: Request) => {
  await connection();
  return answer(where, async () => handler(request, await services()));
};
