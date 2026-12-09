"use client";

import { orgApi } from "@/lib/api";
import { deductionsOf } from "@/lib/lesson-return";
import { removalOfDeductions } from "@/lib/kind-removal";
import type { IssuedBlock } from "@/lib/issued-debt";
import { IssuedDebtBlock } from "@/components/money/issued-debt-block";
import { RemovalBlock } from "@/components/money/removal-block";
import { EFFECTS_TITLE, effectLines, type MoneyEffects } from "@/lib/money-effects";
import type { EffectsPreview } from "@/lib/money-preview";
import { DRY_RUN_REASON } from "@/lib/dry-run";
import { FIELD, LABEL } from "./sheet-field";
import { RESTORE_NOTE, RESTORE_NOTE_CENTRE, RESTORE_REASON_LABEL } from "@/lib/lesson-restore";
import { useMoneyPreview } from "@/lib/use-money-preview";
import { EffectLines, MoneyEffectsBlock } from "@/components/money/money-effects-block";

/**
 * R3 K2 / #23: the dry run of «Вернуть урок» of a CANCELLED lesson (`lessons/restore` with `dryRun: true`): WHOSE deduction for the cancelled lesson goes away and by how much, and what it does
 * to the packs and the saved sheets - asked when the window opens, before the button.  One hook and one block for the two windows that restore a lesson (the lesson that had begun, «Урока не
 * было» by mistake, and the cancelled lesson of the schedule that has not begun).
 */
export function useRestorePreview(target: { groupId: string; lessonId: string; lessonDate: string } | null) {
  const key = target ? `${target.groupId}|${target.lessonId}|${target.lessonDate}` : null;
  return useMoneyPreview(key, (signal) => {
    if (!target) return Promise.reject(new Error("no target"));
    return orgApi.restoreLesson(target.groupId, { lessonId: target.lessonId, lessonDate: target.lessonDate, reason: DRY_RUN_REASON, dryRun: true }, signal);
  });
}

/**
 * LESSON-TAILS-2 ЭФ4: the block «Что изменится» is drawn WITH numbers (the answer is here and the server could work them out; rows or «не изменятся») - it says what the general sentence of the panel of the lesson would say
 * («перерасчёт у учеников исчезнет»), so that sentence is shown only while the answer is awaited, did not come, or has no numbers (`unavailable`).
 */
export const restoreBlockSpeaks = (preview: EffectsPreview): boolean => preview.status === "ready" && preview.effects !== null && !preview.effects.unavailable;

