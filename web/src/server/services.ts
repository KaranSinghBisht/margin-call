/** Puts the adapters together from the environment, once per process. */

import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { address, createSolanaRpc, isAddress } from "@solana/kit";
import { readConfig, type Config } from "./config";
import { phoneVault, type PhoneVault } from "./crypto/phones";
import { deriveKey, sealer, type Sealer } from "./crypto/seal";
import { guardClient, type GuardClient } from "./guard/chain";
import { operatorFrom } from "./guard/operator";
import { KnownError, reportError } from "./log";
import { jupiterReader, type Jupiter } from "./bets/jupiter";
import { worldReader, type World } from "./bets/world/reader";
import { claudeModel, type Model } from "./model/claude";
import { twilioPhone, type Phone } from "./phone/twilio";
import { phoenixReader, type Phoenix } from "./phoenix/reader";
import { memoryStore } from "./storage/memory";
import type { Store } from "./storage/store";
import { upstashStore } from "./storage/upstash";
import { googleCheck, type GoogleCheck } from "./user/google";

/** What it takes to run the phone line. */
export interface PhoneDesk {
  baseUrl: string;
  twilio: Phone;
  tokens: Sealer;
  vault: PhoneVault;
  voice: string | null;
  /** Set when calls should use the live voice. See `live/`. */
  liveVoice: string | null;
}

export interface Services {
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  /** Runs after the response has been sent. */
  later: (work: () => Promise<void>) => void;
  store: Store;
  phoenix: Phoenix;
  /** Prediction markets: anyone's bets, and the markets they're on. */
  jupiter: Jupiter;
  /** Null without WORLD_API_KEY, and for people in countries where World isn't available. */
  world: World | null;
  /** Null without GUARD_PROGRAM_ID, OPERATOR_SECRET_KEY and SOLANA_RPC_URL. Nothing can trade then. */
  guard: GuardClient | null;
  model: Model | null;
  /** Seals sessions. Null on Vercel until TOKEN_SECRET and storage are set, and then nobody can sign in. */
  tokens: Sealer | null;
  /** Turns Google ids into user ids. */
  userKey: Buffer | null;
  google: GoogleCheck | null;
  /** Null until Twilio, storage, the secrets and the public address are all set. */
  desk: PhoneDesk | null;
  config: Pick<Config, "baseUrl" | "serverless" | "development" | "watchSecret" | "callMinutesADay" | "world">;
}

async function guardFrom(config: Config["guard"]): Promise<GuardClient | null> {
  if (!config) return null;
  if (!isAddress(config.program)) throw new KnownError("GUARD_PROGRAM_ID isn't an address");
  const operator = await operatorFrom(config.operatorSecret);
  return guardClient({ program: address(config.program), operator, rpc: createSolanaRpc(config.rpcUrl), priorityFee: config.priorityFee });
}

function deskFrom({ baseUrl, twilio, tokenSecret, phoneKey, voice, liveVoice, upstash, serverless }: Config): PhoneDesk | null {
  if (!baseUrl || !twilio || !tokenSecret || !phoneKey || (serverless && !upstash)) return null;
  return { baseUrl, twilio: twilioPhone(twilio), tokens: sealer(tokenSecret), vault: phoneVault(phoneKey), voice, liveVoice };
}

/** On one computer, accounts live in memory and a secret that lasts as long is enough. */
function userSecret({ tokenSecret, serverless, upstash }: Config): string | null {
  if (serverless) return upstash && tokenSecret;
  return tokenSecret ?? randomBytes(32).toString("base64url");
}

async function build(): Promise<Services> {
  const config = readConfig(process.env);
  const secret = userSecret(config);
  const store = config.upstash ? upstashStore(config.upstash) : memoryStore();
  return {
    now: Date.now,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    later: (work) => after(() => work().catch((error: unknown) => reportError("work after a response", error))),
    store,
    phoenix: phoenixReader(config.phoenixUrl, Date.now),
    jupiter: jupiterReader(config.jupiter),
    world: config.world && worldReader(config.world),
    guard: await guardFrom(config.guard),
    // Without shared storage there is no daily limit to keep, so no model either.
    model: config.model && (config.upstash || !config.serverless) ? claudeModel(config.model, store) : null,
    desk: deskFrom(config),
    tokens: secret ? sealer(secret) : null,
    userKey: secret ? deriveKey(secret, "google ids") : null,
    google: secret && config.googleClientId ? googleCheck(config.googleClientId, Date.now) : null,
    config,
  };
}

/** Kept on `globalThis`, because each route can be its own bundle and memory storage has to be shared between them. */
const shared = globalThis as typeof globalThis & { marginCallServices?: Promise<Services> };

export function services(): Promise<Services> {
  shared.marginCallServices ??= build().catch((error: unknown) => {
    shared.marginCallServices = undefined;
    throw error;
  });
  return shared.marginCallServices;
}
