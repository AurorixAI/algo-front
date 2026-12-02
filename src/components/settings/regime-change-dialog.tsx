"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { orgApi } from "@/lib/api";
import { EFFECTS_LOADING_TEXT, EFFECTS_RETRY_LABEL } from "@/lib/money-effects";
import { accountingStartImpactLines } from "@/lib/payments";
import { normalizeRegimeImpact, type RegimeImpact } from "@/lib/regime-preview";
import { createRequestSequence } from "@/lib/request-sequence";
import { REGIME_CANCEL_COPY, REGIME_HINT_LINE, REGIME_WAIT_WHY, REGIME_WINDOW, regimeChangeKind } from "@/lib/whatif";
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
 * a refusal of the saving stands over the old (muted) calculation with the button «Пересчитать».  `onConfirm` gets the day of the calculation the person looked at.
 */
export function RegimeChangeDialog({ open, changes, body, saving, error, onConfirm, onClose }: {
  open: boolean;
  /** The part of the unsaved settings that touches the mode (`regimeChanges`). */
  changes: Record<string, unknown>;
  /** EXACTLY what «Сохранить» sends (the whole changed part of the section): the dry run is asked with it, so the calculation is the result that is saved. */
  body: Record<string, unknown>;
  saving: boolean;
  error?: string | null;
  onConfirm: (computedOn: string | null) => void;
  onClose: () => void;
}) {
  const [state, setState] = useState<{ loaded: Loaded | null; failed: boolean }>({ loaded: null, failed: false });
  const [nonce, setNonce] = useState(0);
  const [ignored, setIgnored] = useState<string | null>(null);
  const sequence = useRef(createRequestSequence());
  const key = JSON.stringify(body);
  const kind = regimeChangeKind(changes);

  useEffect(() => {
    if (!open) return undefined;
    const token = sequence.current.next();
    setState({ loaded: null, failed: false });
    orgApi.previewPaymentSettings(body)
      .then((answer) => {
        if (!sequence.current.isCurrent(token)) return;
        const impact = normalizeRegimeImpact(answer.regime_impact);
        if (!impact) { setState({ loaded: null, failed: true }); return; }
        setState({ loaded: { impact, start: accountingStartImpactLines(answer.impact).filter((line) => line !== NO_DEBT_LINE) }, failed: false });
      })
      .catch(() => { if (sequence.current.isCurrent(token)) setState({ loaded: null, failed: true }); });
    return () => { sequence.current.next(); };
    // `changes` is a new object on every render of the page; its key stands for the content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, nonce]);

  // a new attempt to save is a new outcome: a refusal of the earlier one that was left behind by «Пересчитать» must not hide the next one
  useEffect(() => { if (saving) setIgnored(null); }, [saving]);

  const recalc = useCallback(() => setNonce((value) => value + 1), []);
  const recalcAfterRefusal = useCallback(() => { setIgnored(error ?? null); recalc(); }, [error, recalc]);
  const { loaded, failed } = state;
  const refused = Boolean(error) && error !== ignored && loaded !== null;
  const cancel = loaded?.impact.cancel_today ?? false;
  const copy = cancel ? REGIME_CANCEL_COPY : REGIME_WINDOW[kind];
  const primary = refused ? "Пересчитать" : copy.primary;

  return (
    <Modal
      open={open}
      title={copy.title}
      description={cancel ? undefined : REGIME_HINT_LINE}
      onClose={onClose}
      busy={saving}
      size="lg"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        <ConfirmFooter
          primary={primary}
          onPrimary={refused ? recalcAfterRefusal : () => onConfirm(loaded?.impact.computed_on ?? null)}
          busy={saving}
          disabled={!loaded}
          why={REGIME_WAIT_WHY}
          whyId="regime-why"
          cancelLabel={cancel ? "Оставить смену" : undefined}
          onCancel={onClose}
          testId="regime-confirm"
        />
      )}
    >
      <div className="space-y-3 pb-2" data-testid="regime-window">
        {refused && (
          <Notice variant="error" title="Не сохранено" testId="regime-save-error">{error}</Notice>
        )}
        {failed ? (
          <Notice
            variant="error"
            title="Не удалось посчитать"
            testId="regime-failed"
            action={<Button variant="secondary" onClick={recalc} data-testid="regime-retry">{EFFECTS_RETRY_LABEL}</Button>}
          >
            Сохранять без расчёта нельзя — настройки не изменены
          </Notice>
        ) : !loaded ? (
          <div role="status" aria-busy="true" data-testid="regime-skeleton" className="space-y-2">
            <span className="sr-only">{EFFECTS_LOADING_TEXT}</span>
            <SkeletonLine className="w-3/4" />
            <SkeletonLine className="w-1/2" />
            <SkeletonLine className="w-2/3" />
          </div>
        ) : (
          <>
            <RegimeOutcome impact={loaded.impact} stale={refused} />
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
