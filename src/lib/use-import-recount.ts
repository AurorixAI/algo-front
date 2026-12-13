"use client";

/**
 * ALGO-80 (SPEC 20.1, 22.7, 22.10): the re-count of the import plan after an answer - the machine of the window, apart from its markup.
 * After an answer the server counts the plan again (the same file + `decisions`): after a short pause; a second answer within the pause restarts it; a request that is no longer the
 * latest is dropped (its answer is never drawn).  The state of the plan the count is for is passed IN the call (`Snapshot`), never read from the window's refs before a redraw.
 * `recalcing` goes false on EVERY exit: an answer, a failure, a stop.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { orgApi, type ImportPreviewResult } from "@/lib/api";
import { buildDecisions, type LocalAnswers, type RowOverrides } from "@/lib/import-questions";
import { importErrorText } from "@/lib/import-report";
import type { ImportQuestion } from "@/lib/ops-b-types";

/** The pause after an answer before the server counts the plan again (a second answer within it restarts the count). */
export const RECALC_DELAY_MS = 400;
export const RECALC_FAILED = "Не удалось пересчитать — ваши ответы сохранены";

/** The state a count is for: the file, the plan it answers and the answers given. */
export interface RecountSnapshot {
  file: File;
  planToken: string | undefined;
  questions: ImportQuestion[];
  answers: LocalAnswers;
  overrides: RowOverrides;
}

export function useImportRecount(onResult: (res: ImportPreviewResult) => void) {
  const [recalcing, setRecalcing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flight = useRef<AbortController | null>(null);
  const seq = useRef(0);
  const last = useRef<RecountSnapshot | null>(null);
  const handler = useRef(onResult);
  handler.current = onResult;

  /** Drops the pause and the request in the air; nothing is drawn from them. */
  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    flight.current?.abort();
    flight.current = null;
    seq.current += 1;
    setRecalcing(false);
    setError(null);
  }, []);

  const start = useCallback((snapshot: RecountSnapshot, delay: number) => {
    stop();
    last.current = snapshot;
    const mine = seq.current;
    setRecalcing(true);
    timer.current = setTimeout(async () => {
      const controller = new AbortController();
      flight.current = controller;
      try {
        const res = await orgApi.importPreview(snapshot.file, buildDecisions(snapshot.planToken, snapshot.questions, snapshot.answers, snapshot.overrides), controller.signal);
        if (mine !== seq.current) return;
        handler.current(res);
        setRecalcing(false);
      } catch (e: any) {
        if (mine !== seq.current) return;
        setError(importErrorText(e, RECALC_FAILED));
        setRecalcing(false);
      }
    }, delay);
  }, [stop]);

  /** «Повторить»: the same count again. */
  const retry = useCallback(() => { if (last.current) start(last.current, 0); }, [start]);

  useEffect(() => stop, [stop]);
  return { recalcing, error, start, stop, retry };
}
