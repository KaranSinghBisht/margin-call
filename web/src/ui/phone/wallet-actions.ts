/** What the page asks a wallet to do. Every one of these shows the owner a window to approve. */

import { MAINNET, type Wallet, type WalletAccount } from "./wallets";

interface Connect {
  connect: () => Promise<{ accounts: readonly WalletAccount[] }>;
}
interface SignMessage {
  signMessage: (input: { account: WalletAccount; message: Uint8Array }) => Promise<readonly { signature: Uint8Array }[]>;
}
interface SignAndSend {
  signAndSendTransaction: (input: { account: WalletAccount; transaction: Uint8Array; chain: string }) => Promise<readonly unknown[]>;
}

/** A problem with a sentence the owner can act on. */
export class WalletProblem extends Error {
  override name = "WalletProblem";
}

const SEND = "solana:signAndSendTransaction";
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
export const shorten = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** Wallets word a refusal in their own ways; most use code 4001. */
function explain(error: unknown): WalletProblem {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const refused = code === 4001 || /reject|cancel|declin|denied/i.test(String(message));
  return new WalletProblem(refused ? "You cancelled it in your wallet." : "Your wallet couldn’t do that. Unlock it and try again.");
}

const asking = async <T>(request: Promise<T>): Promise<T> =>
  request.catch((error: unknown) => {
    throw explain(error);
  });

/** The account to use: the one asked for, or the first one the wallet shares. */
export async function connect(wallet: Wallet, address?: string): Promise<WalletAccount> {
  const { accounts } = await asking((wallet.features["standard:connect"] as Connect).connect());
  const account = accounts.find((one) => one.chains.includes(MAINNET) && (!address || one.address === address));
  if (!account) throw new WalletProblem(address ? `Switch ${wallet.name} to ${shorten(address)} and try again.` : `${wallet.name} didn’t share a Solana account.`);
  return account;
}

/** Signs a text and returns the signature in base64. */
export async function signText(wallet: Wallet, account: WalletAccount, text: string): Promise<string> {
  const message = new TextEncoder().encode(text);
  const [signed] = await asking((wallet.features["solana:signMessage"] as SignMessage).signMessage({ account, message }));
  return toBase64(signed.signature);
}

export const canSend = (wallet: Wallet) => SEND in wallet.features;

/** Signs a transaction, given in base64, and sends it to mainnet. */
export async function signAndSend(wallet: Wallet, account: WalletAccount, transaction: string): Promise<void> {
  await asking((wallet.features[SEND] as SignAndSend).signAndSendTransaction({ account, transaction: fromBase64(transaction), chain: MAINNET }));
}
