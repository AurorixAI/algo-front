/** S-Y4: the refusal `CENTRE_CANCELLED_AHEAD` (409) of a change / a stop of a weekly lesson: the sentence of the server and the day it allows (`detail.allowedFrom`, `YYYY-MM-DD`; null when an older answer has none). */
export interface CancelledAhead { message: string; allowedFrom: string | null }

export const CENTRE_CANCELLED_AHEAD_CODE = "CENTRE_CANCELLED_AHEAD";

export function cancelledAheadOf(failure: unknown): CancelledAhead | null {
  const source = failure as { code?: unknown; message?: unknown; detail?: unknown } | null | undefined;
  if (!source || source.code !== CENTRE_CANCELLED_AHEAD_CODE) return null;
  const detail = source.detail && typeof source.detail === "object" ? (source.detail as { allowedFrom?: unknown; message?: unknown }) : null;
  const message = (typeof source.message === "string" && source.message.trim()) || (typeof detail?.message === "string" && detail.message.trim()) || "";
  const allowed = typeof detail?.allowedFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(detail.allowedFrom) ? detail.allowedFrom : null;
  return message ? { message, allowedFrom: allowed } : null;
}
