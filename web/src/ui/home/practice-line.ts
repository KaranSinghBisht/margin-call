import type { AccountFacts, Action } from "@/core";
import { Conversation } from "../call/conversation";
import type { PhoneAudio } from "../call/phone-audio";
import { askAboutPractice } from "../call/think";
import { NIGHT_END } from "../night/night-data";
import { askedCut, factsAt, notRecorded, ONE_TRADE } from "../night/replay";

/** Answers a call about the practice account at noon. The owner has allowed cuts by voice at any time. */
export function callPracticeLine(audio: PhoneAudio): Conversation {
  let facts: AccountFacts = factsAt("half", NIGHT_END);
  let traded = false;
  const act = async (action: Action): Promise<AccountFacts | null> => {
    const result = action.kind === "cut" ? askedCut(action.bps) : null;
    if (!result) return facts;
    traded = true;
    facts = factsAt("half", NIGHT_END, result.event.mark, result.after);
    return facts;
  };
  const call = new Conversation(audio, {
    facts: () => facts,
    scope: "anytime",
    act,
    think: askAboutPractice,
    refuse: (action) => (traded && action.kind === "cut" ? ONE_TRADE : notRecorded(action)),
  });
  audio.claim(call.hangUp);
  call.open("ask");
  return call;
}
