import type { DeskView } from "@/server/app/desk";
import { Handset } from "../call/Handset";
import { Wordmark } from "../shell/Header";
import { SoundSwitch } from "../shell/SoundSwitch";
import { VIEWS, type View } from "./useView";
import styles from "./workspace.module.css";

const NAMES: Record<View, string> = { desk: "Desk", phone: "Phone", account: "Account" };

/** Where you are, and whether a real phone would ring. */
export function AppBar({ view, line, phones }: { view: View; line: DeskView["line"]; phones: boolean }) {
  return (
    <header className={styles.bar}>
      <Wordmark />
      <nav aria-label="Dashboard">
        {VIEWS.map((one) => (
          <a key={one} href={`#${one}`} aria-current={one === view ? "page" : undefined}>
            {NAMES[one]}
          </a>
        ))}
      </nav>
      {(line || phones) && (
        <a className={styles.status} href="#phone" data-connected={line !== null}>
          <Handset />
          {line ? (line.settings.paused ? "Calls are paused" : `Rings ${line.phone}`) : "Connect your phone"}
        </a>
      )}
      <SoundSwitch />
    </header>
  );
}
