import { useState } from "react";
import type { LineView } from "@/server/line/view";
import { removePhone, saveSettings } from "./api";
import { Problem } from "./Problem";
import { useTask } from "./useTask";
import styles from "./phone.module.css";

interface Props {
  line: LineView;
  onChange: (line: LineView) => void;
  onRemoved: () => void;
}

export function LineSettings({ line, onChange, onRemoved }: Props) {
  const { callLinePct, paused } = line.settings;
  const [percent, setPercent] = useState(String(callLinePct));
  const { busy, problem, run } = useTask();
  const wanted = Number(percent);
  const valid = wanted >= 1 && wanted <= 50;
  const save = (change: Parameters<typeof saveSettings>[0]) => run(async () => onChange((await saveSettings(change)).line));
  return (
    <section>
      <h2 className={styles.title}>When it rings</h2>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void save({ callLinePct: wanted });
        }}
      >
        <label className={styles.inline}>
          Ring me when a position is within
          <input type="number" min={1} max={50} step={0.5} value={percent} onChange={(event) => setPercent(event.target.value)} />% of liquidation
        </label>
        <div className={styles.actions}>
          <button type="submit" className={styles.dark} disabled={busy || !valid || wanted === callLinePct}>
            Save
          </button>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => save({ paused: !paused })}>
            {paused ? "Start warning calls again" : "Pause warning calls"}
          </button>
          <button
            type="button"
            className={styles.quiet}
            disabled={busy}
            onClick={() =>
              run(async () => {
                await removePhone();
                onRemoved();
              })
            }
          >
            Remove this phone
          </button>
        </div>
        <Problem text={problem} />
      </form>
    </section>
  );
}
