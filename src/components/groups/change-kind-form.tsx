"use client";

import type { CancellationKind } from "@/lib/payf";
import { CANCELLATION_TEACHER_LINE } from "@/lib/payf";
import { CancellationKindField } from "@/components/attendance/cancellation-kind-field";
import { IssuedDebtBlock } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import type { EffectsPreview } from "@/lib/money-preview";
import type { IssuedBlock } from "@/lib/issued-debt";
import { RemovalBlock } from "@/components/money/removal-block";
import type { Removal } from "@/lib/kind-removal";

const FIELD = "w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/20";

/**
 * «Изменить причину отмены» (owner / administrator with the money right): the kind of a lesson that is already cancelled, and why it is changed (it stays in the journal of the lesson).
 * DAYOFF-2А: under «Праздник, выходной» of a lesson that has a recalculation stands what is taken from whom (`removal`: the total, then what of it was already handed out - `issued`, the amber block, the button names the debt - then the students).  The grey sentence «перерасчёт появится или исчезнет сам» is said only when the window names no sums (ЭФ7).
 */
export function ChangeKindForm({ kind, onKind, reason, onReason, busy, removal = null, issued = null, preview, onRetry, conflict = null, centre = null }: {
  kind: CancellationKind; onKind: (next: CancellationKind) => void; reason: string; onReason: (next: string) => void; busy: boolean;
  removal?: Removal | null; issued?: IssuedBlock | null;
  /** The dry run of the change to the OTHER kind, in both directions (null: nothing is asked - the current kind is chosen). */
  preview?: EffectsPreview | null; onRetry?: () => void;
  /** The sentence of the server of a 409 «список долгов изменился» (the block above is the new one). */
  conflict?: string | null;
  /** DAYOFF-2А СФ7 + FRONT-TAILS-2 Г1: the server's sentence for «по вине центра» (`centre_text` of the dry run: «Ученикам зачтено по 50 000 сум…» for the current kind, the credit that will be given for a change to it); null: the card keeps its plain line. */
  centre?: { loading: boolean; text: string | null; sums?: boolean } | null;
}) {
  return (
    <div className="space-y-3" data-testid="sheet-kind-form">
      <CancellationKindField
        canChooseKind known={centre} value={kind} onChange={onKind} name="sheet-change-kind" disabled={busy}
        holidayLine={removal ? CANCELLATION_TEACHER_LINE : undefined}
        holidayTeacherInside={!removal}
        holidayExtra={removal ? <RemovalBlock removal={removal} issued={issued} testId="kind-removal" /> : null}
      />
      {preview && preview.status !== "ready" && <MoneyEffectsBlock preview={preview} onRetry={onRetry ?? (() => {})} variant="quiet" />}
      {issued && !removal && <IssuedDebtBlock block={issued} />}
      {conflict && <p role="status" data-testid="issued-debt-changed" className="text-xs font-medium text-warning-900">{conflict}</p>}
      <div>
        <label htmlFor="sheet-reason" className="mb-1 block text-xs font-semibold text-slate-600">Почему меняете (останется в журнале)</label>
        <textarea id="sheet-reason" rows={2} value={reason} onChange={(event) => onReason(event.target.value)} className={FIELD} />
      </div>
      {!issued && !removal && !centre?.sums && <p className="text-xs leading-relaxed text-slate-500">Перерасчёт по этому уроку появится или исчезнет сам; оплаты и выписку менять не нужно.</p>}
    </div>
  );
}
