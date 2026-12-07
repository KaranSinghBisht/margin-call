import { expect, it } from "vitest";
import { FREE_SECONDS } from "@/server/call/credits";
import { minutesFor } from "@/server/phone/rates";
import { atCost, FREE_MINUTES, minuteCost, PLANS } from "./plans";

/** Per minute, from our number to mobiles in the countries that the paid plans are for: US, UK, India, Brazil, Australia. */
const CARRIERS = [0.014, 0.0305, 0.0496, 0.0663, 0.075];

it("gives away the minutes it says it does", () => expect([PLANS[0].minutes * 60, FREE_SECONDS]).toEqual([FREE_SECONDS, FREE_MINUTES * 60]));

it("never sells a plan for less than its calls cost, even if every minute is used", () => {
  for (const { usdAMonth, minutes } of PLANS.slice(1)) for (const carrier of CARRIERS) expect(minutes * minuteCost(carrier)).toBeLessThan(usdAMonth);
  expect(PLANS.map(atCost)).toEqual([2, 7, 22]);
});

it("counts a minute to an expensive country as several of the day's", () => {
  expect([minutesFor("+919876543210"), minutesFor("+12125550123")]).toEqual([1, 1]);
  expect(minutesFor("+4915112345678")).toBeCloseTo(3.7, 1);
  expect(minutesFor("+8612345678901")).toBe(minutesFor("+4915112345678"));
});
