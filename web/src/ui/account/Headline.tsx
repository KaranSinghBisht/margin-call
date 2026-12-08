import { type AccountFacts, shortName } from "@/core";
import { percent, price } from "../format";
import { priceAtLine } from "./altitude";
import styles from "./account.module.css";

function words(facts: AccountFacts, callLinePct: number): { title: string; detail: string } {
  const [nearest] = facts.positions;
  if (!nearest) return { title: "No open positions.", detail: "Nothing can be liquidated, so nobody would call you." };
  if (nearest.distancePct === null) {
    return { title: "Nothing here can be liquidated right now.", detail: "Margin Call would keep watching, in case that changes." };
  }
  const title = `Your ${shortName(nearest)} ${nearest.side} is ${percent(nearest.distancePct)} from liquidation.`;
  if (nearest.distancePct <= callLinePct) return { title, detail: "That’s close enough for a connected phone to ring." };
  const ringsAt = priceAtLine(nearest, callLinePct);
  const moves = nearest.side === "long" ? "falls" : "rises";
  return { title, detail: ringsAt === null ? "" : `A connected phone would ring if ${shortName(nearest)} ${moves} to ${price(ringsAt)}.` };
}

export function Headline({ facts, callLinePct }: { facts: AccountFacts; callLinePct: number }) {
  const { title, detail } = words(facts, callLinePct);
  return (
    <>
      <h1 className={`voice ${styles.headline}`}>{title}</h1>
      <p className={styles.detail}>{detail}</p>
    </>
  );
}
