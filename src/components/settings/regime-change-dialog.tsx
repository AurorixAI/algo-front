"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { orgApi } from "@/lib/api";
import { EFFECTS_FAILED_TEXT, EFFECTS_LOADING_TEXT, EFFECTS_RETRY_LABEL } from "@/lib/money-effects";
import { probeFailureOf, type ProbeFailure } from "@/lib/probe-failure";
import { accountingStartImpactLines } from "@/lib/payments";
import { REGIME_CANCEL_COPY, REGIME_HINT_LINE, REGIME_NEUTRAL_TITLE, REGIME_STALE_CODE, REGIME_WINDOW, STALE_LINE, normalizeRegimeImpact, regimeChangeKind, type RegimeImpact } from "@/lib/regime-preview";
import { createRequestSequence } from "@/lib/request-sequence";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { RegimeOutcome } from "@/components/money/regime-outcome";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";
import { SkeletonLine } from "@/components/ui/skeleton";

const NO_DEBT_LINE = "Долг и аванс ни у кого не изменятся";
type Loaded = { impact: RegimeImpact; start: string[] };

/**
 * REGIME-PREVIEW: the window between «Сохранить» of the payment settings and a change of the billing MODE.  The server is asked (`dry_run`) what the change does - who, from which day, how much -
 * and the answer is on screen before the button that makes it (`RegimeOutcome`, the same view as the journal).  The button waits for the answer; a failed calculation never lets the change be saved blind;
 * ONLY the refusal «расчёт устарел» (`REGIME_PREVIEW_STALE`) stands over the old (muted, locked) calculation with the button «Пересчитать»; any other refusal of the SERVER (403, 422, another 409, no net) is said in the server's words,
 * the calculation stays as it is and the main button is the same (a repeat); a refusal of the FORM (nothing was sent) is only said.  The server may answer `regime_impact: null` (by its meaning the way does not change): then
 * the window has nothing to tell - `onNoImpact` closes it and the section is saved as usual.  `onConfirm` gets the day of the calculation
 * the person looked at and whether the saving returns today's way.  The heading is neutral while the calculation runs and is put together with the content: it does not jump.
 */
/** §89 п.4: the outcome of a write is UNKNOWN (no answer, 408, 5xx, an unreadable body = status 0): it may have been saved, so the window never says «Не сохранено» and never writes again - «Обновить» reads the settings. */
export const REGIME_OUTCOME_UNKNOWN = "Изменение могло сохраниться — обновите страницу";
export const REGIME_REFRESH_LABEL = "Обновить";
/** §90 п.1: «Обновить» whose read failed too: the window stays, the sections stay, «Повторить» reads again. */
export const REGIME_REFRESH_FAILED = "Не удалось обновить";
export const writeOutcomeUnknown = (status: number | null | undefined): boolean => typeof status === "number" && (status === 0 || status === 408 || status >= 500);

