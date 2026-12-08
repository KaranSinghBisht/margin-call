import { expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/server/line/lines";
import { UNWATCHED, watchedBy } from "./watched";

const line = (account: "play" | "phoenix") => ({ settings: { ...DEFAULT_SETTINGS, account } });

it("says a real account is watched only when a phone is set to it and the watcher runs", () => {
  expect(watchedBy({ line: line("phoenix"), watcherAt: 1 })).toBe("day and night");
  expect(watchedBy({ line: line("phoenix"), watcherAt: null })).toBe("page open");
  expect(watchedBy({ line: null, watcherAt: 1 })).toBe("no phone");
});

it("counts a phone that was just connected as not watching the real account, because it starts on play money", () => {
  expect(DEFAULT_SETTINGS.account).toBe("play");
  expect(watchedBy({ line: { settings: DEFAULT_SETTINGS }, watcherAt: 1 })).toBe("another account");
  expect(UNWATCHED["another account"]).toContain("we don’t ask the guard for its cut");
});
