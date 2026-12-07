/** Environment variables, read once and checked. Anything unset is null, and the feature that needs it stays off. */

import { KnownError } from "./log";
import type { ModelConfig } from "./model/claude";
import type { TwilioConfig } from "./phone/twilio";
import type { UpstashConfig } from "./storage/upstash";

export type Environment = Record<string, string | undefined>;

export interface Config {
  /** Where Twilio can reach us, such as https://margincall.example. No slash at the end. */
  baseUrl: string | null;
  twilio: TwilioConfig | null;
  voice: string | null;
  /** "on" or the id of an ElevenLabs voice. Null keeps the ordinary voice. */
  liveVoice: string | null;
  upstash: UpstashConfig | null;
  tokenSecret: string | null;
  /** The client id of Google's sign-in button. Not a secret. */
  googleClientId: string | null;
  phoneKey: string | null;
  model: ModelConfig | null;
  guard: { program: string; operatorSecret: string; rpcUrl: string; priorityFee: number } | null;
  watchSecret: string | null;
  /** How long everyone together may be on the phone each day, in minutes. */
  callMinutesADay: number;
  phoenixUrl: string;
  /** Jupiter's prediction API. A key raises its limit of one request every two seconds. */
  jupiter: { baseUrl: string; apiKey: string | null };
  world: { baseUrl: string; apiKey: string } | null;
  /** On Vercel, requests go to many short-lived processes, so memory can't hold anything. */
  serverless: boolean;
  /** `next dev`: the site may also be opened on localhost. */
  development: boolean;
}

const MIN_SECRET_LENGTH = 32;

export function readConfig(env: Environment): Config {
  const text = (name: string) => env[name]?.trim() || null;
  const all = <T>(values: T) => (Object.values(values as object).every((value) => value !== null) ? (values as { [K in keyof T]: NonNullable<T[K]> }) : null);
  const secret = (name: string) => {
    const value = text(name);
    if (value && value.length < MIN_SECRET_LENGTH) throw new KnownError(`${name} must be at least ${MIN_SECRET_LENGTH} characters long`);
    return value;
  };
  const direct = text("ANTHROPIC_API_KEY");
  const apiKey = direct ?? text("OPENROUTER_API_KEY");
  const guard = all({ program: text("GUARD_PROGRAM_ID"), operatorSecret: text("OPERATOR_SECRET_KEY"), rpcUrl: url("SOLANA_RPC_URL", text("SOLANA_RPC_URL")) });
  return {
    baseUrl: url("PUBLIC_BASE_URL", text("PUBLIC_BASE_URL")),
    twilio: all({ accountSid: text("TWILIO_ACCOUNT_SID"), authToken: text("TWILIO_AUTH_TOKEN"), from: text("TWILIO_PHONE_NUMBER") }),
    voice: text("TWILIO_VOICE"),
    liveVoice: text("LIVE_VOICE"),
    upstash: all({ url: url("KV_REST_API_URL", text("KV_REST_API_URL")), token: text("KV_REST_API_TOKEN") }),
    tokenSecret: secret("TOKEN_SECRET"),
    googleClientId: text("GOOGLE_CLIENT_ID"),
    phoneKey: secret("PHONE_ENCRYPTION_KEY"),
    model: apiKey ? { apiKey, through: direct ? "anthropic" : "openrouter", dailyUsd: amount("MODEL_DAILY_USD", text("MODEL_DAILY_USD"), 1) } : null,
    guard: guard && { ...guard, priorityFee: amount("PRIORITY_FEE_MICROLAMPORTS", text("PRIORITY_FEE_MICROLAMPORTS"), 50_000) },
    watchSecret: secret("WATCH_SECRET"),
    callMinutesADay: amount("CALL_MINUTES_A_DAY", text("CALL_MINUTES_A_DAY"), 30),
    phoenixUrl: url("PHOENIX_API_URL", text("PHOENIX_API_URL")) ?? "https://perp-api.phoenix.trade",
    jupiter: { baseUrl: url("JUPITER_API_URL", text("JUPITER_API_URL")) ?? "https://api.jup.ag/prediction/v1", apiKey: text("JUPITER_API_KEY") },
    world: all({ baseUrl: url("WORLD_API_URL", text("WORLD_API_URL")) ?? "https://api.world.xyz", apiKey: text("WORLD_API_KEY") }),
    serverless: text("VERCEL") !== null,
    development: env.NODE_ENV !== "production",
  };
}

function url(name: string, value: string | null): string | null {
  if (!value) return null;
  if (!URL.canParse(value) || !/^https?:$/.test(new URL(value).protocol)) throw new KnownError(`${name} isn't a web address`);
  return value.replace(/\/+$/, "");
}

function amount(name: string, value: string | null, fallback: number): number {
  if (value === null) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) throw new KnownError(`${name} isn't a number`);
  return parsed;
}
