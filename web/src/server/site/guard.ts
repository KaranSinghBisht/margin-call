/** What the site needs to arm and disarm a guard: its current state, and transactions for the owner's wallet to sign. */

import { address, isAddress, type Address, type Instruction } from "@solana/kit";
import { z } from "zod";
import { armInstructions, delegateTraderInstruction, disarmInstruction, disarmInstructions, settingsProblem, unsignedTransaction, updateInstructions } from "@/core/guard";
import type { GuardClient, GuardStatus } from "../guard/chain";
import { slotTime } from "../guard/slots";
import { callerOf, HttpError, json, readJson } from "../http/http";
import { within } from "../limits";
import { reportError } from "../log";
import type { Services } from "../services";

const READS = { name: "guard", max: 30, seconds: 60 };
const BUILDS = { name: "guard-transaction", max: 15, seconds: 60 };
const MAX_ACCOUNTS = 50;

const wallet = z.string().refine((text) => isAddress(text), "not an address");

function needGuard({ guard }: Services): GuardClient {
  if (!guard) throw new HttpError(503, "not-set-up");
  return guard;
}

/** The guards of every trader account a wallet has, with or without positions. */
export async function showGuards(request: Request, services: Services): Promise<Response> {
  const { phoenix, store, config, now } = services;
  const client = needGuard(services);
  const owner = wallet.safeParse(new URL(request.url).searchParams.get("wallet")?.trim());
  if (!owner.success) throw new HttpError(400, "bad-address");
  if (!(await within(store, READS, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
  const found = await phoenix.readAccount(owner.data);
  if (!found) throw new HttpError(404, "no-account");
  const { slot, guards } = await client.read(address(owner.data), found.subaccounts.slice(0, MAX_ACCOUNTS), found.pdaIndex);
  const symbols = (subaccount: number) => found.holdings.filter((holding) => holding.subaccount === subaccount).map(({ market }) => market);
  // A hold ends at a slot. Only the slot time can say when that will be, and without it the page still shows that there is a hold.
  const holding = guards.some(({ guard }) => guard && guard.holdUntilSlot > slot);
  const slotMs = holding ? await slotTime(services).catch((error: unknown) => void reportError("timing a hold for the dashboard", error)) : undefined;
  const accounts = guards.map((status) => ({ ...viewOf(status, slot, slotMs ?? null, now()), symbols: symbols(status.subaccount) }));
  return json({ program: client.program, operator: client.operator, accounts });
}

function viewOf({ subaccount, address: guardAddress, guard, delegate, armed }: GuardStatus, slot: bigint, slotMs: number | null, now: number) {
  const settings = guard && {
    callLineBps: guard.callLineBps,
    actLineBps: guard.actLineBps,
    backstopCutBps: guard.backstopCutBps,
    maxSlippageBps: guard.maxSlippageBps,
    anytime: guard.anytime,
  };
  const slotsLeft = guard ? Number(guard.holdUntilSlot - slot) : 0;
  const onHold = slotsLeft > 0;
  const holdUntil = onHold && slotMs !== null ? now + slotsLeft * slotMs : null;
  return { subaccount, guard: guardAddress, armed, delegate, settings, actions: guard ? Number(guard.actions) : 0, onHold, holdUntil };
}

const whole = z.number().int();
const subaccount = whole.min(0).max(255).default(0);
const settings = z.object({ callLineBps: whole, actLineBps: whole, backstopCutBps: whole, maxSlippageBps: whole, anytime: z.boolean() });
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("arm"), wallet, subaccount, settings }),
  z.object({ action: z.literal("disarm"), wallet, subaccount }),
]);
type Asked = z.output<typeof body>;

/** An unsigned transaction in base64. `arm` also changes the settings of a guard that exists already. */
export async function buildGuardTransaction(request: Request, services: Services): Promise<Response> {
  const { phoenix, store, config } = services;
  const client = needGuard(services);
  if (!(await within(store, BUILDS, callerOf(request, config.serverless)))) throw new HttpError(429, "too-many");
  const asked = await readJson(request, body);
  if (asked.action === "arm" && settingsProblem(asked.settings)) throw new HttpError(400, "bad-settings");
  const found = await phoenix.readAccount(asked.wallet);
  if (!found?.subaccounts.includes(asked.subaccount)) throw new HttpError(404, "no-account");
  const owner = address(asked.wallet);
  const [reading, recent] = await Promise.all([client.read(owner, [asked.subaccount], found.pdaIndex), client.recentBlockhash()]);
  const [status] = reading.guards;
  const instructions = await (asked.action === "arm" ? arm(client, owner, asked, status, found.pdaIndex) : disarm(client, owner, status, found.pdaIndex));
  return json({ transaction: unsignedTransaction(owner, instructions, recent), guard: status.address, lastValidBlockHeight: Number(recent.lastValidBlockHeight) });
}

/** Creates the guard or changes it, and hands it the right to trade if it doesn't have that yet. */
async function arm(client: GuardClient, owner: Address, asked: Extract<Asked, { action: "arm" }>, status: GuardStatus, pdaIndex: number): Promise<Instruction[]> {
  const input = { guardProgram: client.program, owner, subaccount: asked.subaccount, pdaIndex, settings: { ...asked.settings, operator: client.operator } };
  if (!status.guard) return armInstructions(input);
  const delegate = delegateTraderInstruction({ owner, traderAccount: status.traderAccount, positionAuthority: status.address });
  return [...(await updateInstructions(input)), ...(status.delegate === "guard" ? [] : [delegate])];
}

/** Takes trading back from the guard and closes it. A delegate the owner chose in the meantime stays. */
async function disarm(client: GuardClient, owner: Address, status: GuardStatus, pdaIndex: number): Promise<Instruction[]> {
  if (status.guard && status.delegate === "guard") return disarmInstructions({ guardProgram: client.program, owner, subaccount: status.subaccount, pdaIndex });
  if (status.guard) return [disarmInstruction({ guardProgram: client.program, owner, guard: status.address })];
  if (status.delegate === "guard") return [delegateTraderInstruction({ owner, traderAccount: status.traderAccount, positionAuthority: owner })];
  throw new HttpError(409, "not-armed");
}
