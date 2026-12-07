import { useCallback, useEffect, useRef, useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { type Changed, readDesk } from "./api";

const EVERY_MS = 3_000;
/** While they're on the phone, so that the words keep up. */
const EVERY_TALKING_MS = 1_000;
/** Browsers slow down hidden pages anyway. Still often enough for the page to ring. */
const EVERY_HIDDEN_MS = 15_000;
/** After this long without a touch, a forgotten tab looks far less often, because every look costs us. */
const FORGOTTEN_AFTER_MS = 20 * 60_000;
const EVERY_FORGOTTEN_MS = 60_000;
const TOUCHES = ["pointerdown", "pointermove", "keydown", "scroll"] as const;

function pause(touchedAt: number, talking: boolean): number {
  if (talking && !document.hidden) return EVERY_TALKING_MS;
  if (Date.now() - touchedAt > FORGOTTEN_AFTER_MS) return EVERY_FORGOTTEN_MS;
  return document.hidden ? EVERY_HIDDEN_MS : EVERY_MS;
}

export interface Desk {
  view: DeskView;
  /** The last reading failed, so what's shown is old. */
  stale: boolean;
  /** Shows what a change led to, without waiting for the next reading. */
  apply: (change: Promise<Changed>) => Promise<Changed>;
  /** The newest view, also from inside a call. */
  latest: () => DeskView;
}

/** Keeps the dashboard up to date. Readings that started before a change are dropped, so nothing jumps back. */
export function useDesk(first: DeskView): Desk {
  const [view, setView] = useState(first);
  const [stale, setStale] = useState(false);
  const newest = useRef(first);
  const changes = useRef(0);

  const show = useCallback((next: DeskView) => {
    newest.current = next;
    setView(next);
    setStale(false);
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    let touchedAt = Date.now();
    const look = async () => {
      const before = changes.current;
      const next = await readDesk().catch(() => null);
      if (gone) return;
      if (!next) setStale(true);
      else if (changes.current === before) show(next);
      timer = setTimeout(look, pause(touchedAt, newest.current.onThePhone));
    };
    timer = setTimeout(look, EVERY_MS);
    const lookNow = () => {
      touchedAt = Date.now();
      clearTimeout(timer);
      void look();
    };
    const onShow = () => !document.hidden && lookNow();
    const onTouch = () => {
      if (pause(touchedAt, false) === EVERY_FORGOTTEN_MS) lookNow();
      else touchedAt = Date.now();
    };
    document.addEventListener("visibilitychange", onShow);
    for (const touch of TOUCHES) window.addEventListener(touch, onTouch, { passive: true });
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
      for (const touch of TOUCHES) window.removeEventListener(touch, onTouch);
    };
  }, [show]);

  const apply = useCallback(
    async (change: Promise<Changed>) => {
      const mine = ++changes.current;
      const done = await change;
      if (changes.current === mine) show(done.desk);
      return done;
    },
    [show],
  );
  const latest = useCallback(() => newest.current, []);
  return { view, stale, apply, latest };
}
