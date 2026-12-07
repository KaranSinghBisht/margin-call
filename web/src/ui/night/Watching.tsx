import { clockTime, percent } from "../format";
import { ACCOUNT, type Choice, cutOf } from "./replay";
import styles from "./night.module.css";

interface Props {
  choice: Choice;
  cut: boolean;
  onSkip: () => void;
}

function explain(choice: Choice, cut: boolean): string {
  const event = cutOf(choice);
  const line = percent(ACCOUNT.actLineBps / 100, 0);
  if (choice === "half") return "You cut it in half and went back to sleep.";
  if (choice === "close") return "You closed it and went back to sleep.";
  if (cut && event) return `${clockTime(event.t)}. Only ${line} left, so the guard cut it in half by itself.`;
  if (choice === "hold") return `You’re holding. If it gets to ${line}, the guard cuts it in half without you.`;
  return `Nobody picked up. If it gets to ${line}, the guard cuts it in half without you.`;
}

export function Watching({ choice, cut, onSkip }: Props) {
  return (
    <div className={styles.watching}>
      <p className={`voice ${styles.explain}`} role="status">
        {explain(choice, cut)}
      </p>
      <button type="button" className={styles.quiet} onClick={onSkip}>
        Skip to noon
      </button>
    </div>
  );
}
