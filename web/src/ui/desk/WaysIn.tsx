"use client";

import { useEffect, useRef } from "react";
import { signIn } from "../phone/api";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { useWallets } from "../phone/wallets";
import { enterWithGoogle } from "./api";
import styles from "./desk.module.css";

interface GoogleIds {
  initialize: (options: { client_id: string; callback: (answer: { credential: string }) => void }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void;
}

const SCRIPT = "https://accounts.google.com/gsi/client";
const googleIds = () => (window as unknown as { google?: { accounts: { id: GoogleIds } } }).google?.accounts.id;

function loadGoogle(): Promise<void> {
  if (googleIds()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`) ?? document.createElement("script");
    script.addEventListener("load", () => resolve());
    script.addEventListener("error", () => reject(new Error("Google’s sign-in didn’t load")));
    if (script.isConnected) return;
    script.src = SCRIPT;
    script.async = true;
    document.head.append(script);
  });
}

/** Google's own button. It's only loaded where it's shown, so nobody else is seen by Google. */
function GoogleButton({ clientId, onCredential }: { clientId: string; onCredential: (credential: string) => void }) {
  const place = useRef<HTMLDivElement>(null);
  const tell = useRef(onCredential);
  useEffect(() => {
    tell.current = onCredential;
  }, [onCredential]);
  useEffect(() => {
    let gone = false;
    loadGoogle().then(
      () => {
        const ids = googleIds();
        if (gone || !ids || !place.current) return;
        ids.initialize({ client_id: clientId, callback: ({ credential }) => tell.current(credential) });
        ids.renderButton(place.current, { theme: "outline", size: "large", text: "continue_with", shape: "rectangular", width: 260 });
      },
      // An ad blocker, most likely. The other ways in still work.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [clientId]);
  return <div ref={place} className={styles.google} />;
}

/** Every way to prove who you are. `onIn` runs once the server has accepted one. */
export function WaysIn({ google, onIn, quiet = false }: { google: string | null; onIn: () => Promise<void>; quiet?: boolean }) {
  const wallets = useWallets();
  const { busy, problem, run } = useTask();
  const enter = (prove: () => Promise<unknown>) =>
    run(async () => {
      await prove();
      await onIn();
    });
  return (
    <div className={styles.ways}>
      {wallets.map((wallet) => (
        <button key={wallet.name} type="button" className={quiet ? styles.main : styles.outline} disabled={busy} onClick={() => enter(() => signIn(wallet))}>
          Continue with {wallet.name}
        </button>
      ))}
      {google && <GoogleButton clientId={google} onCredential={(credential) => void enter(() => enterWithGoogle(credential))} />}
      {wallets.length === 0 && <p>To sign in with Phantom, Solflare or MetaMask, open this page in a browser that has one, or inside the wallet’s app.</p>}
      {busy && <p role="status">Waiting for your approval.</p>}
      <Problem text={problem} />
    </div>
  );
}
