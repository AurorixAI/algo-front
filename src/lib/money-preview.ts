/**
 * «Деньги-1» I-5: the confirmation of an action that moves money shows what it does BEFORE the person presses the button - the answer of the server to a dry run
 * (the impact of a correction, the return of a lesson with `dryRun`, the decision on an excuse with `dry_run`).  One race-safe asker for all of them (LESSONS 89): the answer of an older ask is
 * dropped (the sequence), a request that does not answer in time counts as failed (the window never waits for it forever) and is aborted.
 *
 * Pure (no React): the hook lives in `use-money-preview.ts`, so node:test drives this file with fake timers.
 */
import { isTransientApiError } from "./api";
import { periodClosedOf } from "./closed-period";
import { isIssuedNeedsRight, refusalWords } from "./issued-debt";
import { EFFECTS_LOADING_TEXT, effectsFailureText, moneyEffectsOf, type MoneyEffects } from "./money-effects";
import type { RequestSequence } from "./request-sequence";

/** The dry run that has not answered by now counts as failed. */
export const EFFECTS_TIMEOUT_MS = 10000;
export const EFFECTS_TIMEOUT_TEXT = "Расчёт не отвечает. Проверьте связь и повторите.";

export type EffectsPreview =
  | { status: "idle" }
  | { status: "loading" }
  /** `effects` null: the server sent no block (an older one) - nothing is claimed about the money. */
  | { status: "ready"; effects: MoneyEffects | null; /** The whole answer of the dry run (a transfer reads its `carried` from it). */ answer?: unknown }
  | { status: "failed"; error: unknown };

export const IDLE_PREVIEW: EffectsPreview = { status: "idle" };

export interface EffectsRun {
  /** The dry run; it must stop when `signal` is aborted. */
  load: (signal: AbortSignal) => Promise<unknown>;
  sequence: RequestSequence;
  onReady: (effects: MoneyEffects | null, answer?: unknown) => void;
  onFailed: (error: unknown) => void;
}

/**
 * One ask.  The answer is applied only if no newer ask has started since; a request that does not answer in time fails (its late answer is dropped).
 * The returned function cancels the ask: it stops the timer, ABORTS the request in flight and invalidates its answer.
 */
export function startEffectsRun(run: EffectsRun, timeoutMs: number = EFFECTS_TIMEOUT_MS): () => void {
  const token = run.sequence.next();
  const live = () => run.sequence.isCurrent(token);
  const controller = new AbortController();
  const giveUp = setTimeout(() => {
    if (!live()) return;
    run.sequence.next();
    controller.abort();
    run.onFailed(Object.assign(new Error(EFFECTS_TIMEOUT_TEXT), { code: "EFFECTS_TIMEOUT" }));
  }, timeoutMs);
  run.load(controller.signal)
    .then((answer) => {
      if (!live()) return;
      clearTimeout(giveUp);
      run.onReady(moneyEffectsOf(answer), answer);
    })
    .catch((error) => {
      if (!live() || controller.signal.aborted) return;
      clearTimeout(giveUp);
      run.onFailed(error);
    });
  return () => {
    clearTimeout(giveUp);
    run.sequence.next();
    controller.abort();
  };
}

/**
 * Why the button of a confirmation is off while the answer about money is not here (UX pack, rule 3: an off main button ALWAYS says why): it is being counted / the month is closed / it could not be counted.
 * null once the answer is here.
 */
/** Money-2 fix 3: the refusals the server says in its own words and that «Повторить» cannot change. */
const REFUSED_IN_WORDS = new Set(["PAYMENT_EXCEEDS_DEBT", "BACKDATE_OWNER_ONLY", "RESTORE_OWNER_ONLY", "OPENING_OWNER_ONLY", "PAYMENT_RESTORE_SUPERSEDED", "LEAVE_UNDO_NO_START", "TRANSFER_SOURCE_NOT_MEMBER", "TRANSFER_SOURCE_GONE", "RESTORE_DAY_OFF", "RECALC_ISSUED_NEEDS_MONEY_RIGHT", "RESTORE_BEFORE_START"]);
/** 409: somebody changed the data first - the words of the server and ONE action, «Обновить» (not «Повторить»: the same request would be refused again). */
const REFUSED_STALE = new Set(["PAYMENT_RESTORE_SUPERSEDED", "TRANSFER_SOURCE_GONE"]);
export const REFRESH_LABEL = "Обновить";
/**
 * S-W W6 / S-X3 70.2.4: the refusal of the calculation of a payment that depends on what the person TYPED: `BACKDATE_OWNER_ONLY` - the date of a record older than the days an administrator may enter (`PaymentService.preview`):
 * changing the date is the way out.  The sum and the date out of range (`AMOUNT_RANGE`, `PAID_ON_RANGE`) are checked by the window before it asks, and they are not refusals «in words» (`REFUSED_IN_WORDS`): the code never reaches here.
 * Any other refusal (no right to money, ...) names no way out of the window.
 */
