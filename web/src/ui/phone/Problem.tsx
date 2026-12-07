import styles from "./phone.module.css";

/** Always on the page, so screen readers announce a problem when it appears. */
export function Problem({ text }: { text: string | null }) {
  return (
    <p role="alert" className={styles.problem}>
      {text}
    </p>
  );
}
