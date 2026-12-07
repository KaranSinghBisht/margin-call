"use client";

import { type KeyboardEvent, type ReactNode, useId, useRef } from "react";
import styles from "./workspace.module.css";

export interface Tab<Id extends string> {
  id: Id;
  label: string;
  count?: number;
}

interface Props<Id extends string> {
  /** Names the group for people who can't see it. */
  label: string;
  tabs: readonly Tab<Id>[];
  active: Id;
  onPick: (id: Id) => void;
  children: ReactNode;
}

/** A row of tabs with one panel under it. The arrow keys move between them. */
export function Tabs<Id extends string>({ label, tabs, active, onPick, children }: Props<Id>) {
  const base = useId();
  const row = useRef<HTMLDivElement>(null);
  const step = (event: KeyboardEvent) => {
    const by = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    const next = (tabs.findIndex(({ id }) => id === active) + by + tabs.length) % tabs.length;
    onPick(tabs[next].id);
    row.current?.querySelectorAll<HTMLElement>("[role=tab]")[next]?.focus();
  };
  return (
    <>
      <div ref={row} className={styles.tabs} role="tablist" aria-label={label} onKeyDown={step}>
        {tabs.map(({ id, label: words, count }) => (
          <button key={id} type="button" role="tab" id={`${base}-${id}`} aria-selected={id === active} aria-controls={`${base}-panel`} tabIndex={id === active ? 0 : -1} onClick={() => onPick(id)}>
            {words}
            {count ? <span className="figures">{count}</span> : null}
          </button>
        ))}
      </div>
      <div className={styles.panel} role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-${active}`}>
        {children}
      </div>
    </>
  );
}
