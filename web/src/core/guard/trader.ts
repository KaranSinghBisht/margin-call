/** The part of a Phoenix trader account that says who may trade it. */

import { getAddressDecoder, type Address } from "@solana/kit";

/** First 8 bytes of sha256("account:trader"). */
const DISCRIMINANT = [41, 97, 73, 105, 110, 214, 112, 9];
export const TRADER_HEADER_LENGTH = 224;

export interface TraderKeys {
  owner: Address;
  /** May trade the account but can't move money. The owner itself until it is delegated. */
  positionAuthority: Address;
}

export function decodeTraderKeys(data: Uint8Array): TraderKeys | null {
  if (data.length < TRADER_HEADER_LENGTH || DISCRIMINANT.some((byte, index) => data[index] !== byte)) return null;
  const key = (offset: number) => getAddressDecoder().decode(data.subarray(offset, offset + 32));
  return { owner: key(56), positionAuthority: key(120) };
}
