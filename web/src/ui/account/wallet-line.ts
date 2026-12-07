import type { AccountFacts } from "@/core";
import { Conversation } from "../call/conversation";
import type { PhoneAudio } from "../call/phone-audio";
import { askAboutPractice, askAboutWallet } from "../call/think";

/** A call in the browser about a wallet. It only reads, so it can talk but never trade. */
export function callAboutWallet(audio: PhoneAudio, facts: () => AccountFacts): Conversation {
  const think = facts().source === "replay" ? askAboutPractice : askAboutWallet;
  const call = new Conversation(audio, { facts, scope: "none", act: async () => ({ after: null }), think });
  audio.claim(call.hangUp);
  call.open("ask");
  return call;
}
