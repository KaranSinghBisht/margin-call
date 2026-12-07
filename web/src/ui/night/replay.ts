import type { AccountFacts, Action } from "@/core";
import recording from "@/replay/dec3.json";
import { markAt } from "./night-data";

/** What you can do when the phone rings. Each one was run through Phoenix's real programs; see program/replay. */
export type Choice = "half" | "close" | "hold" | "missed";
export type BranchName = Choice | "none";

export interface ReplayPoint {
  /** The price the rest was worked out at. */
  mark: number;
  equityUsd: number;
  pnlUsd: number;
  size: number;
  liqPrice: number | null;
  distanceBps: number | null;
  open: boolean;
}

export interface ReplayEvent {
  t: number;
  kind: "cut" | "hold" | "backstop" | "liquidated";
  mark: number;
  sizeBefore: number;
  sizeAfter: number;
  distanceBeforeBps: number | null;
  distanceAfterBps: number | null;
  feeUsd: number;
  computeUnits: number;
  logs: string[];
}

type RecordedPoint = Omit<ReplayPoint, "mark">;

const steps = recording.steps;
const recorded = recording.branches as Record<BranchName, { points: RecordedPoint[]; events: unknown[] }>;

/** The account every five minutes, for one choice. */
const pointsOf = (name: BranchName): ReplayPoint[] => recorded[name].points.map((point, index) => ({ ...point, mark: steps[index].mark }));
const POINTS: Record<BranchName, ReplayPoint[]> = {
  none: pointsOf("none"),
  half: pointsOf("half"),
  close: pointsOf("close"),
  hold: pointsOf("hold"),
  missed: pointsOf("missed"),
};

export function eventsOf(name: BranchName): readonly ReplayEvent[] {
  return recorded[name].events as ReplayEvent[];
}

export const ACCOUNT = recording.account;
export const CALL_AT = recording.callAt;
export const LEVERAGE = Math.round((ACCOUNT.size * ACCOUNT.entryPrice) / ACCOUNT.collateralUsd);

/** When Phoenix would have closed this position if nobody had called. */
export const LIQUIDATED = eventsOf("none").find((event) => event.kind === "liquidated") ?? null;

/** The moment the position was actually cut: by you on the call, or by the backstop later. */
export function cutOf(choice: Choice): ReplayEvent | null {
  return eventsOf(choice).find((event) => event.kind === "cut" || event.kind === "backstop") ?? null;
}

/** The last recorded state at or before a moment. */
export function pointAt(name: BranchName, ms: number): ReplayPoint {
  const points = POINTS[name];
  const index = Math.floor((ms - steps[0].t) / (recording.meta.stepMinutes * 60_000));
  return points[Math.max(0, Math.min(points.length - 1, index))];
}

/** The first recorded state after an event, so a cut shows its result straight away. */
export function pointAfter(name: BranchName, event: ReplayEvent): ReplayPoint {
  const points = POINTS[name];
  const index = steps.findIndex((step) => step.t > event.t);
  return points[index === -1 ? points.length - 1 : index];
}

export interface AskedCut {
  event: ReplayEvent;
  after: ReplayPoint;
}

/** A cut asked for by voice at noon. Null for a size that wasn't recorded. */
export function askedCut(bps: number): AskedCut | null {
  const name = bps === 5000 ? "half" : bps === 10_000 ? "close" : null;
  if (!name) return null;
  const { event, after } = recording.asked[name];
  return { event: event as ReplayEvent, after: { ...after, mark: event.mark } };
}

export const ONLY_RECORDED = "On the practice account I can cut it in half or close it.";
export const ONE_TRADE = "This is a practice line, so I can only make one trade per call.";

/** What to say when the recording has no real numbers for a trade. */
export function notRecorded(action: Action): string | null {
  return action.kind === "cut" && action.bps !== 5000 && action.bps !== 10_000 ? ONLY_RECORDED : null;
}

const MAINTENANCE_SHARE = 0.02;

/** The practice account in the same shape as a live one, so the same voice can talk about it. */
export function factsAt(name: BranchName, ms: number, mark = markAt(ms), point = pointAt(name, ms)): AccountFacts {
  const notionalUsd = point.size * mark;
  const pnlUsd = point.size * (mark - ACCOUNT.entryPrice);
  const equityUsd = point.equityUsd + point.size * (mark - point.mark);
  const distancePct = point.liqPrice === null ? null : Math.max(0, ((mark - point.liqPrice) / mark) * 100);
  return {
    source: "replay",
    wallet: "practice",
    asOf: ms,
    collateralUsd: equityUsd - pnlUsd,
    equityUsd,
    pnlUsd,
    maintenanceUsd: notionalUsd * MAINTENANCE_SHARE,
    positions: point.open
      ? [
          {
            symbol: "SOL",
            spoken: "SOL",
            assetId: 0,
            side: "long",
            size: point.size,
            entryPrice: ACCOUNT.entryPrice,
            markPrice: mark,
            notionalUsd,
            pnlUsd,
            pnlPct: ((mark - ACCOUNT.entryPrice) / ACCOUNT.entryPrice) * 100,
            liquidationPrice: point.liqPrice,
            distancePct,
            fundingUsd: 0,
            hasStopLoss: false,
          },
        ]
      : [],
  };
}