export function RegimeChangeDialog({ open, changes, body, newIsPackage = false, saving, error, errorKind = "server", errorCode = null, errorStatus = null, rereading = "idle", onConfirm, onRefresh, onNoImpact, onClose }: {
  open: boolean;
  /** The part of the unsaved settings that touches the mode (`regimeChanges`). */
  changes: Record<string, unknown>;
  /** EXACTLY what «Сохранить» sends (the whole changed part of the section): the dry run is asked with it, so the calculation is the result that is saved. */
  body: Record<string, unknown>;
  /** What the owner chose: the new way is a package (the screen does not guess it from the words of the answer). */
  newIsPackage?: boolean;
  saving: boolean;
  /** The refusal of the saving; `server` = the answer of the server (the calculation may be old: «Пересчитать»), `form` = the check of the form (nothing was sent). */
  error?: string | null;
  errorKind?: "server" | "form";
  /** The code of the refusal of the server (`REGIME_PREVIEW_STALE` is the one that asks for a new calculation). */
  errorCode?: string | null;
  /** The HTTP status of the refusal (0 = no answer): a write whose outcome is unknown is told as such (§89 п.4). */
  errorStatus?: number | null;
  /** §90 п.1: the state of the second read: `failed` = the words «Не удалось обновить» and «Повторить» (the window stays). */
  rereading?: "idle" | "reading" | "failed";
  /** «Обновить» of an unknown outcome: reads the settings again and closes the window; nothing is written. */
  onRefresh?: () => void;
  onConfirm: (computedOn: string | null, cancel: boolean) => void;
  /** The server says the way does not change by its meaning: the window is closed by the owner of it and the section is saved as usual. */
  onNoImpact?: () => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<{ loaded: Loaded | null; failed: boolean; failure?: ProbeFailure }>({ loaded: null, failed: false });
  const [nonce, setNonce] = useState(0);
  const [ignored, setIgnored] = useState<string | null>(null);
  const sequence = useRef(createRequestSequence());
  // whether the window is the question of a RETURN: known after the first answer and kept while a new calculation runs (the heading and the width do not jump back)
  const settledCancel = useRef<boolean | null>(null);
  // a return with rows of students needs the wide window; kept the same way while a new calculation runs
  const settledWide = useRef(false);
  const noImpact = useRef(onNoImpact);
  noImpact.current = onNoImpact;
  const key = JSON.stringify(body);
  const kind = regimeChangeKind(changes);

  useEffect(() => { if (open) { settledCancel.current = null; settledWide.current = false; } }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const token = sequence.current.next();
    setState({ loaded: null, failed: false });
    orgApi.previewPaymentSettings(body)
      .then((answer) => {
        if (!sequence.current.isCurrent(token)) return;
        if (answer.regime_impact == null && noImpact.current) { noImpact.current(); return; }
        const impact = normalizeRegimeImpact(answer.regime_impact);
        if (!impact) { setState({ loaded: null, failed: true, failure: { message: EFFECTS_FAILED_TEXT, retry: true } }); return; }
        settledCancel.current = impact.cancel_today;
        settledWide.current = impact.cancel_rows.length > 0;
        setState({ loaded: { impact, start: accountingStartImpactLines(answer.impact).filter((line) => line !== NO_DEBT_LINE) }, failed: false });
      })
      .catch((cause) => { if (sequence.current.isCurrent(token)) setState({ loaded: null, failed: true, failure: probeFailureOf(cause) }); });
    return () => { sequence.current.next(); };
    // `changes` is a new object on every render of the page; its key stands for the content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, nonce]);

  // a new attempt to save is a new outcome: a refusal of the earlier one that was left behind by «Пересчитать» must not hide the next one
  useEffect(() => { if (saving) setIgnored(null); }, [saving]);

  const recalc = useCallback(() => setNonce((value) => value + 1), []);
  const recalcAfterRefusal = useCallback(() => { setIgnored(error ?? null); recalc(); }, [error, recalc]);
  const { loaded, failed, failure } = state;
  const shown = Boolean(error) && error !== ignored;
  const serverRefused = shown && errorKind === "server" && loaded !== null;
  const unknownOutcome = serverRefused && writeOutcomeUnknown(errorStatus) && Boolean(onRefresh);
  const refused = serverRefused && !unknownOutcome && errorCode === REGIME_STALE_CODE;      // the calculation is old: muted, «Пересчитать»
  const formRefused = shown && errorKind === "form";
  const cancel = loaded?.impact.cancel_today ?? settledCancel.current ?? false;
  const settled = loaded !== null || settledCancel.current !== null;
  // a return with rows of students needs the wide window (kept while a new calculation runs); a return with nothing to list is small
  const wideCancel = loaded ? loaded.impact.cancel_rows.length > 0 : settledWide.current;
  const copy = cancel ? REGIME_CANCEL_COPY : REGIME_WINDOW[kind];
  const primary = unknownOutcome ? (rereading === "failed" ? EFFECTS_RETRY_LABEL : REGIME_REFRESH_LABEL) : refused ? "Пересчитать" : copy.primary;
  const title = settled ? copy.title : REGIME_NEUTRAL_TITLE;

  return (
    <Modal
      open={open}
      title={title}
      description={cancel ? undefined : REGIME_HINT_LINE}
      notice={(serverRefused || formRefused) ? <Notice variant="error" title={unknownOutcome ? (rereading === "failed" ? REGIME_REFRESH_FAILED : REGIME_OUTCOME_UNKNOWN) : "Не сохранено"} testId="regime-save-error">{unknownOutcome ? null : error}      {/* §89 п.4: the words of the server («Не сохранено, повторите» of a busy base) would contradict the title: an unknown outcome says only its own */}</Notice> : undefined}
      onClose={onClose}
      busy={saving}
      size={cancel && !wideCancel ? "sm" : "lg"}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        <ConfirmFooter
          primary={primary}
          onPrimary={unknownOutcome ? () => onRefresh?.() : refused ? recalcAfterRefusal : () => onConfirm(loaded?.impact.computed_on ?? null, cancel)}
          busy={saving || rereading === "reading"}
          disabled={!loaded}
          cancelLabel={cancel ? REGIME_CANCEL_COPY.keep : undefined}
          onCancel={onClose}
          testId="regime-confirm"
        />
      )}
    >
      <div className="space-y-3 pb-2" data-testid="regime-window">
        {failed ? (
          <Notice
            variant="error"
            title="Не удалось посчитать"
            testId="regime-failed"
            action={failure?.retry === false ? undefined : <Button variant="secondary" icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />} onClick={recalc} data-testid="regime-retry">{EFFECTS_RETRY_LABEL}</Button>}
          >
            {failure && !failure.retry && failure.message !== EFFECTS_FAILED_TEXT && <span className="block" data-testid="regime-failed-words">{failure.message}</span>}
            Сохранять без расчёта нельзя — настройки не изменены
          </Notice>
        ) : !loaded ? (
          // the two lines have the height of the head of the answer (the sentence and the quiet line): the window does not jump when it arrives
          <div role="status" aria-busy="true" data-testid="regime-skeleton" className="space-y-3">
            <span className="sr-only">{EFFECTS_LOADING_TEXT}</span>
            <div className="flex h-5 items-center"><SkeletonLine className="w-3/4" /></div>
            <div className="flex h-5 items-center"><SkeletonLine className="w-1/2" /></div>
          </div>
        ) : (
          <>
            {refused && !(error ?? "").includes("устарел") && <p className="text-sm font-medium text-slate-700" data-testid="regime-stale-line">{STALE_LINE}</p>}
            <RegimeOutcome impact={loaded.impact} stale={refused} newIsPackage={newIsPackage} />
            {loaded.start.length > 0 && (
              <ul className="space-y-0.5 border-t border-slate-200 pt-2 text-sm text-slate-700" data-testid="regime-start-impact">
                {loaded.start.map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
