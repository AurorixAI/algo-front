"use client";

import { isTransientApiError } from "@/lib/api";
import { probeFailureOf } from "@/lib/probe-failure";
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { METHODS } from "@/lib/payments-ledger";
import { REASON_MAX } from "@/lib/payments";
import {
  buildSettle,
  defaultSettleChoice,
  keepUnpaidLabel,
  logicaError,
  SETTLE_LABEL,
  settleHeadline,
  settleKind,
  settleOutcomeLines,
  validateSettle,
  type SettleAction,
  type LeaveMembership,
  type LeavePreview,
  type SettleChoice,
  type SettleItem,
} from "@/lib/payments-logica";
import { createRequestSequence } from "@/lib/request-sequence";
import { Radio, SegmentedControl } from "@/components/ui/radio";
import { Disclosure } from "@/components/ui/disclosure";
import { EffectsSections } from "@/components/money/effects-sections";
import { OtherGroupLines, RecalcLines } from "@/components/money/recalc-lines";
import { endsOnly } from "@/lib/transfer-effects";

/**
 * The state of the «what happens to the money» part of leaving a group / the archive: the server's preview (what the charge becomes and what is left on the
 * account after leaving), the owner's choice per membership.  A payment that came in (or a midnight that passed) between the window and the button is refused by the server (`BALANCE_CHANGED`):
 * the dialog closes and says the server's words, the next opening reads the probe again (PAY-TAILS Б5.1).
 */
