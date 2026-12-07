import { expect, it, vi } from "vitest";
import { actOnPlay } from "../play/play";
import { SOL, testServices, WALLET } from "../testServices";
import { watchPass } from "../watch/pass";
import { memoryStore } from "./memory";
import { preload } from "./preload";

it("gives each answer once, and asks again after that or after a write", async () => {
  const store = memoryStore();
  await store.set("a", 1);
  await store.set("b", 1);
  const read = await preload(store, ["a", "b", "missing"]);
  await store.set("a", 2);
  expect([await read.get("a"), await read.get("a"), await read.get("missing")]).toEqual([1, 2, null]);
  await read.set("b", 3);
  expect(await read.get("b")).toBe(3);
});

it("keeps a quiet round of the watcher cheap", async () => {
  const { services, connect } = testServices({ quotes: [SOL] });
  await connect({ account: "play" });
  await actOnPlay(services, WALLET, { kind: "add", symbol: "SOL", side: "long", size: 20, price: SOL.price }, "site");
  await watchPass(services);
  const used = (["get", "getMany", "set", "commit", "increment", "members", "delete"] as const).map((name) => vi.spyOn(services.store, name));
  await watchPass(services);
  expect(used.reduce((sum, spy) => sum + spy.mock.calls.length, 0)).toBeLessThanOrEqual(5);
});
