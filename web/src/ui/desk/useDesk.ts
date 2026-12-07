import { useCallback, useEffect, useRef, useState } from "react";
import type { DeskView } from "@/server/app/desk";
import { type Changed, readDesk } from "./api";

const EVERY_MS = 3_000;
/** Browsers slow down hidden pages anyway. */
const EVERY_HIDDEN_MS = 15_000;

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
    const look = async () => {
      const before = changes.current;
      const next = await readDesk().catch(() => null);
      if (gone) return;
      if (!next) setStale(true);
      else if (changes.current === before) show(next);
      timer = setTimeout(look, document.hidden ? EVERY_HIDDEN_MS : EVERY_MS);
    };
    timer = setTimeout(look, EVERY_MS);
    const onShow = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      void look();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShow);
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
