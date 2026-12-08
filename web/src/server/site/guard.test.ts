import { expect, it } from "vitest";
import { GUARD, SITE, START, testServices, WALLET } from "../testServices";
import { showGuards } from "./guard";

interface Shown {
  accounts: { armed: boolean; onHold: boolean; holdUntil: number | null }[];
}

const show = async (services: Parameters<typeof showGuards>[1]) => (await (await showGuards(new Request(`${SITE}/api/guard?wallet=${WALLET}`), services)).json()) as Shown;

it("says when a hold ends from the slot time it measures", async () => {
  // The stand-in node measures 213 ms a slot, so 8,451 slots are half an hour. At an assumed 400 ms they'd have read as 56 minutes.
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 9_451n } });
  const { accounts } = await show(services);
  expect(accounts).toMatchObject([{ armed: true, onHold: true }]);
  expect(Math.round((accounts[0].holdUntil! - START) / 60_000)).toBe(30);
  expect(guard.slotMs).toHaveBeenCalledTimes(1);
});

it("doesn't measure anything when no guard is on hold", async () => {
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 1_000n } });
  expect((await show(services)).accounts).toMatchObject([{ armed: true, onHold: false, holdUntil: null }]);
  expect(guard.slotMs).not.toHaveBeenCalled();
});

it("still shows the guard and its hold when the node can't say how fast slots come, without an end it can't know", async () => {
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 9_451n } });
  guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
  expect((await show(services)).accounts).toMatchObject([{ armed: true, onHold: true, holdUntil: null }]);
});

it("times a hold with the last slot time it measured, for ten minutes", async () => {
  const { services, guard, advance } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 9_451n } });
  await show(services);
  guard.slotMs.mockRejectedValue(new Error("The RPC is down"));
  advance(9 * 60_000);
  expect((await show(services)).accounts[0].holdUntil).not.toBeNull();
  advance(2 * 60_000);
  expect((await show(services)).accounts[0].holdUntil).toBeNull();
});
