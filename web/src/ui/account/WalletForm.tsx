import Form from "next/form";
import styles from "./wallet-form.module.css";

/** Looks a wallet up. Reading only, so it needs no connection. */
export function WalletForm({ id }: { id: string }) {
  return (
    <Form action="/account" className={styles.form}>
      <label htmlFor={id} className="visually-hidden">
        Solana wallet address
      </label>
      <input id={id} name="wallet" placeholder="Solana wallet address" autoComplete="off" spellCheck={false} required minLength={32} maxLength={44} />
      <button type="submit">Check</button>
    </Form>
  );
}
