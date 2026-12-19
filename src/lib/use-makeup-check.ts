"use client";

import { orgApi } from "./api";
import { isIssuedNeedsRight, refusalWords } from "./issued-debt";
import { effectsAllowConfirm, type EffectsPreview } from "./money-preview";
import { useFormMoneyPreview } from "./use-money-preview";
import { useIssuedGate } from "./use-issued-gate";
import type { oneOffRequest } from "./weekly-lessons";

/**
 * MONEY-ISSUED Д-2б 2.7 (S-Y3): a MAKE-UP can lift the deduction of a cancelled lesson over money that was already handed out - the server then answers the dry run (`POST /org/schedule/occurrences?dry_run=true`) with the block
 * «Появится долг» and the save needs the list the person saw.  The probe is asked once the form stands still, ONLY for `purpose = makeup` with the lesson and the time chosen (`request` null: nothing to ask).
 * The three ways it ends: a block (the window draws it, the button says «Добавить и подтвердить долг»); the sentence of a role without the money right (`needsRight`: the action is off, no sums); a failure without a sentence
 * (a dead network, a timeout, a 5xx: `failed` - «Не удалось проверить расчёт» and «Повторить», the save does NOT go without the check).  A refusal of the server in words about the lesson itself (a busy teacher, a clash) is
 * not a failure of the check: the save names it with its own words.
 */
export function useMakeupCheck(request: ReturnType<typeof oneOffRequest> | null) {
  const key = request ? JSON.stringify(request) : null;
  const { preview, retry } = useFormMoneyPreview(key, (signal) => orgApi.createOneOffLesson(request!, { dryRun: true, signal }));
  const gate = useIssuedGate(key, preview.status === "ready" ? preview.answer : null);
  const error = preview.status === "failed" ? preview.error : null;
  const needsRight = error !== null && isIssuedNeedsRight(error) ? refusalWords(error) : null;
  const status = (error as { status?: unknown } | null)?.status;
  // spec 86 п.11: 408 and 429 are 4xx only by number - a repeat can cure them: they are a failure of the check («Повторить»), not a refusal about the lesson
  const aboutLesson = error !== null && needsRight === null && typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429;
  const failed = error !== null && needsRight === null && !aboutLesson;
  const shown: EffectsPreview = failed || preview.status === "loading" ? preview : { status: "idle" };
  const ready = key === null || (needsRight === null && !gate.unreadable && (effectsAllowConfirm(preview) || aboutLesson));
  return { gate, preview: shown, retry, needsRight, failed, ready, asking: key !== null, waiting: key !== null && preview.status === "loading" };
}