const REFUSED_BY_ENTERED_DATA = new Set(["BACKDATE_OWNER_ONLY"]);
export const refusalDependsOnEnteredData = (code: string | null | undefined): boolean => typeof code === "string" && REFUSED_BY_ENTERED_DATA.has(code);
export const refusalCodeOf = (error: unknown): string | null => {
  const code = (error as { code?: unknown; detail?: { code?: unknown } } | null | undefined);
  const value = code?.code ?? code?.detail?.code;
  return typeof value === "string" ? value : null;
};

/** A refusal the server says in its own words and that «Повторить» cannot change (G3M С1: «Ученик ушёл из группы: при исправлении сумма не может быть больше N сум»). */
export function refusedInWords(error: unknown): string | null {
  const source = error as { code?: unknown; message?: unknown } | null | undefined;
  // LEDGER-FREEZE Б1: a role without the money right (the 403 of the money routes, `ISSUED_NEEDS_MONEY_RIGHT`): the server's sentence, amber, nothing to repeat
  if (isIssuedNeedsRight(error)) return refusalWords(error);
  // Money-2 Т17: «Запись старше 7 дней меняет владелец» - the administrator cannot do it at all: «Повторить» changes nothing
  return typeof source?.code === "string" && REFUSED_IN_WORDS.has(source.code) && typeof source.message === "string" && source.message.trim() ? source.message.trim() : null;
}

/**
 * DAYOFF-2А ЭФ2: the dry run was REFUSED for good - the server says why in its own words and a repeat cannot change it (the day off is live, no money right, the lesson is before the start of the accounting) or the month is closed
 * (the reopening is the notice's own button).  Such a window is the sentence and «Закрыть», nothing else: no field to fill in, no promise of what will happen, no «Считаем…».
 */
export function isFinalRefusal(preview: EffectsPreview): boolean {
  return preview.status === "failed" && (refusedInWords(preview.error) !== null || periodClosedOf(preview.error) !== null);
}

/** The refusal is a stale-data one (409): the window offers «Обновить» instead of «Повторить». */
export function isStaleRefusal(error: unknown): boolean {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return typeof code === "string" && REFUSED_STALE.has(code);
}

/**
 * The reason of the off button when the window ALSO draws the block of the effects (`MoneyEffectsBlock` / `TransferPreviewBlock`): a refusal in the server's words stands in that block once and
 * is NOT repeated over the button (one message - once).  A window without such a block uses `effectsWhyOff`.
 */
export function effectsWhyOffBesideBlock(preview: EffectsPreview): string | null {
  return preview.status === "failed" && (refusedInWords(preview.error) || (!isRetryableFailure(preview.error) && !periodClosedOf(preview.error))) ? null : effectsWhyOff(preview);
}

/**
 * Spec 85 (LESSONS 299): «Повторить» stands when and only when a repeat can help - `isTransientApiError` (no answer, 408, 429, 5xx; a 503 of the real server carries a code too, so the lack of a code says nothing)
 * and our own timeout of the run (`EFFECTS_TIMEOUT`, it has no status).  A refusal for a reason (4xx with words) is told and not repeated.
 */
export function isRetryableFailure(error: unknown): boolean {
  return isTransientApiError(error) || (error as { code?: unknown } | null | undefined)?.code === "EFFECTS_TIMEOUT";
}

export function effectsWhyOff(preview: EffectsPreview): string | null {
  if (preview.status === "ready") return null;
  if (preview.status === "failed" && refusedInWords(preview.error)) return refusedInWords(preview.error);
  if (preview.status === "failed") return periodClosedOf(preview.error) ? "Месяц закрыт: сначала переоткройте его" : isRetryableFailure(preview.error) ? "Не удалось посчитать, что изменится: нажмите «Повторить»" : effectsFailureText(preview.error);
  return EFFECTS_LOADING_TEXT;
}

/** The button of the confirmation may be pressed: the answer is here (or the server has none to give). Loading and failed hold it back. */
export function effectsAllowConfirm(preview: EffectsPreview): boolean {
  return preview.status === "ready";
}

/**
 * The confirmation of a FORM (an amount, a reason): while the form cannot be sent (`draftKey` null) there is nothing to ask and the button is as it was (a press shows what is wrong);
 * once it can be sent, the button waits for the answer about money.  The reason it waits is said by the block of the effects itself (`MoneyEffectsBlock`: «Считаем…», or the failure
 * with «Повторить») - once, not again under the field (LESSONS 87, 8).
 */
export function formAllowsConfirm(draftKey: string | null, preview: EffectsPreview): boolean {
  return draftKey === null || effectsAllowConfirm(preview);
}

