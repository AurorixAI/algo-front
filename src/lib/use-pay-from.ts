"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { orgApi } from "./api";
import { normalizeBulkImmediate, normalizePayFromDefault, type BulkImmediate, type PayFromDefault } from "./pay-from";
import { EFFECTS_TIMEOUT_MS } from "./money-preview";
import { createRequestSequence } from "./request-sequence";

/**
 * «Оплата с» by default for a group: asked when the window opens.  Spec 86 п.4: a failure is NOT silent - `failed` (the day was not read) and `retry` go to the window: the person with the right to money
 * cannot save «Оплата с» that was never shown (the button stays shut, the words and «Повторить» stand); a role without the right never asks (`enabled` false).
 */
export function usePayFromDefault(groupId: string, enabled: boolean): { def: PayFromDefault | null; loading: boolean; failed: boolean; retry: () => void } {
  const [state, setState] = useState<{ def: PayFromDefault | null; loading: boolean; failed: boolean }>({ def: null, loading: false, failed: false });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!enabled || !groupId) { setState({ def: null, loading: false, failed: false }); return undefined; }
    const controller = new AbortController();
    setState({ def: null, loading: true, failed: false });
    // §90 п.4: a read that does not answer in the common time counts as failed (the words and «Повторить»), the same limit as every calculation of money
    const giveUp = setTimeout(() => { if (controller.signal.aborted) return; controller.abort(); setState({ def: null, loading: false, failed: true }); }, EFFECTS_TIMEOUT_MS);
    orgApi.getPayFromDefault(groupId, controller.signal)
      .then((answer) => { if (controller.signal.aborted) return; clearTimeout(giveUp); const def = normalizePayFromDefault(answer); setState({ def, loading: false, failed: def === null }); })
      .catch(() => { if (!controller.signal.aborted) { clearTimeout(giveUp); setState({ def: null, loading: false, failed: true }); } });
    return () => { clearTimeout(giveUp); controller.abort(); };
  }, [groupId, enabled, nonce]);
  const retry = useCallback(() => setNonce((value) => value + 1), []);
  return { ...state, retry };
}

export type PayFromPreview = { status: "idle" } | { status: "loading" } | { status: "ready"; immediate: BulkImmediate; /** the whole answer of the dry run: `students[].leave_undo` / `past_balances` are read from it */ answer: unknown } | { status: "failed"; /** why it failed (a refusal of the server comes with its words) */ error?: unknown };

/**
 * What adding ONE student from a past day would charge at once (the dry run of the add; `billing.immediate.text`, the money right only).  Asked once the person stops changing the day;
 * `key` is null while there is nothing to ask (no past day, several students, no money right).
 */
export function usePayFromPreview(key: string | null, load: (signal: AbortSignal) => Promise<unknown>): PayFromPreview & { retry: () => void } {
  // the answer belongs to the KEY it was asked for: for any other key the status is «loading» at once - an old answer is never shown for a new day (R3 №22)
  const [answer, setAnswer] = useState<{ key: string | null; value: PayFromPreview }>({ key: null, value: { status: "idle" } });
  const [nonce, setNonce] = useState(0);
  const setState = (value: PayFromPreview) => setAnswer({ key, value });
  const sequence = useRef(createRequestSequence());
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    const token = sequence.current.next();
    if (key === null) { setState({ status: "idle" }); return undefined; }
    setState({ status: "loading" });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loader.current(controller.signal)
        .then((answer) => { if (sequence.current.isCurrent(token)) setState({ status: "ready", immediate: normalizeBulkImmediate(answer), answer }); })
        .catch((error) => { if (sequence.current.isCurrent(token) && !controller.signal.aborted) setState({ status: "failed", error }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); sequence.current.next(); };
  }, [key, nonce]);
  const retry = () => setNonce((value) => value + 1);
  if (key === null) return { status: "idle", retry };
  return answer.key === key && answer.value.status !== "idle" ? { ...answer.value, retry } : { status: "loading", retry };
}
