"use client";

import type { CancellationKind } from "@/lib/payf";
import { CANCELLATION_TEACHER_LINE } from "@/lib/payf";
import { CancellationKindField } from "@/components/attendance/cancellation-kind-field";
import { IssuedDebtBlock } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import type { EffectsPreview } from "@/lib/money-preview";
import type { IssuedBlock } from "@/lib/issued-debt";
import { REMOVAL_TITLE, REMOVAL_TOTAL_LABEL, type Removal } from "@/lib/kind-removal";
import { formatMoney } from "@/lib/money-format";

const FIELD = "w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/20";

/** DAYOFF-2А Э1 (К19): the students whose recalculation the change takes away - the rows and the sums are the server's; the heading and «Всего» are the labels of the table. */
function RemovalCard({ removal }: { removal: Removal }) {
  return (
    <section data-testid="kind-removal" aria-label={REMOVAL_TITLE} className="mt-2 space-y-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-slate-900">
      <h3 className="text-sm font-semibold">{REMOVAL_TITLE}</h3>
      <ul className="space-y-1 text-sm text-slate-800" data-testid="kind-removal-rows">
        {removal.rows.map((row) => (
          <li key={row.studentId || row.name} data-testid="kind-removal-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 tabular-nums">
            <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
            <span className="shrink-0 whitespace-nowrap text-right">{formatMoney(row.amount)}</span>
          </li>
        ))}
        {removal.rows.length > 1 && (
          <li data-testid="kind-removal-total" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-slate-200 pt-1 font-semibold tabular-nums">
            <span>{REMOVAL_TOTAL_LABEL}</span>
            <span className="shrink-0 whitespace-nowrap text-right">{formatMoney(removal.total)}</span>
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * «Изменить причину отмены» (owner / administrator with the money right): the kind of a lesson that is already cancelled, and why it is changed (it stays in the journal of the lesson).
 * DAYOFF-2А: under «Праздник, выходной» of a lesson that has a recalculation stands what is taken from whom (`removal`), and what of it was already handed out (`issued`: the amber block; the button names the debt).
 */
export function ChangeKindForm({ kind, onKind, reason, onReason, busy, removal = null, issued = null, preview, onRetry, conflict = null }: {
  kind: CancellationKind; onKind: (next: CancellationKind) => void; reason: string; onReason: (next: string) => void; busy: boolean;
  removal?: Removal | null; issued?: IssuedBlock | null;
  /** The dry run of the change to a holiday (null: nothing is asked for the other direction). */
  preview?: EffectsPreview | null; onRetry?: () => void;
  /** The sentence of the server of a 409 «список долгов изменился» (the block above is the new one). */
  conflict?: string | null;
}) {
  return (
    <div className="space-y-3" data-testid="sheet-kind-form">
      <CancellationKindField
        canChooseKind value={kind} onChange={onKind} name="sheet-change-kind" disabled={busy}
        holidayLine={removal ? CANCELLATION_TEACHER_LINE : undefined}
        holidayExtra={removal ? <RemovalCard removal={removal} /> : null}
      />
      {preview && kind === "holiday" && preview.status !== "ready" && <MoneyEffectsBlock preview={preview} onRetry={onRetry ?? (() => {})} variant="quiet" />}
      {issued && <IssuedDebtBlock block={issued} />}
      {conflict && <p role="status" data-testid="issued-debt-changed" className="text-xs font-medium text-warning-900">{conflict}</p>}
      <div>
        <label htmlFor="sheet-reason" className="mb-1 block text-xs font-semibold text-slate-600">Почему меняете (останется в журнале)</label>
        <textarea id="sheet-reason" rows={2} value={reason} onChange={(event) => onReason(event.target.value)} className={FIELD} />
      </div>
      {!issued && <p className="text-xs leading-relaxed text-slate-500">Перерасчёт по этому уроку появится или исчезнет сам; оплаты и выписку менять не нужно.</p>}
    </div>
  );
}
