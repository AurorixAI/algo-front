"use client";

import { isIssuedNeedsRight, refusalWords } from "./issued-debt";
import { isCancelRefused } from "./group-price";
import { effectsAllowConfirm, type EffectsPreview } from "./money-preview";
import { useMoneyPreview } from "./use-money-preview";
import { useIssuedGate } from "./use-issued-gate";

/**
 * MONEY-ISSUED Д-2б 2.9 (S-Y3): the check of the CANCEL of a planned price (of a student / of a group) - the dry run `DELETE …?dry_run=true` is asked when the window opens; it answers the block «Появится долг» (the plan was the
 * reason a refund was legal; without it the same lessons cost more) or nothing.  ONE bookkeeping for both windows: the block and the list the save carries (`useIssuedGate`), the three ways a probe ends - the sentence of a role
 * without the money right (`needsRight`, the action is off), the sentence of a cancel the server refuses (409 / 404: the price is in force, gone - `refusedWords`), a failure with «Повторить» (`preview`).
 * The line «… продолжит платить так же, как сейчас» is true only when NO block stands: `calm` says so (and only after the answer came).
 */
export function usePriceCancelCheck(key: string | null, load: (signal: AbortSignal) => Promise<unknown>) {
  const { preview, retry } = useMoneyPreview(key, load);
  const gate = useIssuedGate(key, preview.status === "ready" ? preview.answer : null);
  const failed = preview.status === "failed" ? preview.error : null;
  const needsRight = failed !== null && isIssuedNeedsRight(failed) ? refusalWords(failed) : null;
  const refusedWords = failed !== null && needsRight === null && isCancelRefused(failed) ? ((failed as { message?: unknown }).message as string | undefined)?.trim() || "Цену нельзя отменить" : null;
  const probeFailed: EffectsPreview = needsRight !== null || refusedWords !== null ? { status: "idle" } : preview;
  const ready = effectsAllowConfirm(preview) && !gate.unreadable;
  const calm = preview.status === "ready" && gate.issued === null && !gate.unreadable;
  return { gate, preview: probeFailed, retry, needsRight, refusedWords, ready, calm };
}