export function useSettle(load: () => Promise<LeavePreview>, enabled: boolean, resetKey: string) {
  const [preview, setPreview] = useState<LeavePreview | null>(null);
  const [choices, setChoices] = useState<Record<string, SettleChoice>>({});
  const [loading, setLoading] = useState(false);
  /** `refused`: the server does not offer the preview to this user / this version (the old plain leave stays). */
  const [failure, setFailure] = useState<{ message: string; refused: boolean; retry: boolean } | null>(null);
  const sequence = useRef(createRequestSequence());
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(() => {
    const token = sequence.current.next();
    setLoading(true);
    setFailure(null);
    loadRef.current()
      .then((data) => { if (sequence.current.isCurrent(token)) { setPreview(data); setLoading(false); } })
      .catch((cause) => {
        if (!sequence.current.isCurrent(token)) return;
        const status = (cause as { status?: number } | null)?.status;
        setFailure({ message: probeFailureOf(cause, "Не удалось проверить расчёты ученика").message, refused: status === 403 || status === 404 || status === 405, retry: isTransientApiError(cause) });
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    setPreview(null);
    setChoices({});
    reload();
    return () => { sequence.current.next(); };
  }, [enabled, resetKey, reload]);

  const problem = validateSettle(preview, choices);
  const settle: SettleItem[] = buildSettle(preview, choices);
  const setChoice = (membershipId: string, next: Partial<SettleChoice>) => {
    setChoices((previous) => ({ ...previous, [membershipId]: { ...(previous[membershipId] ?? defaultSettleChoice()), ...next } }));
  };
  return { preview, choices, loading, failure, problem, settle, reload, setChoice };
}

const FIELD = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10";

/**
 * A block per membership (PAY-TAILS Б2.4, frames 6-9): «что было → что станет» (`recalc`, bold with the basis grey), what happens to the other groups (`others`), the outcome in ONE sentence of the server
 * («Останется долг 415 000 сум» / «Останется аванс 185 000 сум»), then the choice: «Оставить долг — …» / «Простить 415 000 сум» [reason]; «Вернуть 185 000 сум» [how] / «Оставить на счёте»;
 * «Расчётов нет — можно убирать»; without access to money: «У ученика есть расчёты по оплате — их видит владелец».
 * Pack 6 (T3): a debt is ONE line of the server (`debtLine`) and a choice of two tiles (`keepLabel` with `keepHint` / `forgiveLabel`); every reference line (`details`: the individual price, the future prices, the pauses, the other
 * groups) stands folded under «Подробнее» in every state (not for a role without the money right; an older server without the fields: the old lines stay).
 */
export function SettleBlock({
  preview, choices, onChoice, disabled = false, showGroup = true,
}: {
  preview: LeavePreview;
  choices: Record<string, SettleChoice>;
  onChoice: (membershipId: string, next: Partial<SettleChoice>) => void;
  disabled?: boolean;
  showGroup?: boolean;
}) {
  return (
    <ul className="space-y-2.5" aria-label="Расчёты при уходе">
      {preview.memberships.map((membership) => (
        // one stay: the block stands on the window itself (no frame inside the window, the frame w2); several stays: a card per group
        <li key={membership.membership_id} className={showGroup ? "rounded-xl border border-slate-200 bg-white px-3.5 py-3" : undefined} data-testid="settle-membership">
          <MembershipSettle membership={membership} choice={choices[membership.membership_id] ?? defaultSettleChoice()} onChoice={(next) => onChoice(membership.membership_id, next)} disabled={disabled} showGroup={showGroup} />
        </li>
      ))}
    </ul>
  );
}

function ChoiceRow({ checked, onChange, disabled, children, name }: { checked: boolean; onChange: () => void; disabled: boolean; children: React.ReactNode; name: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-slate-800">
      <Radio name={name} checked={checked} onChange={onChange} disabled={disabled} className="mt-0.5" />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

function MembershipSettle({
  membership, choice, onChoice, disabled, showGroup,
}: {
  membership: LeaveMembership;
  choice: SettleChoice;
  onChoice: (next: Partial<SettleChoice>) => void;
  disabled: boolean;
  showGroup: boolean;
}) {
  const kind = settleKind(membership);
  const name = `settle-${membership.membership_id}`;
  const money = membership.money;
  // the reference lines are folded under «Подробнее» when the server sends them (`details`; a role without the right to money stays as it was)
  const folded = membership.details !== null && kind !== "hidden";
  const tiles = kind === "debt" && !!money && !!membership.debtLine && !!membership.keepLabel;
  return (
    <div className="space-y-2">
      {showGroup && <p className="break-words text-sm font-semibold text-slate-900">{membership.group_name}</p>}
      {/* with `details` the server puts the recalculation line first under «Подробнее»: the screen does not print it twice */}
      {!(folded && membership.details && membership.details.length > 0) && <RecalcLines block={membership.recalc} testId="settle-recalc" />}
      {!folded && <OtherGroupLines lines={membership.others} testId="settle-others" />}
      {tiles
        ? <p data-testid="settle-words" className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]">{membership.debtLine}</p>
        : kind === "debt" || kind === "advance"
          // the sentences of the server by the state AFTER the closing, one per name; silent - nothing is said
          ? settleOutcomeLines(membership).map((words) => <p key={words} data-testid="settle-words" className="text-sm text-slate-800 [overflow-wrap:anywhere]">{words}</p>)
          : <p className={`text-sm ${kind === "none" ? "text-slate-500" : "text-slate-800"}`}>{settleHeadline(membership)}</p>}

      {tiles && money && (
        <div className="space-y-2">
          <SegmentedControl<SettleAction>
            ariaLabel="Что сделать с долгом" testId="settle-tiles" value={choice.action === "writeoff" ? "writeoff" : "keep"} disabled={disabled}
            onChange={(action) => onChoice({ action })} buttonClassName="min-h-[52px] sm:min-h-[48px]"
            options={[
              { value: "keep", label: <><span className="block">{membership.keepLabel}</span>{membership.keepHint && <span className="mt-0.5 block text-xs font-normal text-slate-500">{membership.keepHint}</span>}</> },
              ...(membership.allowed.includes("writeoff") && membership.forgiveLabel ? [{ value: "writeoff" as const, label: membership.forgiveLabel }] : []),
            ]}
          />
          {choice.action === "writeoff" && <ReasonField name={name} reason={choice.reason} disabled={disabled} onChange={(reason) => onChoice({ reason })} />}
        </div>
      )}

      {kind === "debt" && money && !tiles && (
        <div className="space-y-2">
          <ChoiceRow name={name} checked={choice.action === "keep"} onChange={() => onChoice({ action: "keep" })} disabled={disabled}>{keepUnpaidLabel(money)}</ChoiceRow>
          {membership.allowed.includes("writeoff") && (
            <ChoiceRow name={name} checked={choice.action === "writeoff"} onChange={() => onChoice({ action: "writeoff" })} disabled={disabled}>{SETTLE_LABEL.forgive(money.unpaid)}</ChoiceRow>
          )}
          {choice.action === "writeoff" && <ReasonField name={name} reason={choice.reason} disabled={disabled} onChange={(reason) => onChoice({ reason })} indent />}
        </div>
      )}

      {kind === "advance" && money && (
        <div className="space-y-2">
          {membership.allowed.includes("refund") && (
            <ChoiceRow name={name} checked={choice.action === "refund"} onChange={() => onChoice({ action: "refund" })} disabled={disabled}>{SETTLE_LABEL.refund(money.refundable)}</ChoiceRow>
          )}
          {choice.action === "refund" && (
            <div className="pl-6" role="radiogroup" aria-label="Как вернули деньги">
              <span className="mb-1 block text-xs font-semibold text-slate-600">Как вернули</span>
              <div className="grid grid-cols-3 gap-1.5">
                {METHODS.map((method) => (
                  <button
                    key={method.key}
                    type="button"
                    role="radio"
                    aria-checked={choice.method === method.key}
                    disabled={disabled}
                    onClick={() => onChoice({ method: method.key })}
                    className={`min-h-10 rounded-lg border px-2.5 py-1.5 text-center text-xs font-semibold transition-colors ${choice.method === method.key ? "border-primary-300 bg-primary-50 text-primary-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    {method.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ChoiceRow name={name} checked={choice.action === "keep"} onChange={() => onChoice({ action: "keep" })} disabled={disabled}>{SETTLE_LABEL.keepAdvance}</ChoiceRow>
        </div>
      )}

      {!folded && membership.effects && <EffectsSections effects={endsOnly(membership.effects)} testId="settle-effects" />}
      {folded && membership.details && membership.details.length > 0 && (
        <Disclosure label="Подробнее" size="md" testId="settle-details">
          <ul className="space-y-1 text-sm text-slate-700">
            {membership.details.map((line) => <li key={line} className="[overflow-wrap:anywhere]">{line}</li>)}
          </ul>
        </Disclosure>
      )}
    </div>
  );
}

/** The reason of a forgiven debt (3..500 characters): under the choice, in the form's field. */
function ReasonField({ name, reason, disabled, onChange, indent = false }: { name: string; reason: string; disabled: boolean; onChange: (reason: string) => void; indent?: boolean }) {
  return (
    <div className={indent ? "pl-6" : undefined}>
      <label htmlFor={`${name}-reason`} className="mb-1 block text-xs font-semibold text-slate-600">Причина <span className="font-normal text-slate-500">(обязательно)</span></label>
      <input id={`${name}-reason`} value={reason} onChange={(event) => onChange(event.target.value)} maxLength={REASON_MAX} disabled={disabled} autoComplete="off" placeholder="Например: договорённость с родителем" className={FIELD} />
    </div>
  );
}

/** The loading / failure frame around a settle block. */
export function SettleStatus({
  loading, failure, onRetry,
}: {
  loading: boolean;
  failure: { message: string; refused: boolean; retry: boolean } | null;
  onRetry: () => void;
}) {
  return (
    <>
      {loading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Проверяем расчёты ученика…</p>}
      {failure && !failure.refused && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {failure.message}{failure.retry && <>{" "}<button type="button" onClick={onRetry} className="underline">Повторить</button></>}
        </p>
      )}
    </>
  );
}
