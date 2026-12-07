import { useSyncExternalStore } from "react";

/** The parts of the dashboard. They live in the address, so a link or the back button can go to one. */
export const VIEWS = ["desk", "phone", "account"] as const;
export type View = (typeof VIEWS)[number];

const subscribe = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
};
const current = (): View => VIEWS.find((view) => window.location.hash === `#${view}`) ?? "desk";

export const useView = (): View => useSyncExternalStore(subscribe, current, () => "desk");
