import styles from "./home.module.css";

const STEPS = [
  { title: "It watches", text: "Your Phoenix positions, every 15 seconds, from public data. It never needs your wallet’s private key." },
  { title: "It rings", text: "When a position comes within 5% of liquidation, or the line you set. Up to three times, a minute apart." },
  { title: "You decide", text: "Press 1 to cut it in half, 2 to close it, 3 to hold. Or just talk: anything that trades is read back first." },
  { title: "Or you sleep", text: "If it gets to 2% and you haven’t told it to hold, the program makes the cut you chose when you set it up." },
];

export function Steps() {
  return (
    <section className={styles.section}>
      <h2 className={`voice ${styles.title}`}>What happens at 2 in the morning</h2>
      <ol className={styles.steps}>
        {STEPS.map((step) => (
          <li key={step.title}>
            <h3>{step.title}</h3>
            <p>{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
