"use client";

import { useState } from "react";
import Link from "next/link";
import { DateInput } from "@/components/ui/date-input";
import { HelpToggle } from "@/components/ui/help-toggle";
import { EFFECTS_LOADING_TEXT, EFFECTS_RETRY_LABEL } from "@/lib/money-effects";
import { IssuedDebtSection } from "@/components/money/issued-debt-block";
import type { IssuedBlock } from "@/lib/issued-debt";
import type { AccountingStartBounds } from "@/lib/payments";
import {
  ACCOUNTING_CANCEL_LABEL, ACCOUNTING_CHANGE_LABEL, ACCOUNTING_DATE_LABEL, ACCOUNTING_HINT, ACCOUNTING_LIMIT_HELP, accountingLineText,
} from "@/lib/payf-settings";

export interface AccountingImpact { date: string; lines: string[]; toReview: number; error: string | null; /** a failure a repeat can help (no answer, 408, 429, 5xx, our timeout): «Повторить» stands */ retry?: boolean; /** LEDGER-FREEZE Б1: «Появится долг N сум» of the dry run. */ issued?: IssuedBlock | null }

/**
 * The start of the accounting as ONE quiet line («ALGO ведёт оплаты центра с 26.10.2026» + «Изменить»).  ALGO sets it by itself (the day the centre was created); «Изменить»
 * opens the date with what to do about the money of the earlier days.  What the server says about a date it refuses («Есть оплаты до этой даты…») stands under the field.
 */
export function AccountingStartLine({ loaded, value, onChange, impact, openingsHref, minDate, formatDate, inputClassName, bounds = null, issued = null, issuedMessage = null, pending = false, onRetry }: {
  loaded: string | null;
  value: string | null;
  onChange: (next: string | null) => void;
  impact: AccountingImpact | null;
  openingsHref: string;
  minDate: string;
  formatDate: (iso: string) => string;
  inputClassName: string;
  /** LEDGER-FREEZE Б4: the borders of the server (the date outside them cannot be chosen, the reason stands under the field in the server's words). */
  bounds?: AccountingStartBounds | null;
  /** The block of the dry run, or the fresh one of a 409, with the sentence of the server. */
  issued?: IssuedBlock | null;
  issuedMessage?: string | null;
  /** §89 п.5: the dry run of the typed date is on its way: «Считаем, что изменится…». */
  pending?: boolean;
  onRetry?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const shown = value || loaded;
  const mine = impact && impact.date === value ? impact : null;
  if (!shown) return null;
  return (
    <div data-testid="accounting-start" className="text-sm text-slate-600">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="accounting-start-line">
        <span>{accountingLineText(formatDate(shown))}</span>
        {!editing && <button type="button" onClick={() => setEditing(true)} data-testid="accounting-start-change" className="font-medium text-primary-700 hover:underline">{ACCOUNTING_CHANGE_LABEL}</button>}
      </p>
      {editing && (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-50 px-4 py-3" data-testid="accounting-start-editor">
          <div className="flex items-center gap-3">
            <label htmlFor="payments-accounting-start" className="sr-only">{ACCOUNTING_DATE_LABEL}</label>
            <DateInput id="payments-accounting-start" min={bounds?.min_date || minDate} max={bounds?.max_date || undefined} value={value ?? ""} onChange={(next) => onChange(next || loaded || null)} wrapperClassName="min-w-0 flex-1 sm:w-48 sm:flex-none" className={inputClassName} />
            <button type="button" onClick={() => { onChange(loaded); setEditing(false); }} className="shrink-0 whitespace-nowrap text-sm font-medium text-slate-600 hover:underline">{ACCOUNTING_CANCEL_LABEL}</button>
          </div>
          <p className="text-xs text-slate-500">
            {ACCOUNTING_HINT.before}<Link href={openingsHref} data-testid="accounting-start-openings-link" className="font-semibold text-primary-700 underline">{ACCOUNTING_HINT.link}</Link>{ACCOUNTING_HINT.after}
            <HelpToggle>{ACCOUNTING_LIMIT_HELP}</HelpToggle>
          </p>
          {bounds?.min_reason && <p className="text-xs text-slate-500" data-testid="accounting-start-min-reason">{bounds.min_reason}</p>}
          {bounds?.max_reason && <p className="text-xs text-slate-500" data-testid="accounting-start-max-reason">{bounds.max_reason}</p>}
          {pending && <p role="status" data-testid="accounting-start-loading" className="text-xs text-slate-500">{EFFECTS_LOADING_TEXT}</p>}
          {mine?.error && (
            <p role="alert" data-testid="accounting-start-failed" className="text-xs font-medium text-rose-700">
              {mine.error}{mine.retry && onRetry && <> <button type="button" onClick={onRetry} data-testid="accounting-start-retry" className="font-semibold underline">{EFFECTS_RETRY_LABEL}</button></>}
            </p>
          )}
          {mine && mine.lines.length > 0 && (
            <ul role="status" className="space-y-0.5 text-xs font-medium text-amber-800">{mine.lines.map((line) => <li key={line}>{line}</li>)}</ul>
          )}
        </div>
      )}
      {editing && issued && <div className="mt-2"><IssuedDebtSection block={issued} changedMessage={issuedMessage} /></div>}
    </div>
  );
}
