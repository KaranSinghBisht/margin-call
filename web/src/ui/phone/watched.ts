/** Whether anything of ours is looking at a real account. A guard nobody looks at only cuts when someone else asks it to. */

export type Watched = "day and night" | "no phone" | "another account" | "page open";

interface Seen {
  line: { settings: { account: "play" | "phoenix" } } | null;
  watcherAt: number | null;
}

/** Our watcher goes through the connected phones, and looks at the one account each of them is set to. */
export function watchedBy({ line, watcherAt }: Seen): Watched {
  if (!line) return "no phone";
  if (line.settings.account !== "phoenix") return "another account";
  return watcherAt ? "day and night" : "page open";
}

export const UNWATCHED: Record<Exclude<Watched, "day and night">, string> = {
  "no phone": "Our watcher only looks at an account whose phone is connected. Until yours is, nobody is rung about this account, and we don’t ask the guard for its cut.",
  "another account": "Your phone is set to the play account. Until it watches your real one, nobody is rung about this account, and we don’t ask the guard for its cut.",
  "page open": "Our watcher isn’t running right now. Until it is, your phone rings and we ask the guard for its cut only while this dashboard is open.",
};
