import { expect, it } from "vitest";
import { GUARD, SITE, START, testServices, WALLET } from "../testServices";
import { showGuards } from "./guard";

interface Shown {
  accounts: { armed: boolean; holdUntil: number | null }[];
}

const show = async (services: Parameters<typeof showGuards>[1]) => (await (await showGuards(new Request(`${SITE}/api/guard?wallet=${WALLET}`), services)).json()) as Shown;

it("says when a hold ends from the slot time it measures", async () => {
  // The stand-in node measures 213 ms a slot, so 8,451 slots are half an hour. At an assumed 400 ms they'd have read as 56 minutes.
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 9_451n } });
  const { accounts } = await show(services);
  expect(accounts).toMatchObject([{ armed: true }]);
  expect(Math.round((accounts[0].holdUntil! - START) / 60_000)).toBe(30);
  expect(guard.slotMs).toHaveBeenCalledTimes(1);
});

it("doesn't measure anything when no guard is on hold", async () => {
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 1_000n } });
  expect((await show(services)).accounts).toMatchObject([{ armed: true, holdUntil: null }]);
  expect(guard.slotMs).not.toHaveBeenCalled();
});

it("shows no end it can't know: the page fails instead when the node can't say how fast slots come", async () => {
  const { services, guard } = testServices({ slot: 1_000n, guard: { ...GUARD, holdUntilSlot: 9_451n } });
  guard.slotMs.mockRejectedValueOnce(new Error("The RPC is down"));
  await expect(show(services)).rejects.toThrow("The RPC is down");
});
