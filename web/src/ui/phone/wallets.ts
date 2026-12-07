/** Finds the Solana wallets in this browser. This is the Wallet Standard handshake: each side announces itself to the other. */

import { useSyncExternalStore } from "react";

export interface WalletAccount {
  readonly address: string;
  readonly chains: readonly string[];
}

export interface Wallet {
  readonly name: string;
  readonly chains: readonly string[];
  readonly features: Readonly<Record<string, unknown>>;
}

interface AppApi {
  register: (...wallets: Wallet[]) => () => void;
}

export const MAINNET = "solana:mainnet";
const NEEDED = ["standard:connect", "solana:signMessage"];
const NONE: readonly Wallet[] = [];

let found = NONE;
let listening = false;
const readers = new Set<() => void>();

function change(next: readonly Wallet[]): void {
  found = next;
  for (const tell of readers) tell();
}

const usable = (wallet: Wallet) => wallet.chains.includes(MAINNET) && NEEDED.every((feature) => feature in wallet.features);

const api: AppApi = {
  register: (...wallets) => {
    const added = wallets.filter((wallet) => usable(wallet) && !found.includes(wallet));
    if (added.length) change([...found, ...added]);
    return () => change(found.filter((wallet) => !added.includes(wallet)));
  },
};

function listen(): void {
  if (listening) return;
  listening = true;
  window.addEventListener("wallet-standard:register-wallet", (event) => {
    const announce = (event as CustomEvent<unknown>).detail;
    if (typeof announce === "function") announce(api);
  });
  window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api }));
}

function subscribe(tell: () => void): () => void {
  readers.add(tell);
  listen();
  return () => readers.delete(tell);
}

export const useWallets = () => useSyncExternalStore(subscribe, () => found, () => NONE);
