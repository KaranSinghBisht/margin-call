import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** The parts of the browser's speech recognition this uses. TypeScript doesn't ship types for it. */
interface Recognizer {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  abort: () => void;
}

type RecognizerClass = new () => Recognizer;

function findRecognizer(): RecognizerClass | null {
  const scope = window as unknown as Record<string, RecognizerClass | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const never = () => () => undefined;

/** Listens for one sentence at a time. `supported` is false where the browser can't. */
export function useListening(onWords: (words: string) => void) {
  const supported = useSyncExternalStore(never, () => findRecognizer() !== null, () => false);
  const [listening, setListening] = useState(false);
  const recognizer = useRef<Recognizer | null>(null);

  useEffect(() => () => recognizer.current?.abort(), []);

  const toggle = useCallback(() => {
    if (recognizer.current) {
      recognizer.current.abort();
      return;
    }
    const RecognizerForBrowser = findRecognizer();
    if (!RecognizerForBrowser) return;
    const active = new RecognizerForBrowser();
    active.lang = navigator.language.startsWith("en") ? navigator.language : "en-US";
    active.onresult = (event) => onWords(event.results[0]?.[0]?.transcript ?? "");
    active.onend = () => {
      recognizer.current = null;
      setListening(false);
    };
    active.onerror = active.onend;
    recognizer.current = active;
    setListening(true);
    active.start();
  }, [onWords]);

  return { supported, listening, toggle };
}
