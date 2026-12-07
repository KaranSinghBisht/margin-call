/** Turns a heard sentence into an intent. Order matters: the first rule that matches wins. */

import { type AlertAsk, alertIn } from "./alerts";
import { CUT_VERB, cutAmount, holdTime, priceTarget, type CutAmount, type PriceTarget } from "./amounts";
import { numbersIn } from "./numbers";
import { type OrderAsk, orderIn } from "./orders";
import { updatesIn } from "./updates";

/** Intents that carry nothing but their name. */
type Plain =
  | "summary" | "pnl" | "price" | "distance" | "entry" | "size" | "funding" | "balance" | "positions" | "leverage"
  | "bets" // "how are my bets doing?"
  | "cover" // "hedge it", "can you insure me?"
  | "odds" // "what are the odds Solana hits 80?"
  | "whoAreYou" // "are you a real person?"
  | "stopLoss" // "do I have a stop loss?"
  | "advice" // "should I close?", "will it go up?"
  | "cantDo" // deposits, stop losses: things nobody can do by phone
  | "laterOrder" // "close it when it hits 80"
  | "howToCut" // "how do I close it?"
  | "leave" // "no", "don't touch it"
  | "pause" // "hang on"
  | "present" // "hello?", "yes, I'm here"
  | "voicemail" // a machine picked up
  | "screener" // a machine or an assistant asks who's calling before it rings the person
  | "thanks" // "okay", "cool": ends a chat, but means nothing in a ring
  | "repeat" | "help" | "goodbye" | "unknown";

export type Intent =
  | { kind: Plain }
  | { kind: "cut"; amount: CutAmount }
  | { kind: "cutPreview"; amount: CutAmount }
  | ({ kind: "order"; preview: boolean } & OrderAsk) // opening or adding: only where the account allows it
  | { kind: "alert"; ask: AlertAsk | null }
  | { kind: "updates"; every: number | null } // "call me every two hours", in hours; null for "stop the updates"
  | { kind: "hold"; minutes: number; capped: boolean }
  | { kind: "whatIf"; target: PriceTarget };

