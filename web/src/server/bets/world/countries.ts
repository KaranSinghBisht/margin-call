/**
 * World isn't available everywhere, and whoever builds on it has to see to that: https://docs.world.xyz/countries, read on December 7, 2026.
 * On the site we go by where the visitor is, and on the phone by the country of the number.
 */

import type { Services } from "../../services";

const CLOSED = new Set(
  // United States, its outlying islands and territories
  ("US UM PR VI GU AS MP " +
    "AU BY BE BI CF CU CD ET FR DE IR IQ IT JP LB LY MM NL NI KP PL RU SG SO SS SD SY TW TH GB VE YE ZW").split(" "),
);

/** The calling codes of the same countries. +1 and +7 cover neighbours too, and we can't tell them apart, so those are left out as well. */
const CLOSED_CODES = ["1", "61", "375", "32", "257", "236", "53", "243", "251", "33", "49", "98", "964", "39", "81", "961", "218", "95", "31", "505", "850", "48", "7", "65", "252", "211", "249", "963", "886", "66", "44", "58", "967", "263"];

export const openIn = (country: string): boolean => !CLOSED.has(country.toUpperCase());
export const openTo = (phone: string): boolean => /^\+\d/.test(phone) && !CLOSED_CODES.some((code) => phone.startsWith(`+${code}`));

type Closable = Pick<Services, "world">;
const without = <S extends Closable>(services: S): S => (services.world ? { ...services, world: null } : services);

/** Our services as a visitor may use them. Vercel says where they are; if it doesn't, World stays closed. On one's own computer it's open. */
export function forVisitor(request: Request, services: Services): Services {
  const country = request.headers.get("x-vercel-ip-country");
  const open = country ? openIn(country) : !services.config.serverless;
  return open ? services : without(services);
}

/** Our services on a call, or for a phone that we watch. */
export const forPhone = <S extends Closable>(services: S, open: boolean): S => (open ? services : without(services));
