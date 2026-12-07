/**
 * Answers the questions the built-in answers don't cover. The model only writes a sentence: it has no tools and returns no
 * action, and the sentence is dropped unless every number in it is in the account.
 */

import Anthropic from "@anthropic-ai/sdk";
import { checkNumbers } from "@/core";
import type { AccountFacts } from "@/core/types";
import { reportError } from "../log";
import type { Store } from "../storage/store";
import { cost, reserve } from "./budget";
import { question, SYSTEM } from "./prompt";

export interface Model {
  /** What to say, or null when there is no answer to trust: too slow, over the daily limit, or a number we don't have. */
  answer(asked: string, facts: AccountFacts, timeoutMs: number): Promise<string | null>;
}

export interface ModelConfig {
  apiKey: string;
  dailyUsd: number;
}

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 160;
const MAX_LENGTH = 320;

/** Hearing "I've closed it" when nothing happened is the worst mistake possible, so these are dropped whatever they mean. */
const CLAIMS_ACTION = [
  /\b(i|we)(['’](ve|ll|m|re|d))?\b[^.?!]*\b((clos|cut|sell|sold|reduc|trim|trad|h[eo]ld|cancel|bought|buy|mov|set|add|transfer|withdr|deposit)\w*|open(ed|ing| an?\b))/i,
  /\b(now|just|already|been) (closed|cut|sold|reduced|trimmed|halved|cancell?ed|placed|executed)\b/i,
  /^\W*(ok(ay)?|sure|alright)?\W*done\b/i,
];

/** The answer ready to be spoken, or null if it can't be trusted. */
export function vet(text: string, facts: AccountFacts): string | null {
  const spoken = text.replace(/[*_#`~|<>[\]{}\\]/g, "").replace(/\s+/g, " ").trim();
  if (!spoken || spoken.length > MAX_LENGTH || /https?:|www\./i.test(spoken)) return null;
  if (CLAIMS_ACTION.some((claim) => claim.test(spoken)) || !checkNumbers(spoken, facts).ok) return null;
  return /[.?!]$/.test(spoken) ? spoken : `${spoken}.`;
}

export function claudeModel({ apiKey, dailyUsd }: ModelConfig, store: Store, now: () => number = Date.now, send?: typeof fetch): Model {
  // No retries: by the time one finished, the caller would have heard silence for too long.
  const client = new Anthropic({ apiKey, authToken: null, maxRetries: 0, fetch: send });
  return {
    async answer(asked, facts, timeoutMs) {
      const content = question(asked, facts);
      // A token is at least one byte, so this can't be too low.
      const most = cost(Buffer.byteLength(SYSTEM + content) + 100, MAX_TOKENS);
      const settle = await reserve(store, dailyUsd, now(), most);
      if (!settle) return null;
      try {
        const message = await client.messages.create(
          {
            model: MODEL,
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
        return vet(message.content.map((block) => (block.type === "text" ? block.text : "")).join(""), facts);
      } catch (error) {
        // The amount stays reserved, since a request that timed out may still be billed.
        reportError("model", error);
        return null;
      }
    },
  };
}
