/** What Twilio's ConversationRelay sends us over the socket, and what it accepts back. */

import { z } from "zod";

const incoming = z.discriminatedUnion("type", [
  z.object({ type: z.literal("setup"), connectionType: z.string().optional(), customParameters: z.record(z.string(), z.string()).nullish() }),
  /** `last` is false while they're still talking. */
  z.object({ type: z.literal("prompt"), voicePrompt: z.string(), last: z.boolean().default(true) }),
  z.object({ type: z.literal("dtmf"), digit: z.string() }),
  /** They talked over us, so the rest of what we said wasn't heard. */
  z.object({ type: z.literal("interrupt") }),
  z.object({ type: z.literal("error"), description: z.string().default("") }),
]);

export type FromTwilio = z.output<typeof incoming>;
export type ToTwilio = { type: "text"; token: string; last: boolean } | { type: "end" };

/** Null for anything we don't know, such as messages that Twilio adds later. */
export function readMessage(raw: string): FromTwilio | null {
  try {
    return incoming.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null;
  }
}
