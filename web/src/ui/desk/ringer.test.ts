import { expect, it } from "vitest";
import { playFacts } from "@/core";
import type { DeskView } from "@/server/app/desk";
import { Ringer } from "./ringer";

const SOL = { symbol: "SOL", assetId: 0, spoken: "SOL", price: 60, decimals: 2, maxLeverage: 25, maintenance: 0.02, fee: 0.00035 };
const view = (size: number, pretendPct = 0, trades: object[] = [{}]) => ({
  line: null, alerts: [], holdUntil: 0, trades, pretendPct,
  facts: playFacts({ cashUsd: 1_000, positions: size ? { SOL: { size, entry: 60 } } : {}, trades: [], pretendPct, holdUntil: 0 }, [SOL], "someone", 0),
}) as unknown as DeskView;

it("rings for the first crash after starting again, also within the quiet half hour", () => {
  const ringer = new Ringer();
  const crashed = view(66, -20.5);
  expect(ringer.look(crashed, 0)).toMatchObject({ kind: "ring" });
  ringer.answered(1_000);
  ringer.did({ kind: "hold", minutes: 30 });
  ringer.ended(5_000);
  expect(ringer.look(crashed, 60_000)).toBeNull();
  expect(ringer.look(view(0, 0, []), 70_000)).toBeNull();
  expect(ringer.look(crashed, 80_000)).toMatchObject({ kind: "ring" });
});
