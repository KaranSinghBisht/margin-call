/** Offering cover on a call: when asked, and after a position is left to ride. */

import * as say from "../speak/sentences";
import * as trade from "../speak/trading";
import { nextPrompt, reply } from "../turn";
import type { AccountFacts, CallState, PositionFacts, TurnInput, TurnOutput } from "../types";
import { COVER_FAILED, coverDone, coverInfo, coverOffer, NO_COVER } from "./speak";
import { COVER_USD, payoutOf, type Cover } from "./types";

const coverFor = (facts: AccountFacts, symbol: string | null) => facts.cover?.find((cover) => cover.symbol === symbol) ?? null;

/** Play money can buy it after a clear yes. A real account only hears where to find it. */
export function offerCover(turn: TurnInput, position: PositionFacts | null): TurnOutput {
  const { state, facts } = turn;
  const tell = (text: string) => reply(state, { say: `${text} ${nextPrompt(state, facts, position)}` });
  if (!position) return tell(say.noPositions(facts));
  const cover = coverFor(facts, position.symbol);
  if (!cover) return tell(NO_COVER);
  if (facts.source !== "play") return tell(coverInfo(cover));
  return reply(state, { say: coverOffer(cover, COVER_USD), state: { pending: { kind: "cover", cover, usd: COVER_USD } } });
}

/** A hold went through. While it rides, cover is the one thing that still helps, so it's offered once. */
export function afterHold(after: AccountFacts | null, minutes: number, state: CallState): TurnOutput {
  const held = trade.holding(minutes);
  const cover = after && coverFor(after, state.warning ?? state.focus);
  const done = { mode: "ask" as const, warning: undefined };
  if (!cover || !after) return reply(state, { say: `${held} ${say.ANYTHING_ELSE}`, state: { ...done, misses: 1 } });
  if (after.source !== "play") return reply(state, { say: `${held} ${coverInfo(cover)} ${say.ANYTHING_ELSE}`, state: { ...done, misses: 1 } });
  return reply(state, { say: `${held} ${coverOffer(cover, COVER_USD)}`, state: { ...done, pending: { kind: "cover", cover, usd: COVER_USD } } });
}

/** What to say once cover was bought, or wasn't. */
export const afterCover = (cover: Cover, usd: number, failed: boolean) => (failed ? COVER_FAILED : coverDone(cover, payoutOf(usd, cover.price)));
