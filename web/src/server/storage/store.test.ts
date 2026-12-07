import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { memoryStore } from "./memory";
import type { Store } from "./store";
import { upstashStore } from "./upstash";

const stores: [name: string, make: () => Store][] = [["memory", () => memoryStore()]];
/** GitHub's checks run these against a real Redis behind an Upstash-compatible proxy. */
const { TEST_REDIS_URL: url, TEST_REDIS_TOKEN: token } = process.env;
if (url && token) stores.push(["redis", () => upstashStore({ url, token })]);

describe.each(stores)("commit, in %s", (_, make) => {
  const setup = () => {
    const id = randomUUID();
    return { store: make(), key: (name: string) => `${id}:${name}` };
  };

  it("does everything at once", async () => {
    const { store, key } = setup();
    await store.set(key("old"), { phone: "+91 •••• 3210", since: 1 });
    await store.addToSet(key("all"), "former");
    const done = await store.commit({
      expect: [[key("old"), { phone: "+91 •••• 3210", since: 1 }], [key("new"), null]],
      set: [[key("new"), { nested: { list: [], text: 'a "quote" and a \\' } }], [key("owner"), "wallet"]],
      remove: [key("old")],
      join: [[key("all"), "wallet"]],
      leave: [[key("all"), "former"]],
    });
    expect(done).toBe(true);
    expect(await store.get(key("old"))).toBeNull();
    expect(await store.get(key("new"))).toEqual({ nested: { list: [], text: 'a "quote" and a \\' } });
    expect(await store.get(key("owner"))).toBe("wallet");
    expect(await store.members(key("all"))).toEqual(["wallet"]);
  });

  it("does nothing at all if one thing has changed", async () => {
    const { store, key } = setup();
    await store.set(key("a"), 1);
    await store.set(key("b"), 2);
    const write = { set: [[key("c"), 3]], remove: [key("a")], join: [[key("all"), "x"]] } as const;
    expect(await store.commit({ expect: [[key("a"), 1], [key("b"), 1]], ...write })).toBe(false);
    expect(await store.commit({ expect: [[key("a"), null]], ...write })).toBe(false);
    expect(await store.commit({ expect: [[key("missing"), 1]], ...write })).toBe(false);
    expect([await store.get(key("a")), await store.get(key("c")), await store.members(key("all"))]).toEqual([1, null, []]);
  });

  it("lets one of many through", async () => {
    const { store, key } = setup();
    await store.set(key("turn"), 0);
    const tries = Array.from({ length: 12 }, (_, name) => store.commit({ expect: [[key("turn"), 0]], set: [[key("turn"), name + 1]] }));
    expect((await Promise.all(tries)).filter(Boolean)).toHaveLength(1);
  });
});
