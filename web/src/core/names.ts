/**
 * What a position is called. One in an isolated account always has the symbol "SOL (isolated 1)", so a key meant for another SOL
 * position can never land on it. It's only spoken of as "isolated SOL" while both are open.
 */

import type { PositionFacts } from "./types";

type Named = Pick<PositionFacts, "symbol" | "spoken">;

export const isolatedSymbol = (market: string, subaccount: number) => `${market} (isolated ${subaccount})`;
export const isolatedName = (spoken: string) => `isolated ${spoken}`;

const isTwin = ({ spoken }: Named) => spoken.startsWith(isolatedName(""));
const ticker = ({ symbol }: Named) => symbol.split(" ")[0];

/** The market's ticker, or null for a twin, which "SOL" alone must not match. */
export const ownTicker = (position: Named) => (isTwin(position) ? null : ticker(position));

/** For the screen: "SOL", or "isolated SOL" next to another SOL position. */
export const shortName = (position: Named) => (isTwin(position) ? isolatedName(ticker(position)) : ticker(position));
