/** Fixed addresses and the PDAs derived from them. */

import { address, getAddressEncoder, getProgramDerivedAddress, type Address } from "@solana/kit";

export const PHOENIX_PROGRAM = address("EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih");
export const HAWKEYE_PROGRAM = address("RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj");
export const PHOENIX_LOG_AUTHORITY = address("GdxfTLSsdSY37G6fZoYtdGDSfgFnbT2EmRpuePZxWShS");
export const PHOENIX_GLOBAL_CONFIG = address("2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ");
export const SYSTEM_PROGRAM = address("11111111111111111111111111111111");
export const COMPUTE_BUDGET_PROGRAM = address("ComputeBudget111111111111111111111111111111");

/** A wallet's Phoenix trader account. Subaccount 0 is cross margin; each isolated position has its own. */
export async function traderAccountAddress(owner: Address, subaccount = 0, pdaIndex = 0): Promise<Address> {
  const seeds = ["trader", getAddressEncoder().encode(owner), Uint8Array.of(pdaIndex), Uint8Array.of(subaccount)];
  const [traderAccount] = await getProgramDerivedAddress({ programAddress: PHOENIX_PROGRAM, seeds });
  return traderAccount;
}

/** The guard of one trader account: `["guard", trader_account]`. */
export async function guardAddress(guardProgram: Address, traderAccount: Address): Promise<Address> {
  const seeds = ["guard", getAddressEncoder().encode(traderAccount)];
  const [guard] = await getProgramDerivedAddress({ programAddress: guardProgram, seeds });
  return guard;
}
