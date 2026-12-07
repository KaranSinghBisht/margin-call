/** What the site gets to see of a connected phone. */

import { FREE_SECONDS, secondsLeft } from "../call/credits";
import type { PhoneDesk } from "../services";
import type { Store } from "../storage/store";
import type { Line, LineSettings } from "./lines";

export interface LineView {
  /** Masked: "+91 •••• 3210". The full number never leaves the server. */
  phone: string;
  /** The number to ring to be called back. */
  number: string;
  settings: LineSettings;
  /** Free talking time, in seconds. */
  credit: { left: number; of: number };
}

export const viewOf = async (store: Store, line: Line, desk: PhoneDesk): Promise<LineView> => ({
  phone: line.masked,
  number: desk.twilio.number,
  settings: line.settings,
  credit: { left: await secondsLeft(store, line), of: FREE_SECONDS },
});
