import type { AccountFacts } from "@/core";

const LIMIT_MS = 6000;

async function ask(body: object): Promise<string | null> {
  const response = await fetch("/api/think", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(LIMIT_MS),
  });
  if (!response.ok) return null;
  const answer: unknown = await response.json();
  const say = typeof answer === "object" && answer !== null && "say" in answer ? answer.say : null;
  return typeof say === "string" && say ? say : null;
}

/** A free-form question about the practice account. The page sends the facts, since no real wallet is involved. */
export function askAboutPractice(question: string, facts: AccountFacts): Promise<string | null> {
  return ask({ question, facts });
}

/** A free-form question about a real wallet. The server looks the facts up itself. */
export function askAboutWallet(question: string, facts: AccountFacts): Promise<string | null> {
  return ask({ question, wallet: facts.wallet });
}

/** A free-form question about the visitor's own play account. The server knows who they are. */
export function askAboutPlay(question: string): Promise<string | null> {
  return ask({ question, play: true });
}
