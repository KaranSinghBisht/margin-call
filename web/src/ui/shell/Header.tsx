import Link from "next/link";
import { Mark } from "../brand/Mark";
import { SoundSwitch } from "./SoundSwitch";
import styles from "./shell.module.css";

export const REPOSITORY = "https://github.com/KaranSinghBisht/margin-call";

export function Wordmark() {
  return (
    <Link href="/" className={styles.wordmark}>
      <Mark className={styles.mark} />
      Margin Call
    </Link>
  );
}

export function Header() {
  return (
    <header className={styles.header}>
      <Wordmark />
      <nav className={styles.links} aria-label="Main">
        <Link href="/app">Dashboard</Link>
        <Link href="/#pricing" data-minor>
          Pricing
        </Link>
        <a href={REPOSITORY} data-minor>
          Code
        </a>
        <SoundSwitch />
      </nav>
    </header>
  );
}
