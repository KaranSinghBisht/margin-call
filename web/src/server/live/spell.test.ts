import { expect, it } from "vitest";
import { inWords } from "./spell";

it.each([
  ["Your Sol long is 3.4 percent from liquidation.", "Your Sol long is three point four percent from liquidation."],
  ["Press 1 to cut it in half, 2 to close it, or 3 to hold.", "Press one to cut it in half, two to close it, or three to hold."],
  ["You have $355.", "You have three hundred fifty-five dollars."],
  ["worth about $1,200, up $1.20", "worth about one thousand two hundred dollars, up one dollar twenty"],
  ["worth $1.05", "worth one dollar oh five"],
  ["about $1.25 million", "about one point two five million dollars"],
  ["at 66 dollars 91, then 66 dollars oh 5", "at sixty-six dollars ninety-one, then sixty-six dollars oh five"],
  ["about 1.2 million Bonk at 0.0021 cents", "about one point two million Bonk at zero point zero zero two one cents"],
  ["$90,000", "ninety thousand dollars"],
  ["33.3 Sol, 100 Sol, 110 Sol, 8.8%", "thirty-three point three Sol, one hundred Sol, one hundred ten Sol, eight point eight percent"],
  ["between 66, 70 and $0", "between sixty-six, seventy and zero dollars"],
  ["no numbers", "no numbers"],
])("%s", (written, spoken) => expect(inWords(written)).toBe(spoken));
