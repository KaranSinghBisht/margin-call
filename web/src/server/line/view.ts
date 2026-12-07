/** What the site gets to see of a line. */

import type { PhoneDesk } from "../services";
import type { Line, LineSettings } from "./lines";

export interface LineView {
  wallet: string;
  /** Masked: "+91 •••• 3210". The full number never leaves the server. */
  phone: string;
  /** The number to ring to be called back. */
  number: string;
  since: number;
  settings: LineSettings;
}

export const viewOf = (wallet: string, line: Line, desk: PhoneDesk): LineView => ({
  wallet,
  phone: line.masked,
  number: desk.twilio.number,
  since: line.since,
  settings: line.settings,
});
