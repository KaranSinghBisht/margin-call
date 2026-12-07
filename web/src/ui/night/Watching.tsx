import { clockTime, percent } from "../format";
import { ACCOUNT, type Choice, cutOf } from "./replay";
import styles from "./night.module.css";

interface Props {
  choice: Choice;
  answered: boolean;
  cut: boolean;
  onSkip: () => void;
}

function explain({ choice, answered, cut }: Props): string {
  const event = cutOf(choice);
  const line = percent(ACCOUNT.actLineBps / 100, 0);
  if (choice === "half") return "You cut it in half and went back to sleep.";
  if (choice === "close") return "You closed it and went back to sleep.";
  if (cut && event) return `${clockTime(event.t)}. Only ${line} left, so the guard cut it in half by itself.`;
  if (choice === "hold") return `You’re holding. If it gets to ${line}, the guard cuts it in half without you.`;
  return `${answered ? "You changed nothing." : "Nobody picked up."} If it gets to ${line}, the guard cuts it in half without you.`;
}

export function Watching(props: Props) {
  return (
    <div className={styles.watching}>
      <p className={`voice ${styles.explain}`} role="status">
        {explain(props)}
      </p>
      <button type="button" className={styles.quiet} onClick={props.onSkip}>
        Skip to noon
      </button>
    </div>
  );
}
