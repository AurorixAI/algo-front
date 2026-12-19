import { isTransientApiError } from "./api";
import { EFFECTS_FAILED_TEXT } from "./money-effects";

/**
 * LESSONS 299 / spec 85: the ONE reading of a failed dry run («что изменится») of a money window.  The window saves only what the person saw worked out, so a failed run closes the button
 * (the window keeps this value until the data of the run change) and says why: the words of the server for a refusal for a reason (4xx), OUR one sentence
 * for everything else (a transient failure - spec 86 п.3 -, a cut line, a broken answer).  `retry` (the button «Повторить») is there when and only when a repeat can help: `isTransientApiError` (no answer, 408, 429, 5xx) -
 * NOT «the answer has no code»: a 503 of the real server carries one (`server_busy`, `db_timeout`).
 */
export interface ProbeFailure { message: string; retry: boolean }

export function probeFailureOf(cause: unknown, ours: string = EFFECTS_FAILED_TEXT): ProbeFailure {
  const source = cause as { code?: unknown; message?: unknown; detail?: unknown } | null | undefined;
  const detail = source?.detail && typeof source.detail === "object" ? (source.detail as { message?: unknown }) : null;
  const detailText = typeof detail?.message === "string" ? detail.message.trim() : "";
  const text = detailText || (typeof source?.message === "string" ? source.message.trim() : "");
  const spoke = Boolean(source?.code) || detailText !== "";
  const retry = isTransientApiError(cause);
  // spec 86 п.3: a failure that a repeat can cure (no answer, 408, 429, 5xx) speaks with OUR words - the words of the server about a busy base («Не сохранено, повторите») are about a WRITE and mislead on a calculation; the server's words are for a refusal for a reason (4xx)
  return { message: !retry && spoke && text ? text.replace(/[.\s]+$/, "") : ours, retry };
}
