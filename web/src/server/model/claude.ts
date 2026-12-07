/**
 * Helps with what the rules don't understand. The model only writes a sentence. Either it's said out loud, and then it is dropped
 * unless every number in it is in the account. Or it's what the caller meant in plainer words, which go through the rules again.
 */

import Anthropic from "@anthropic-ai/sdk";
import { checkNumbers } from "@/core";
import type { AccountFacts } from "@/core/types";
import { reportError } from "../log";
import type { Store } from "../storage/store";
import { cost, reserve } from "./budget";
import { question, SYSTEM } from "./prompt";

/** Something to say, or what the caller meant in words the rules know. See `takeReworded` in core. */
export type Thought = { say: string } | { means: string };

export interface Model {
  /** Null when there is no answer to trust: too slow, over the daily limit, or a number we don't have. */
  answer(asked: string, facts: AccountFacts, timeoutMs: number, previous?: string): Promise<Thought | null>;
}

export interface ModelConfig {
  apiKey: string;
  /** OpenRouter takes the same requests as Anthropic and charges the same for this model. */
  through: "anthropic" | "openrouter";
  dailyUsd: number;
}

const MODELS = { anthropic: "claude-haiku-5-5", openrouter: "anthropic/claude-haiku-5.5" };
const OPENROUTER = "https://openrouter.ai/api";
/** The question is about someone's money, so OpenRouter may only pass it to providers that don't store it. */
const PRIVATELY = { provider: { data_collection: "deny" } };
const MAX_TOKENS = 160;
const MAX_LENGTH = 320;

/** Hearing "I've closed it" when nothing happened is the worst mistake possible, so these are dropped whatever they mean. */
const CLAIMS_ACTION = [
  /\b(i|we)(['’](ve|ll|m|re|d))?\b[^.?!]*\b((clos|cut|sell|sold|reduc|trim|trad|h[eo]ld|cancel|bought|buy|mov|set|add|transfer|withdr|deposit)\w*|open(ed|ing| an?\b))/i,
  /\b(now|just|already|been) (closed|cut|sold|reduced|trimmed|halved|cancell?ed|placed|executed)\b/i,
  /^\W*(ok(ay)?|sure|alright)?\W*done\b/i,
];

/** The sentences from the start that aren't too long to listen to. */
function fitting(text: string): string {
  let kept = "";
  for (const sentence of text.split(/(?<=[.?!])\s+/)) {
    if (`${kept} ${sentence}`.trim().length > MAX_LENGTH) break;
    kept = `${kept} ${sentence}`.trim();
  }
  return kept;
}

/** The answer ready to be spoken, or null if it can't be trusted. */
export function vet(text: string, facts: AccountFacts): string | null {
  const spoken = fitting(text.replace(/[*_#`~|<>[\]{}\\]/g, "").replace(/\s+/g, " ").trim());
  if (!spoken || /https?:|www\./i.test(spoken)) return null;
  if (CLAIMS_ACTION.some((claim) => claim.test(spoken)) || !checkNumbers(spoken, facts).ok) return null;
  return /[.?!]$/.test(spoken) ? spoken : `${spoken}.`;
}

const MAX_PLAIN = 120;

export function readThought(text: string, facts: AccountFacts): Thought | null {
  const line = text.trim();
  const plain = /^DO:\s*([^\n]+)$/i.exec(line)?.[1].trim();
  if (plain) return plain.length <= MAX_PLAIN ? { means: plain } : null;
  const say = /^DO:/i.test(line) ? null : vet(line.replace(/^SAY:\s*/i, ""), facts);
  return say ? { say } : null;
}

export function claudeModel({ apiKey, through, dailyUsd }: ModelConfig, store: Store, now: () => number = Date.now, send?: typeof fetch): Model {
  const account = through === "openrouter" ? { apiKey: null, authToken: apiKey, baseURL: OPENROUTER } : { apiKey, authToken: null };
  // No retries: by the time one finished, the caller would have heard silence for too long.
  const client = new Anthropic({ ...account, maxRetries: 0, fetch: send });
  return {
    async answer(asked, facts, timeoutMs, previous) {
      const content = question(asked, facts, previous);
      // A token is at least one byte, so this can't be too low.
      const most = cost(Buffer.byteLength(SYSTEM + content) + 100, MAX_TOKENS);
      const settle = await reserve(store, dailyUsd, now(), most);
      if (!settle) return null;
      try {
        const message = await client.messages.create(
          {
            model: MODELS[through],
            ...(through === "openrouter" && PRIVATELY),
            max_tokens: MAX_TOKENS,
            thinking: { type: "disabled" },
            output_config: { effort: "low" },
            system: SYSTEM,
            messages: [{ role: "user", content }],
          },
          { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) },
        );
        await settle(cost(message.usage.input_tokens, message.usage.output_tokens));
        if (message.stop_reason !== "end_turn") return null;
        return readThought(message.content.map((block) => (block.type === "text" ? block.text : "")).join(""), facts);
      } catch (error) {
        // The amount stays reserved, since a request that timed out may still be billed.
        reportError("model", error);
        return null;
      }
    },
  };
}