export function RestoreConsequences({ preview, onRetry, aboveLessonPanel = false, noneText, noneClassName, silentWhenNone = false, issued = null, issuedMessage = null }: { preview: EffectsPreview; onRetry: () => void; aboveLessonPanel?: boolean; noneText?: string; noneClassName?: string; silentWhenNone?: boolean; /** DAYOFF-2А ЭФ4: the block «выдано» stands INSIDE the block, between the total and the students (the debt is seen without scrolling on a phone). */ issued?: IssuedBlock | null; /** The sentence of the server after a 409 «список изменился»: INSIDE the block. */ issuedMessage?: string | null }) {
  const deductions = preview.status === "ready" ? deductionsOf(preview.answer) : [];
  // re-audit В4: ONE block «Что изменится» - the students' recalculation (a table: name, sum) and the pay of the teacher under it; the deductions that go away are money, so «деньги не изменятся» is never said next to them
  if (preview.status === "ready" && deductions.length > 0) {
    // LESSON-TAILS-2 Э1: the server's own sentence (`text`) is the fallback of `effectLines` when no other line is left; the student rows above already say it, so it is not repeated under them.
    // LESSON-TAILS-2 ЭФ17: hiding the WHOLE `text` is right only because on this path (`lessons/restore` with a recalculation: `lesson_cancel.py` `text = money_effects.deduction_text(...)`) it is ONLY that sentence -
    // «Ученикам снимем перерасчёт: всего … (N учеников); урок снова ждёт отметки …»: the sum and the students are the rows above, the rest is said by the window's own sentences (`RETURN_REVIEW_EXPLAIN` / `RETURN_REVIEW_PAY`).
    // The server fixes it by a test (СФ2, `test_money1_holes_pg.py`: `text` == `deduction_text`, nothing appended).  A new sentence for the person must be a line of `moneyEffects`, not a part of `text`: it would be hidden here.
    // Э2Ф4: on this path the server always sends `students: []` (a lesson nobody held pays nobody; `lesson_cancel.py`): a row of a student is the name and the sum, nothing under it
    const rest = preview.effects ? { ...preview.effects, text: "" } : null;
    const lines = effectLines(rest);
    const removal = removalOfDeductions(deductions);
    return (
      <section aria-label={EFFECTS_TITLE} data-testid="return-review-deductions" className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
        <h3 className="text-xs font-semibold text-slate-600">{EFFECTS_TITLE}</h3>
        {removal && <RemovalBlock removal={removal} issued={issued} issuedMessage={issuedMessage} testId="return-review-removal" />}
        {lines.length > 0 && rest && <div className="border-t border-slate-200 pt-2.5"><EffectLines effects={rest as MoneyEffects} /></div>}
      </section>
    );
  }
  // ЭФ5 (`noneClassName`): in the window the bare grey line «… не изменятся» stands above the field of the reason - as far from it as the text inside the block «Что изменится» does (the block has the padding of its own, the line has none)
  // Э2Ф1 (`silentWhenNone`): a person without the money right gets from the server NO numbers and NO sentence (an empty block): that is not «nothing changes» - the screen does not say it (the general sentence of the panel does)
  return <><MoneyEffectsBlock preview={preview} onRetry={onRetry} aboveLessonPanel={aboveLessonPanel} noneText={issued ? undefined : noneText} noneClassName={noneClassName} variant={silentWhenNone || issued ? "quiet" : undefined} />{issued && <IssuedDebtBlock block={issued} changedMessage={issuedMessage} />}</>;
}

/**
 * DAYOFF-2А ЭФ2 / ЭФ3: the body of the window «Вернуть урок» of the sheet.  A refusal that a repeat cannot change is the sentence of the server alone (no field, no promise); otherwise: what changes (the total, the debt,
 * the students), then the reason, then the note - the reason is not the first thing a person must answer before he sees the money.
 */
export function RestoreSheetBody({ preview, onRetry, aboveLessonPanel, refused, issued, message, reason, onReason, silentWhenNone, centreNote }: {
  preview: EffectsPreview; onRetry: () => void; aboveLessonPanel: boolean; refused: boolean; issued: IssuedBlock | null; message: string | null; reason: string; onReason: (text: string) => void; silentWhenNone: boolean; centreNote: boolean;
}) {
  if (refused) return <RestoreConsequences preview={preview} onRetry={onRetry} aboveLessonPanel={aboveLessonPanel} />;
  return (
    <div className="space-y-3">
      {/* Э2Ф1: the block speaks («не изменятся» / the rows) only to the person with the money right: for the others the server sends an empty block, and an empty block is not «nothing changes» */}
      <RestoreConsequences preview={preview} onRetry={onRetry} aboveLessonPanel={aboveLessonPanel} issued={issued} issuedMessage={message} silentWhenNone={silentWhenNone} />
      <div>
        <label htmlFor="sheet-reason" className={LABEL}>{RESTORE_REASON_LABEL}</label>
        <textarea id="sheet-reason" rows={2} value={reason} onChange={(event) => onReason(event.target.value)} className={`${FIELD} resize-none`} />
      </div>
      <p data-testid="restore-note" className="text-xs leading-relaxed text-slate-500">{centreNote ? RESTORE_NOTE_CENTRE : RESTORE_NOTE}</p>
    </div>
  );
}
