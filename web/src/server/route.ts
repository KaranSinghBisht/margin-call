/** Turns a handler into what a `route.ts` file exports. */

import { connection } from "next/server";
import { forVisitor } from "./bets/world/countries";
import { answer } from "./http/http";
import { services, type Services } from "./services";

type Handler = (request: Request, services: Services) => Promise<Response>;

/** Twilio and the watcher speak for someone else, so where those requests come from says nothing. For them it's the phone that counts. */
const ownServices = (where: string, request: Request, all: Services) => (where.startsWith("phone/") || where === "watch" ? all : forVisitor(request, all));

export const post = (where: string, handler: Handler) => (request: Request) => answer(where, async () => handler(request, ownServices(where, request, await services())));

/** Next starts GET handlers while building the site. `connection` makes them wait for a real request. */
export const get = (where: string, handler: Handler) => async (request: Request) => {
  await connection();
  return answer(where, async () => handler(request, ownServices(where, request, await services())));
};
