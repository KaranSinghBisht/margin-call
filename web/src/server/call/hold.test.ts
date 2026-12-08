import { expect, it } from "vitest";
import { slotTime } from "../guard/slots";
import { person, testServices } from "../testServices";
import { watchPass } from "../watch/pass";

/** A real position in danger, a connected phone, and the watcher's first look. */
async function ringing() {
  const test = testServices();
  await test.connect();
  await watchPass(test.services);
  return { ...test, someone: person(test.services, test.dialled[0]) };
}

it("asks the guard for half an hour on the clock when the person presses 3", async () => {
  const { guard, someone } = await ringing();
  await someone.pickUp();
  expect(await someone.press("3")).toContain("I'll leave it alone for half an hour.");
  // The stand-in node measures 213 ms a slot: 8,451 slots are 30 minutes. The 4,500 of the old 400 ms would be 16.
  expect(guard.hold).toHaveBeenCalledWith(expect.objectContaining({ subaccount: 0 }), 8_451, 4n, expect.any(Number));
});

it("promises the shorter time when the program's 9,000 slots don't last half an hour", async () => {
  const { guard, someone } = await ringing();
  guard.slotMs.mockResolvedValue(150);
  await someone.pickUp();
  expect(await someone.press("3")).toContain("I'll leave it alone for 22 minutes.");
  expect(guard.hold).toHaveBeenCalledWith(expect.anything(), 9_000, 4n, expect.any(Number));
});

it("holds on the last slot time it measured when the node can't say just now, and not at all when it never could", async () => {
  const first = await ringing();
  await slotTime(first.services);
  first.guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
  await first.someone.pickUp();
  expect(await first.someone.press("3")).toContain("I'll leave it alone for half an hour.");
  expect(first.guard.hold).toHaveBeenCalledWith(expect.anything(), 8_451, 4n, expect.any(Number));

  const never = await ringing();
  never.guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
  await never.someone.pickUp();
  expect(await never.someone.press("3")).toContain("it may still cut the position");
  expect(never.guard.hold).not.toHaveBeenCalled();
});
