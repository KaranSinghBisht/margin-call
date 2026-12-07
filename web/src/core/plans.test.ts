import { expect, it } from "vitest";
import { FREE_SECONDS } from "@/server/call/credits";
import { minutesFor } from "@/server/phone/rates";
import { FREE_MINUTES, PLANS } from "./plans";

it("gives away the minutes it says it does", () => expect([PLANS[0].minutes * 60, FREE_SECONDS]).toEqual([FREE_SECONDS, FREE_MINUTES * 60]));

it("says the same number of minutes as it draws windows", () => {
  for (const { minutes, talk } of PLANS) expect(talk).toContain(`${minutes} minutes`);
});

it("counts a minute to an expensive country as several of the day's", () => {
  expect([minutesFor("+919876543210"), minutesFor("+12125550123")]).toEqual([1, 1]);
  expect(minutesFor("+4915112345678")).toBeGreaterThan(3);
  expect(minutesFor("+8612345678901")).toBe(minutesFor("+4915112345678"));
});
