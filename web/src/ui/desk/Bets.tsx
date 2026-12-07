"use client";

import { type FormEvent, useState } from "react";
import { payoutOf, type BetFacts, type Cover } from "@/core/bets/types";
import { dollars } from "../format";
import { ApiProblem } from "../phone/api";
import { Problem } from "../phone/Problem";
import { useTask } from "../phone/useTask";
import { placeBet, sellBet, type Changed } from "./api";
import type { Desk } from "./useDesk";
import styles from "./bets.module.css";
import deskStyles from "./desk.module.css";

const COVER_USD = 10;
const cents = (value: number) => `${Math.round(value * 100)}¢`;
/** Bets are small, so cents count: $24.59, +$1.20, −$0.41. */
const usd = (value: number) => `$${value.toFixed(2)}`;
const change = (value: number) =>
  `${value < 0 ? "−" : "+"}${usd(Math.abs(value))}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Bets on prediction markets next to the positions: cover for the ones in danger, play bets, and the real ones of a wallet. */
export function Bets({ desk }: { desk: Desk }) {
  const { view, apply } = desk;
  const { busy, problem, run } = useTask();
  const send = (work: Promise<Changed>) =>
    run(async () => {
      const done = await apply(work);
      if (done.problem) throw new ApiProblem("bet-failed");
    });
  return (
    <div className={styles.bets}>
      <div>
        {view.cover.map((cover) => (
          <CoverCard
            key={cover.marketId}
            cover={cover}
            held={view.bets.find(
              (bet) =>
                bet.marketId === cover.marketId &&
                bet.side === "yes" &&
                bet.status === "open",
            )}
            busy={busy}
            onBuy={() => send(placeBet(cover.marketId, "yes", COVER_USD))}
          />
        ))}
        <BetList
          bets={view.bets}
          busy={busy}
          onSell={(id) => send(sellBet(id))}
        />
        {view.realBets && <RealBets bets={view.realBets} />}
        <Problem text={problem} />
      </div>
      <NewBet
        desk={desk}
        busy={busy}
        onPlace={(marketId, side, usd) => send(placeBet(marketId, side, usd))}
      />
    </div>
  );
}

function CoverCard({
  cover,
  held,
  busy,
  onBuy,
}: {
  cover: Cover;
  held: BetFacts | undefined;
  busy: boolean;
  onBuy: () => void;
}) {
  if (held) {
    return (
      <div className={styles.cover}>
        <p>
          <b>Your {cover.symbol} position is covered.</b> If {cover.spoken}, you
          get {dollars(held.payoutUsd)}.
        </p>
      </div>
    );
  }
  return (
    <div className={styles.cover}>
      <p>
        <b>Cover for your {cover.symbol} position.</b> {capital(cover.spoken)}?{" "}
        {cents(cover.price)} a contract on Jupiter, so {dollars(COVER_USD)} pays{" "}
        {dollars(payoutOf(COVER_USD, cover.price))} if it happens
        {cover.beforeLiquidation ? ", before your liquidation price" : ""}.
      </p>
      <button
        type="button"
        className={deskStyles.main}
        disabled={busy}
        onClick={onBuy}
      >
        Buy cover for {dollars(COVER_USD)}
      </button>
    </div>
  );
}

function BetLine({
  bet,
  children,
}: {
  bet: BetFacts;
  children?: React.ReactNode;
}) {
  const outcome =
    bet.status === "won"
      ? `Won ${dollars(bet.payoutUsd)}`
      : bet.status === "lost"
        ? "Lost"
        : null;
  return (
    <li>
      <span>
        {capital(bet.spoken)} <i>{bet.side}</i>
        {bet.live && <em> live</em>}
      </span>
      <span className="figures">
        {outcome ??
          (bet.valueUsd === null
            ? bet.unpriced
              ? "Price not in yet"
              : "Waiting for the result"
            : `${usd(bet.valueUsd)} ${bet.pnlUsd === null ? "" : change(bet.pnlUsd)}`)}
        {children}
      </span>
    </li>
  );
}

function BetList({
  bets,
  busy,
  onSell,
}: {
  bets: BetFacts[];
  busy: boolean;
  onSell: (id: string) => void;
}) {
  if (bets.length === 0)
    return (
      <p className={deskStyles.empty}>
        No play bets yet. Bet on a price below, or say “insure it” when your
        phone rings.
      </p>
    );
  return (
    <ul className={styles.list}>
      {bets.map((bet) => (
        <BetLine key={bet.id} bet={bet}>
          {bet.status === "open" && bet.valueUsd !== null && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSell(bet.id)}
              aria-label={`Sell your bet on ${bet.spoken}`}
            >
              Sell
            </button>
          )}
        </BetLine>
      ))}
    </ul>
  );
}

/** Read-only: we can see a wallet's bets, but never place one for it. */
function RealBets({ bets }: { bets: BetFacts[] }) {
  return (
    <>
      <h3 className={styles.heading}>Your real bets on Jupiter</h3>
      {bets.length === 0 ? (
        <p className={deskStyles.empty}>
          This wallet has no open bets on Jupiter.
        </p>
      ) : (
        <ul className={styles.list}>
          {bets.map((bet) => (
            <BetLine key={bet.id} bet={bet} />
          ))}
        </ul>
      )}
    </>
  );
}

function NewBet({
  desk: { view },
  busy,
  onPlace,
}: {
  desk: Desk;
  busy: boolean;
  onPlace: (marketId: string, side: "yes" | "no", usd: number) => void;
}) {
  const [chosen, setChosen] = useState("");
  const [side, setSide] = useState<"yes" | "no">("yes");
  const [usd, setUsd] = useState("10");
  const market =
    view.ladder.find(({ marketId }) => marketId === chosen) ?? view.ladder[0];
  if (!market)
    return (
      <p className={deskStyles.empty}>
        Jupiter’s price markets are loading. They show up here in a moment.
      </p>
    );
  const place = (event: FormEvent) => {
    event.preventDefault();
    onPlace(market.marketId, side, Number(usd));
  };
  return (
    <form className={deskStyles.trade} onSubmit={place}>
      <p className={deskStyles.preview}>
        {dollars(view.betCashUsd)} of play money for bets, apart from your
        margin.
      </p>
      <label>
        Market
        <select
          value={market.marketId}
          onChange={(event) => setChosen(event.target.value)}
        >
          {view.ladder.map((one) => (
            <option key={one.marketId} value={one.marketId}>
              {capital(one.spoken)} (yes {cents(one.buyYes)})
            </option>
          ))}
        </select>
      </label>
      <fieldset className={deskStyles.sides}>
        <legend>Bet on</legend>
        {(["yes", "no"] as const).map((one) => (
          <label key={one}>
            <input
              type="radio"
              name="bet-side"
              value={one}
              checked={side === one}
              onChange={() => setSide(one)}
            />
            {one === "yes"
              ? `Yes, ${cents(market.buyYes)}`
              : `No, ${cents(market.buyNo)}`}
          </label>
        ))}
      </fieldset>
      <label>
        Amount in dollars
        <input
          className="figures"
          inputMode="decimal"
          value={usd}
          maxLength={6}
          onChange={(event) =>
            setUsd(event.target.value.replace(/[^\d.]/g, ""))
          }
        />
      </label>
      <button
        type="submit"
        className={deskStyles.main}
        disabled={busy || !(Number(usd) >= 1)}
      >
        Place bet
      </button>
    </form>
  );
}
