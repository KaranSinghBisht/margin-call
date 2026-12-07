import Link from "next/link";
import { REPOSITORY } from "./Header";
import styles from "./shell.module.css";

const MENU = [
  { key: "1", words: "For the dashboard", href: "/app" },
  { key: "2", words: "To check a wallet", href: "/account" },
  { key: "3", words: "To read the code", href: REPOSITORY },
  { key: "0", words: "To hear it all again", href: "/" },
] as const;

/** The end of the page answers like a phone line. */
export function Footer() {
  return (
    <footer className={styles.footer}>
      <nav aria-label="More">
        <ul className={styles.menu}>
          {MENU.map(({ key, words, href }) => (
            <li key={key}>
              <Link href={href}>
                <span className={styles.digit} aria-hidden>
                  {key}
                </span>
                <span>
                  {words}
                  <span className={styles.press} aria-hidden>
                    press {key}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p>Built for the Solana Perps and Prediction Markets hackathon, December 2026. Not made by Phoenix, and not financial advice.</p>
    </footer>
  );
}