/** Lowercase, no apostrophes ("what's" → "whats"), single spaces. Keeps $, % and the dots and commas inside numbers. */
export function normalize(heard: string): string {
  return heard
    .toLowerCase()
    .replace(/[‘’ʼ'`]/g, "")
    .replace(/[^a-z0-9$%.,\s]/g, " ")
    .replace(/(?<!\d)[.,]|[.,](?!\d)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Why?" and "what is funding?" want an explanation. "What's the funding?" wants a number. */
const EXPLAIN = /\b(why|how come|explain|difference between|means?|meaning|how (do|does) \w+( \w+)? work|(whats|what (even )?(is|are)) (an? )?(funding|leverage|margin|liquidation|equity|collateral|perps?|prediction markets?))\b/;
/** What the rules only have a number for. Trades and manners stay with the rules, whatever else was said. */
const EXPLAINABLE = new Set<Intent["kind"]>(["summary", "pnl", "price", "distance", "entry", "size", "funding", "balance", "positions", "bets", "leverage", "stopLoss"]);

export const wantsExplaining = (text: string, { kind }: Intent) => EXPLAINABLE.has(kind) && EXPLAIN.test(text);

type Rule = (text: string) => Intent | null;
const when = (pattern: RegExp, kind: Plain): Rule => (text) => (pattern.test(text) ? { kind } : null);

const QUESTION = /^((so|and|ok|okay|but|well|hey) )*(what|whats|where|wheres|when|why|how|hows|which|who|did|has|have|is|was|am|are|do i|does|can i)\b/;
const IF = /\b(if|suppose|imagine|what happens|lets say|say it)\b/;
const HAS_NUMBER = /\d|\b(ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b/;

/** "I can't get to my laptop, close it": no machine asks for that, whatever else is in the sentence. */
const ORDER = /\b(close|sell|cut|trim|reduce|exit|hold) (it|them|that|my|half|everything)\b/;
const machine = (pattern: RegExp, kind: "voicemail" | "screener"): Rule => (text) => (pattern.test(text) && !ORDER.test(text) ? { kind } : null);

/** Who or what is on the line, and requests to wait, repeat or stop. */
const MANNERS: Rule[] = [
  when(/\b(are you|is this|am i (talking|speaking) (to|with)) (really |actually |even |just )?(an? |the )?(real |actual |live )?(person|human|human being|robot|bot|machine|computer|ai|recording|real)\b/, "whoAreYou"),
  machine(/\b(leave (a|your|me a|us a) (message|name|number)|voice ?mail|mailbox|record your message)\b/, "voicemail"),
  // Before the other signs of voicemail: hanging up on a screener means the person's phone never rings.
  machine(/\b((record|say|state|give|tell me) your (full )?name|reason for (calling|(your|the|this) call)|why (youre|you are) calling|screening|connect(ing)? you|put(ting)? you through|see if (this person|the person|they|theyre|he|hes|she|shes)( are| is)? (available|free))\b/, "screener"),
  // Only what people never say about a position or an app, because this ends the call.
  machine(/\b((after|at) the (tone|beep)|youve reached|you have reached|cant (come to the phone|take your call|get to the phone)|(person|customer|subscriber|number|party)\b.*\b(not available|unavailable|switched off|not reachable)|(person|customer|subscriber) (you are|youre|you have) (calling|trying|speaking|dial\w*)|number you (have|are)|finished recording|been forwarded|you may hang up)\b/, "voicemail"),
  when(/^((hi|hello|hey|yo|yes|yeah|yep|yup|yea|who is this|whos this|who is it|whos calling|speaking|im here|i am here|here|good (morning|evening|afternoon)|there|margin call)\s?)+$/, "present"),
  when(/^(what|sorry|pardon|huh|excuse me|come again|again|one more time|repeat)( (me|please|sorry))*$/, "repeat"),
  when(/\b(repeat (that|it)|say (that|it) again|what (did you|was that|were you)( just)?( say(ing)?)?$|didnt (hear|catch|get) (that|you|it))/, "repeat"),
  when(/\b(hold (on|up|the line|please|while)|please hold(?! (it|them|that|my|the|off)\b)(?!.*\b(hours?|minutes?|mins?)\b)|(stay|remain) on the line|hang on|wait a (second|sec|minute|moment)|one (second|sec|moment)|(just|give me) a (second|sec|minute|moment)|let me think)\b|^(wait|hm+|um+|uh+|er+)$/, "pause"),
  when(/\b(dont|do not|never) (you )?(cut|sell|close|exit|touch|do (it|that|anything)|trade|reduce)\b/, "leave"),
  when(/^(no|nope|nah|cancel|stop|never ?mind|forget it|dont)( (no|nope|thanks|thank you|it|that|please|dont|stop))*$/, "leave"),
  when(/\b(not now|not right now|not yet|ignore it|do nothing|maybe later)\b|^later$/, "leave"),
];

const PREVIEW = /^((so|and|ok|okay) )*(what if|what happens if|suppose|if) (i|we) (were to |just )?/;

/** "What if I bought 10 more" is the same order, but only asked about. */
function order(text: string): Intent | null {
  const preview = PREVIEW.test(text);
  const ask = orderIn(text.replace(PREVIEW, "").replace(/^(bought|added|doubled|went|opened)\b/, (verb) => PRESENT[verb]));
  return ask && { kind: "order", preview, ...ask };
}
const PRESENT: Record<string, string> = { bought: "buy", added: "add", doubled: "double", went: "go", opened: "open" };

/** Trades, and questions that mention one. Anything unclear must not come out of here as a cut. */
const TRADING: Rule[] = [
  (text) => {
    const every = updatesIn(text);
    return every === undefined ? null : { kind: "updates", every };
  },
  when(/\b(odds|chances?|probability|likelihood|how likely)\b|\bwhat (do|does) (the )?(world|worlds|traders|market|markets|people)( traders)? (say|think)\b/, "odds"),
  // Cover that they have is a bet. Asking for some is the next rule.
  (text) => (/\bmy (insurance|cover|hedge)\b|\bam i (still |already )?(insured|covered|hedged)\b/.test(text) && !/\b(buy|get|add|want|need)\b/.test(text) ? { kind: "bets" } : null),
  when(/\b(insur\w*|hedg\w*|(my|some|more|any) cover|cover (me|it|this|that|my( \w+)? (long|short|position))|protect (me|it|my)( \w+)?( (long|short|position))?)\b/, "cover"),
  (text) => {
    const ask = alertIn(text);
    return ask === undefined ? null : { kind: "alert", ask };
  },
  when(/\b(should i|should we|shall i|would you (do|close|sell|cut|hold|recommend)|what do you (think|suggest|recommend)|is it (a )?(good|bad|worth|smart)|(your|any) (advice|opinion|recommendation)|better to|recommend)\b/, "advice"),
  when(/\b(will (it|\w+|the price|the market) (go|drop|fall|rise|recover|bounce|crash|dump|pump|moon|keep|come)|predict(s|ed|ing)?|(?<!\bmy )predictions?\b(?! markets?)|forecast|(going|gonna) (to )?(go up|go down|drop|fall|recover|bounce|crash)|(going|headed|heading) (next|tomorrow|tonight))\b/, "advice"),
  (text) => {
    if (!/\bstop ?loss(es)?\b|\btake ?profits?\b|\ba stop\b/.test(text)) return null;
    return { kind: /\b(set|put|place|add|move|change|make|create|cancel|remove)\b/.test(text) && !/^do i|^have i|^did i/.test(text) ? "cantDo" : "stopLoss" };
  },
  order,
  when(/\b(deposit|withdraw|transfer|limit order|add (more |some )?(collateral|margin|money|funds|size|to (it|my|the))|top (it |me |up)+|open (a|an|another|up a)|buy (more|some|another|the dip)|go (long|short)|double down|average down|increase (it|my|the)|send (me|it|my))\b/, "cantDo"),
  (text) => {
    if (!/\bif (i|you|we|id|we were to) (just |were to )?(cut|trim|reduce|sell|sold|close|closed|exit|get out|got out)\b/.test(text)) return null;
    return { kind: "cutPreview", amount: cutAmount(text) };
  },
  (text) => {
    const later = CUT_VERB.test(text) && !QUESTION.test(text) && /\b(when|once|if|at|until|before|after|tomorrow|later|tonight)\b/.test(text);
    return later && (HAS_NUMBER.test(text) || /\b(tomorrow|later|tonight|when|once|if)\b/.test(text)) ? { kind: "laterOrder" } : null;
  },
];

const whatIfRules: Rule[] = [
  (text) => {
    const asksPrice = IF.test(text) || /^((and|so|ok|okay) )*(what|how) about\b/.test(text) || /\b(at|hits?|reaches?) \$?\d/.test(text);
    const aboutEntry = /\b(bought|buy|got in|get in|entry|entered|opened|open|shorted|sold)\b/.test(text);
    const target = asksPrice && !aboutEntry && !CUT_VERB.test(text.replace(/\bdumps?\b/g, "")) ? priceTarget(text) : null;
    return target ? { kind: "whatIf", target } : null;
  },
];

const CUTTING: Rule[] = [
  when(/\b(how close|how far|(too|getting) close|how much room|liquidat\w*|margin called|blow(n)? up|rekt|wiped( out)?|am i safe|is it safe|are we safe|danger|at risk|how safe|how risky|safe right now)\b/, "distance"),
  (text) => {
    if (!CUT_VERB.test(text)) return null;
    if (/^((so|and|ok|okay) )*(how (do|can|would) (i|you)|how to|can (i|you) (still )?)\b/.test(text) && !/^can you\b/.test(text)) return { kind: "howToCut" };
    return QUESTION.test(text) || /\bhow much\b|\bclosed\b/.test(text) ? null : { kind: "cut", amount: cutAmount(text) };
  },
  (text) => {
    const wantsHold = /\b(hold( it| off)?|leave (it|them|that)( alone| be| open)?|let it (ride|run|be)|keep it( open)?|wait it out|sit tight)\b/.test(text);
    return wantsHold && !QUESTION.test(text) ? { kind: "hold", ...holdTime(text) } : null;
  },
];

const ANSWERS: Rule[] = [
  when(/\b(bets?|betting|wagers?|predictions?|prediction markets?|polymarket|jupiter predict\w*)\b/, "bets"),
  when(/\bfunding\b/, "funding"),
  when(/\bleverag\w*\b/, "leverage"),
  when(/\b(entry|entered|(get|got|getting|come|came) in|bought( in)?|buy in|did i (buy|sell|short|open|go)|average (price|cost)|cost basis|opened)\b/, "entry"),
  when(/\b((what|which|list|all|my|open|how many) (are )?(my )?(open )?positions|what (am i|do i) (holding|hold|own|have)|what have i got)\b/, "positions"),
  when(/\b(balance|equity|collateral|net worth|account (value|worth)|how much money|(in|is) my account|worth in total)\b/, "balance"),
  when(/\b(size|how (big|large|many)|how much (\w+ )?(do i have|have i got|am i holding)|(did|is|has) (it|you|that) (close|closed|sell|sold|cut|done|go through|gone through|work))\b/, "size"),
  when(/\b(profit\w*|loss(es)?|los(e|ing)|lost|making|made|pnl|p and l|p l|gains?|gained|up or down|in the (green|red|money)|(am i|are we|is it|was i|im|it) (still )?(up|down)|(up|down) (on|by how))\b/, "pnl"),
  when(/\b(price|trading( at)?|whats? (\w+ )?at|wheres? (\w+ )?(at|now)|where is \w+|how much is|whats \w+ worth|quote|mark)\b/, "price"),
  when(/\b(how am i|how(s| is| are) (it|my|we|everything|things?|the|that|this|\w+ (doing|looking|going|holding))|whats \w+ doing|status|update|overview|summary|whats (up|happening|going on|the (situation|story|damage))|check (on )?my|tell me (about|how))\b/, "summary"),
  when(/\b(help|what can (you|i) (do|ask|say)|options|menu|choices|how does this work|what are you)\b/, "help"),
  when(/\b(bye|goodbye|good bye|hang up|thats (all|it)|thatll be all|were done|im (done|good)|all good|nothing else|talk later|see you|good ?night)\b/, "goodbye"),
  when(/^((ok|okay|thanks|thank you|cool|great|perfect|got it|alright|nothing|good|nice|sure|fine)\s?)+$/, "thanks"),
];

const RULES: Rule[] = [...MANNERS, ...TRADING, ...whatIfRules, ...CUTTING, ...ANSWERS];

export function classify(text: string): Intent {
  for (const rule of RULES) {
    const intent = rule(text);
    if (intent) return intent;
  }
  return { kind: "unknown" };
}

/** "One", "press two", "option 3": a key said out loud. */
export function spokenKey(text: string): 1 | 2 | 3 | null {
  const said = /^(?:(?:press|number|option|key|ill take|i choose) )*(one|two|three|[123])(?: please)?$/.exec(text)?.[1];
  const value = said ? numbersIn(said)[0]?.value : undefined;
  return value === 1 || value === 2 || value === 3 ? value : null;
}
