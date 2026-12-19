"use client";

/**
 * ALGO-80 step 5 (SPEC 33): the count of the import list after an answer - the machine of the window, apart from its markup.
 * After an answer the server counts the plan again (the same file + `decisions`): after a short pause; a second answer within the pause restarts it; a request that is no longer the latest is dropped
 * (its answer is never drawn).  The state of the plan the count is for is passed IN the call (`CheckSnapshot`), never read from the window's refs before a redraw.
 * `counting` goes false on EVERY exit: an answer, a failure, a stop.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { isTransientApiError, orgApi, type ImportPreviewResult } from "@/lib/api";
import { buildDecisions, type ImportAnswers } from "@/lib/import-check";
import { importErrorText } from "@/lib/import-report";

/** The pause after an answer before the server counts the plan again (a second answer within it restarts the count). */
export const COUNT_DELAY_MS = 300;
export const COUNT_FAILED = "Не удалось пересчитать — ваши ответы сохранены";

/** The state a count is for: the file, the plan it answers and the answers given. */
export interface CheckSnapshot { file: File; planToken: string | undefined; answers: ImportAnswers }

export function useImportCheck(onResult: (res: ImportPreviewResult, snapshot: CheckSnapshot) => void) {
  const [counting, setCounting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Spec 85: «Повторить» only for a failure a repeat can change (`isTransientApiError`); a refusal for a reason is told in the server's words. */
  const [retryable, setRetryable] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flight = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const last = useRef<CheckSnapshot | null>(null);
  const handler = useRef(onResult);
  handler.current = onResult;

  /** Drops the pause and the request in the air; nothing is drawn from them. */
  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    flight.current?.abort();
    flight.current = null;
    seq.current += 1;
    setCounting(false);
    setError(null);
  }, []);

  const start = useCallback((snapshot: CheckSnapshot, delay: number) => {
    stop();
    last.current = snapshot;
    const mine = seq.current;
    setCounting(true);
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      flight.current = controller;
      try {
        const res = await orgApi.importPreview(snapshot.file, buildDecisions(snapshot.planToken, snapshot.answers), controller.signal);
        if (mine !== seq.current) return;
        handler.current(res, snapshot);
        // the handler may have asked for the NEXT count (51.1: an answer was dropped): then `counting` stays on
        if (mine === seq.current) setCounting(false);
      } catch (e: any) {
        if (mine !== seq.current) return;
        setRetryable(isTransientApiError(e));
        setError(importErrorText(e, COUNT_FAILED));
        setCounting(false);
      }
    }, delay);
  }, [stop]);

  /** «Повторить»: the same count again. */
  const retry = useCallback(() => { if (last.current) start(last.current, 0); }, [start]);

  useEffect(() => stop, [stop]);
  return { counting, error, retryable, start, stop, retry };
}
