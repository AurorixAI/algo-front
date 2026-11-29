"use client";

import { orgApi } from "@/lib/api";
import { DEDUCTIONS_TITLE, deductionsOf } from "@/lib/lesson-return";
import { EFFECTS_TITLE, effectLines, studentEffectText, type MoneyEffects } from "@/lib/money-effects";
import { formatMoney } from "@/lib/money-format";
import type { EffectsPreview } from "@/lib/money-preview";
import { DRY_RUN_REASON } from "@/lib/dry-run";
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

export function RestoreConsequences({ preview, onRetry, aboveLessonPanel = false, noneText, noneClassName }: { preview: EffectsPreview; onRetry: () => void; aboveLessonPanel?: boolean; noneText?: string; noneClassName?: string }) {
  const deductions = preview.status === "ready" ? deductionsOf(preview.answer) : [];
  // re-audit В4: ONE block «Что изменится» - the students' recalculation (a table: name, sum) and the pay of the teacher under it; the deductions that go away are money, so «деньги не изменятся» is never said next to them
  if (preview.status === "ready" && deductions.length > 0) {
    // the same student is named ONCE: what happens to his lesson is a quiet tail of his row, not a second line with his name
    const sameStudent = (a: { studentId: string; name: string | null }, b: { studentId: string; name: string | null }) => a.studentId === b.studentId || (Boolean(a.name) && a.name === b.name);
    const packOf = (line: { studentId: string; name: string }) => { const found = (preview.effects?.students ?? []).find((student) => sameStudent(student, line)); return found ? studentEffectText(found).replace(/^[^:]*:\s*/, "") : null; };
    // LESSON-TAILS-2 Э1: the server's own sentence (`text`) is the fallback of `effectLines` when no other line is left; the student rows above already say it, so it is not repeated under them.
    // LESSON-TAILS-2 ЭФ17: hiding the WHOLE `text` is right only because on this path (`lessons/restore` with a recalculation: `lesson_cancel.py` `text = money_effects.deduction_text(...)`) it is ONLY that sentence -
    // «Ученикам снимем перерасчёт: всего … (N учеников); урок снова ждёт отметки …»: the sum and the students are the rows above, the rest is said by the window's own sentences (`RETURN_REVIEW_EXPLAIN` / `RETURN_REVIEW_PAY`).
    // The server fixes it by a test (СФ2, `test_money1_holes_pg.py`: `text` == `deduction_text`, nothing appended).  A new sentence for the person must be a line of `moneyEffects`, not a part of `text`: it would be hidden here.
    const rest = preview.effects ? { ...preview.effects, text: "", students: preview.effects.students.filter((student) => !deductions.some((line) => sameStudent(student, line))) } : null;
    const lines = effectLines(rest);
    const total = deductions.reduce((all, line) => all + line.amount, 0);
    return (
      <section aria-label={EFFECTS_TITLE} data-testid="return-review-deductions" className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
        <h3 className="text-xs font-semibold text-slate-600">{EFFECTS_TITLE}</h3>
        <div>
          {/* ЭФ3: the two sub-headings (the students, the pay) are of ONE kind; a thin line between the groups */}
          <p className="text-sm font-semibold text-slate-900">{DEDUCTIONS_TITLE}</p>
          <ul className="mt-1 space-y-1 text-sm text-slate-800" data-testid="return-review-deduction-rows">
            {deductions.map((line) => {
              const tail = packOf(line);
              // ЭФ1: two columns - the name (wraps, never cut) with what happens to his lesson under it in small grey, the sum on the right at the level of the FIRST line of the name
              return (
                <li key={line.studentId} data-testid="return-review-deduction-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 tabular-nums">
                  <span className="min-w-0 break-words">{line.name}</span>
                  <span className="shrink-0 whitespace-nowrap text-right">{formatMoney(line.amount)}</span>
                  {tail && <span data-testid="return-review-deduction-tail" className="col-start-1 text-xs text-slate-600">{tail}</span>}
                </li>
              );
            })}
            {deductions.length > 1 && <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-slate-200 pt-1 font-semibold tabular-nums"><span>Всего</span><span className="shrink-0 whitespace-nowrap text-right">{formatMoney(total)}</span></li>}
          </ul>
        </div>
        {lines.length > 0 && rest && <div className="border-t border-slate-200 pt-2.5"><EffectLines effects={rest as MoneyEffects} /></div>}
      </section>
    );
  }
  // ЭФ5 (`noneClassName`): in the window the bare grey line «… не изменятся» stands above the field of the reason - as far from it as the text inside the block «Что изменится» does (the block has the padding of its own, the line has none)
  return <MoneyEffectsBlock preview={preview} onRetry={onRetry} aboveLessonPanel={aboveLessonPanel} noneText={noneText} noneClassName={noneClassName} />;
}
