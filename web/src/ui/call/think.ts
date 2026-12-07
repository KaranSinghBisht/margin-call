import type { AccountFacts } from "@/core";

/** Something to say, or what was meant in plainer words, which then go through the rules. */
export type Thought = { say: string } | { means: string };

const LIMIT_MS = 6000;

async function ask(body: object): Promise<Thought | null> {
  const response = await fetch("/api/think", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  if (!response.ok) return null;
  const answer: unknown = await response.json();
  if (typeof answer !== "object" || answer === null) return null;
  if ("means" in answer && typeof answer.means === "string" && answer.means) return { means: answer.means };
  return "say" in answer && typeof answer.say === "string" && answer.say ? { say: answer.say } : null;
}

/** A free-form question about the practice account. The page sends the facts, since no real wallet is involved. */
export function askAboutPractice(question: string, facts: AccountFacts, previous?: string): Promise<Thought | null> {
  return ask({ question, previous, facts });
}

/** A free-form question about a real wallet. The server looks the facts up itself. */
export function askAboutWallet(question: string, facts: AccountFacts, previous?: string): Promise<Thought | null> {
  return ask({ question, previous, wallet: facts.wallet });
}

/** A free-form question about the visitor's own play account. The server knows who they are. */
export function askAboutPlay(question: string, _facts: AccountFacts, previous?: string): Promise<Thought | null> {
  return ask({ question, previous, play: true });
}
