"use client";

import { useId } from "react";
import { CANCELLATION_KIND_LEGEND, CANCELLATION_TEACHER_LINE, CANCELLATION_KINDS, CANCELLATION_KIND_HELP, CANCELLATION_CENTRE_NEUTRAL, type CancellationKind } from "@/lib/payf";
import { Radio } from "@/components/ui/radio";
import { HelpToggle } from "@/components/ui/help-toggle";
import { SkeletonLine } from "@/components/ui/skeleton";
import { useCancelConsequence, type CancelConsequenceTarget } from "@/lib/use-cancel-consequence";

/**
 * PAY-F, part 3 + UX pack №5: «Кто за это платит» - «По вине центра» (the default) or «Праздник, выходной».  Each option is a card with ITS consequence for the money under it (the student:
 * «перерасчёт» or nothing; the teacher: not paid), so the person sees what each choice does before pressing the button.  One field for every cancel dialog.  Only the owner and the
 * administrator choose (`canChooseKind`): a teacher sees nothing and always cancels «по вине центра».
 */
export function CancellationKindField({ value, onChange, canChooseKind, name = "cancellation-kind", disabled = false, help, consequence = null, known = null, holidayLine, holidayTeacherInside = false, holidayExtra = null }: {
  value: CancellationKind;
  onChange: (next: CancellationKind) => void;
  canChooseKind: boolean;
  name?: string;
  disabled?: boolean;
  /** The longer explanation under a «?» (the line itself stays one sentence). */
  help?: React.ReactNode;
  /** G3M Ф5: the lesson the owner cancels: under «По вине центра» stands the server's own sentence for it (`GET …/cancel-consequence`: «Ученикам зачтётся по 33 000 сум»); until it comes or if it is refused - a neutral line. */
  consequence?: CancelConsequenceTarget | null;
  /** The window already holds the sentence (the dry run of «Урока не было»): the same line, no second request. */
  known?: { loading: boolean; text: string | null } | null;
  /** DAYOFF-2А Э1: «Праздник, выходной» of a lesson that HAS a recalculation: the line under it is the pay of the teacher alone («Ученикам: без перерасчёта» would be false - the recalculation is taken away), and the card of the students stands inside the option. */
  holidayLine?: string;
  /** DAYOFF-2А ЭФ8: the pay of the teacher stands INSIDE the card of «Праздник, выходной» under the sentence about the students (the window that changes the kind), not as a loose line under both cards. */
  holidayTeacherInside?: boolean;
  holidayExtra?: React.ReactNode;
}) {
  const base = useId();
  const asked = useCancelConsequence(canChooseKind && consequence && !known ? consequence : null);
  const centre = known ?? asked;
  if (!canChooseKind) return null;
  return (
    <fieldset className="space-y-2" data-testid="cancellation-kind" disabled={disabled}>
      <legend className="mb-1 block w-full text-xs font-semibold text-slate-700">{CANCELLATION_KIND_LEGEND}<HelpToggle><span className="block">{CANCELLATION_KIND_HELP}</span>{help && <span className="mt-1.5 block">{help}</span>}</HelpToggle></legend>
      <div className="grid grid-cols-1 gap-2">
        {CANCELLATION_KINDS.map((option) => {
          const lineId = `${base}-${option.key}`;
          const selected = value === option.key;
          // the frame is the card's (a wrapper), the label is the choice itself: what stands under the chosen kind (`holidayExtra`: the sums, the debt) is not inside a label (no button in a label)
          return (
            <div key={option.key} className={`rounded-xl border ${selected ? "border-primary-400 bg-primary-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <label data-testid={`cancellation-kind-${option.key}`} className="flex min-h-[44px] cursor-pointer items-start gap-2.5 px-3 py-2.5">
                <Radio name={name} checked={selected} onChange={() => onChange(option.key)} aria-describedby={lineId} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-900">{option.label}</span>
                  <span id={lineId} className="mt-0.5 block text-xs leading-snug text-slate-700">
                    {option.key === "centre"
                      ? (centre.loading
                        ? <span role="status" aria-label="Считаем последствия" data-testid="cancellation-kind-students-loading" className="flex h-4 items-center"><SkeletonLine className="w-2/3" /></span>
                        : <span data-testid="cancellation-kind-students" className="block">{centre.text ?? option.students}</span>)
                      : holidayLine !== undefined
                        ? <span data-testid="cancellation-kind-teacher-inline" className="block">{holidayLine}</span>
                        : <><span data-testid="cancellation-kind-students" className="block">{option.students}</span>{option.key === "holiday" && holidayTeacherInside && <span data-testid="cancellation-kind-teacher-inline" className="block">{CANCELLATION_TEACHER_LINE}</span>}</>}
                  </span>
                </span>
              </label>
              {option.key === "holiday" && selected && holidayExtra && <div data-testid="cancellation-kind-holiday-extra" className="px-3 pb-3 pl-[2.375rem]">{holidayExtra}</div>}
            </div>
          );
        })}
      </div>
      {holidayLine === undefined && !holidayTeacherInside && <p data-testid="cancellation-kind-teacher" className="text-xs text-slate-700">{CANCELLATION_TEACHER_LINE}</p>}
    </fieldset>
  );
}
