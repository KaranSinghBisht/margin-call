import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Conversation } from "./conversation";
import { phone, type PhoneAudio } from "./phone-audio";

const noSubscription = () => () => undefined;

export interface OutgoingCall {
  /** The call while somebody is on the line. */
  call: Conversation | null;
  status: "idle" | "dialling" | "talking" | "ended";
  /** Rings. With a question, it's asked as soon as the other side picks up. */
  dial: (question?: string) => Promise<void>;
}

/** Rings out from the page, then hands over to whatever picks up. Hangs up when the page goes away. */
export function useOutgoingCall(pickUp: (audio: PhoneAudio) => Conversation): OutgoingCall {
  const [call, setCall] = useState<Conversation | null>(null);
  const [dialling, setDialling] = useState(false);
  const over = useSyncExternalStore(
    call?.subscribe ?? noSubscription,
    () => call?.getView().status === "ended",
    () => false,
  );
  useEffect(() => () => call?.hangUp(), [call]);

  const dial = useCallback(
    async (question?: string) => {
      phone.open();
      setDialling(true);
      await phone.ringOut();
      setDialling(false);
      const answered = pickUp(phone);
      if (question) answered.hear(question);
      setCall(answered);
    },
    [pickUp],
  );

  if (dialling) return { call: null, status: "dialling", dial };
  if (!call) return { call: null, status: "idle", dial };
  return over ? { call: null, status: "ended", dial } : { call, status: "talking", dial };
}
