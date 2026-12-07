/** Builds TwiML. Everything that goes in is escaped, so no text or URL can add a verb. */

import { forTheEar, type Voice } from "./voice";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };

/** Also drops control characters, which XML doesn't allow even when escaped. */
export function escapeXml(text: string): string {
  return text.replace(/[^\t\n\r -퟿-�\u{10000}-\u{10ffff}]/gu, "").replace(/[&<>"']/g, (character) => ESCAPES[character]);
}

const HEADER = '<?xml version="1.0" encoding="UTF-8"?>';
const response = (...verbs: string[]) => `${HEADER}<Response>${verbs.join("")}</Response>`;

const say = (text: string, voice: Voice) => `<Say voice="${escapeXml(voice.name)}">${escapeXml(forTheEar(text))}</Say>`;

const redirect = (url: string) => `<Redirect method="POST">${escapeXml(url)}</Redirect>`;

/** Phrases to expect. Short, because Twilio caps the list. */
const HINTS = "cut it in half, close it, hold, yes, no, how am I doing, what's my profit, liquidation, funding, what if it goes to, percent, dollars, SOL, bitcoin";

/**
 * How many seconds of silence count as no answer, and how many while someone is being fetched to the phone. That is one long wait,
 * because every wait uses up a webhook. Any sound ends it.
 */
const SILENCE = 6;
const FETCHING = 45;

/** Speaks, then listens for one key or one sentence. Silence is also sent to `next`. Either can interrupt the speech. */
export function listen(text: string, voice: Voice, next: string, patient = false): string {
  const attributes = [
    'input="dtmf speech"',
    'numDigits="1"',
    `timeout="${patient ? FETCHING : SILENCE}"`,
    'speechTimeout="auto"',
    `language="${voice.language}"`,
    `hints="${escapeXml(HINTS)}"`,
    'actionOnEmptyResult="true"',
    'method="POST"',
    `action="${escapeXml(next)}"`,
  ];
  return response(`<Gather ${attributes.join(" ")}>${say(text, voice)}</Gather>`);
}

export interface LiveTalk {
  /** Our WebSocket, starting with wss://. */
  socket: string;
  /** Hears how it ended. If it failed, this decides how the call goes on. */
  after: string;
  voice: Voice;
  greeting: string;
  /** Tells the socket which call this is. */
  call: string;
}

/** Connects the call to ConversationRelay. Keys and speech count while it's still talking, which Twilio leaves off unless asked. */
export function talkLive({ socket, after, voice, greeting, call }: LiveTalk): string {
  const attributes = [
    `url="${escapeXml(socket)}"`,
    `transcriptionLanguage="${voice.language}"`,
    'ttsLanguage="en-GB"',
    'ttsProvider="ElevenLabs"',
    `voice="${escapeXml(voice.name)}"`,
    `welcomeGreeting="${escapeXml(greeting)}"`,
    'welcomeGreetingInterruptible="any"',
    'interruptible="any"',
    'interruptSensitivity="medium"',
    'reportInputDuringAgentSpeech="any"',
    'echoPromptFiltering="true"',
    'dtmfDetection="true"',
    'partialPrompts="true"',
    'applicationReconnect="true"',
    `hints="${escapeXml(HINTS)}"`,
  ];
  const relay = `<ConversationRelay ${attributes.join(" ")}><Parameter name="call" value="${escapeXml(call)}"/></ConversationRelay>`;
  return response(`<Connect action="${escapeXml(after)}" method="POST">${relay}</Connect>`);
}

/** Waits for that many keys. Without any, it hangs up, which is also what happens to a voicemail. */
export function askForDigits(text: string, voice: Voice, digits: number, next: string): string {
  return response(`<Gather input="dtmf" numDigits="${digits}" timeout="20" method="POST" action="${escapeXml(next)}">${say(text, voice)}</Gather>`, "<Hangup/>");
}

/** Speaks, then carries on at another URL. */
export const sayThenGo = (text: string, voice: Voice, next: string) => response(say(text, voice), redirect(next));

export const sayAndHangUp = (text: string, voice: Voice) => response(say(text, voice), "<Hangup/>");

/** The first instruction of a call we place: fetch the rest from us. */
export const goTo = (url: string) => response(redirect(url));

/** Turns an incoming call away before it is answered, so it costs the caller nothing. */
export const rejectCall = () => response('<Reject reason="busy"/>');

export const hangUp = () => response("<Hangup/>");
