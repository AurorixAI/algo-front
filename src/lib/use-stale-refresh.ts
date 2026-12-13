import { useMemo, useRef, useState, type MutableRefObject } from "react";

/**
 * ALGO-82: the window of a payment after a 409 `BALANCE_CHANGED` (somebody entered / cancelled something while it was open, nothing was written).  It keeps the words of the server (`words`), asks its
 * calculation AGAIN (`reload` changes, the ask goes out at once through `immediate`) and, when the new calculation arrives (`answered`), says whether the amount the window put in by itself is to be
 * replaced («replace») or the amount the person typed / chose stays («keep»); `null` - there was no refusal to answer.
 */
export function useStaleRefresh(immediate: MutableRefObject<boolean>) {
  const [words, setWords] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const waiting = useRef(false);
  const byPerson = useRef(false);
  return useMemo(() => ({
    words,
    reload,
    /** The amount is the person's from now on (typed or chosen from the quick amounts). */
    person: () => { byPerson.current = true; },
    /** A new opening of the window. */
    reset: () => { byPerson.current = false; waiting.current = false; setWords(null); setReload(0); },
    clear: () => setWords(null),
    refused: (message: string) => { setWords(message); waiting.current = true; immediate.current = true; setReload((count) => count + 1); },
    answered: (): "replace" | "keep" | null => {
      if (!waiting.current) return null;
      waiting.current = false;
      return byPerson.current ? "keep" : "replace";
    },
  }), [words, reload, immediate]);
}
