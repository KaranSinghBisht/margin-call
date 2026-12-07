import { describe, expect, it } from "vitest";
import type { Change, Store } from "../storage/store";
import { testServices, WALLET } from "../testServices";
import { allUsers, changeSettings, connectLine, getLine, removeLine, userOfPhone } from "./lines";

const OTHER = "11111111111111111111111111111112";
const SECOND_PHONE = "+14155550100";

/** Lets something else happen just before the first write. */
function interrupted(store: Store, first: () => Promise<unknown>): Store {
  let waiting: (() => Promise<unknown>) | null = first;
  return {
    ...store,
    commit: async (change: Change) => {
      const run = waiting;
      waiting = null;
      await run?.();
      return store.commit(change);
    },
  };
}

describe("two changes at the same time", () => {
  it("keep the phone that was connected while settings were saved", async () => {
    const { services, connect, advance } = testServices();
    const old = await connect();
    advance(1_000);
    const replaced = interrupted(services.store, () => connect({}, WALLET, SECOND_PHONE));
    expect(await changeSettings(replaced, WALLET, old.since, { paused: true })).toBeNull();
    const line = await getLine(services.store, WALLET);
    expect(line?.phoneIndex).toBe(services.desk.vault.index(SECOND_PHONE));
    expect(line?.settings.paused).toBe(false);
  });

  it("keep both settings", async () => {
    const { services, connect } = testServices();
    const { since } = await connect();
    const busy = interrupted(services.store, () => changeSettings(services.store, WALLET, since, { callLinePct: 8 }));
    expect((await changeSettings(busy, WALLET, since, { paused: true }))?.settings).toEqual({ account: "phoenix", callLinePct: 8, paused: true });
  });

  it("don't remove a phone that was connected after the click", async () => {
    const { services, connect, advance } = testServices();
    const old = await connect();
    advance(1_000);
    await removeLine(interrupted(services.store, () => connect({}, WALLET, SECOND_PHONE)), WALLET, old.since);
    expect((await getLine(services.store, WALLET))?.phoneIndex).toBe(services.desk.vault.index(SECOND_PHONE));
    expect(await userOfPhone(services.store, old.phoneIndex)).toBeNull();
  });

  it("leave one wallet with the phone when two connect it", async () => {
    const { services, connect } = testServices();
    const line = await connect();
    await connectLine(interrupted(services.store, () => connect({}, OTHER)), WALLET, line);
    expect(await userOfPhone(services.store, line.phoneIndex)).toBe(WALLET);
    expect(await getLine(services.store, OTHER)).toBeNull();
    expect(await allUsers(services.store)).toEqual([WALLET]);
  });
});

it("forgets everything about a removed phone", async () => {
  const { services, connect } = testServices();
  const line = await connect();
  await removeLine(services.store, WALLET, line.since);
  expect([await getLine(services.store, WALLET), await userOfPhone(services.store, line.phoneIndex), await allUsers(services.store)]).toEqual([null, null, []]);
});
