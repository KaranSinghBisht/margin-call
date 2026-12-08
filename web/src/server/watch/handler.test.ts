import { expect, it } from "vitest";
import { SITE, START, testServices } from "../testServices";
import { watch, watching } from "./handler";

const status = async (services: Parameters<typeof watching>[1]) => (await watching(new Request(`${SITE}/api/watch`), services)).json();
const pass = (services: Parameters<typeof watch>[1], secret: string) =>
  watch(new Request(`${SITE}/api/watch`, { method: "POST", headers: { authorization: `Bearer ${secret}` } }), services);

it("tells anyone whether the watcher is running, from its last full look", async () => {
  const { services, advance } = testServices();
  expect(await status(services)).toEqual({ running: false, lastLook: null });
  expect((await pass(services, services.config.watchSecret)).status).toBe(200);
  expect(await status(services)).toEqual({ running: true, lastLook: new Date(START).toISOString() });
  advance(149_000);
  expect(await status(services)).toMatchObject({ running: true });
  // Two missed minutes and a bit: it counts as stopped, and the dashboard says so too.
  advance(2_000);
  expect(await status(services)).toEqual({ running: false, lastLook: null });
});

it("lets everyone who asks share one answer for half a minute", async () => {
  const response = await watching(new Request(`${SITE}/api/watch`), testServices().services);
  expect(response.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=30");
});

it("doesn't count a pass that only looked at real money, or one with the wrong secret", async () => {
  const { services } = testServices();
  await expect(pass(services, "not the secret")).rejects.toMatchObject({ status: 401 });
  const onlyReal = new Request(`${SITE}/api/watch?only=real`, { method: "POST", headers: { authorization: `Bearer ${services.config.watchSecret}` } });
  expect((await watch(onlyReal, services)).status).toBe(200);
  expect(await status(services)).toEqual({ running: false, lastLook: null });
});
