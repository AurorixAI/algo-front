"use client";

import { Notice } from "@/components/ui/notice";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { candidateExactLine, candidateMeta, phoneSharedLine, type StudentMatchView } from "@/lib/student-match";

/** `same`: «Да, это он» is chosen (a choice, not an action: the main button of the page turns into «Открыть карточку ученика»). */
export type MatchChoice = "none" | "same" | "other" | "forced";

export const MATCH_CARD_NOTE = "Введённые данные не сохранятся";

/**
 * «Новый ученик»: the block over the button «Создать и получить ссылку» (mock r1a, r1b, r1b2, r1c).  It only shows the answer of the server and takes the choice of the person:
 *  - name matches, the phone does not confirm: «Это один и тот же ученик?» (a radio is a choice: «да» turns the main button of the page into «Открыть карточку ученика», «нет» into «Создать и получить ссылку»);
 *  - name and phone match: «Такой ученик уже есть» with «Открыть карточку»; «Всё равно создать нового» folds the block to one line;
 *  - the phone of another student: a calm line, nothing is blocked.
 */
export function StudentMatchBlock({ view, choice, sameId = null, onChoice, onOpen }: {
  view: StudentMatchView;
  choice: MatchChoice;
  /** The candidate of «Да, это он» (several candidates: the one chosen). */
  sameId?: string | null;
  onChoice: (choice: MatchChoice, studentId?: string) => void;
  onOpen: (studentId: string) => void;
}) {
  const calm = phoneSharedLine(view.phoneShared);
  const calmLine = calm ? <p data-testid="student-match-phone-shared" role="status" className="text-xs leading-5 text-slate-600">{calm}</p> : null;
  if (view.kind === "none") return calmLine;

  if (view.kind === "exact") {
    if (choice === "forced") {
      return (
        <div className="space-y-3" data-testid="student-match">
          <Notice variant="neutral" compact testId="student-match-folded" action={
            <Button type="button" variant="ghost" size="sm" className="min-h-11 max-md:min-h-11" onClick={() => onChoice("none")}>Отменить</Button>
          }>
            Создаём нового ученика с тем же именем и телефоном
          </Notice>
          {calmLine}
        </div>
      );
    }
    const many = view.candidates.length > 1;
    return (
      <div className="space-y-3" data-testid="student-match">
        <Notice variant="info" testId="student-match-exact" title={many ? "Такие ученики уже есть" : "Такой ученик уже есть"}>
          <ul className="mt-1 space-y-3">
            {view.candidates.map((candidate) => (
              <li key={candidate.student_id} data-testid="student-match-candidate">
                <p className="[overflow-wrap:anywhere]">{many ? `${candidate.full_name} — ` : ""}{candidateExactLine(candidate)}</p>
                <Button type="button" size="md" className="mt-2 min-h-11 max-md:min-h-11 max-sm:w-full" onClick={() => onOpen(candidate.student_id)}>Открыть карточку</Button>
                <p className="mt-1 text-center text-xs leading-4 text-slate-600">введённые данные не сохранятся</p>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-center">
            <Button type="button" variant="ghost" size="md" className="min-h-11 max-md:min-h-11" onClick={() => onChoice("forced")}>Всё равно создать нового</Button>
          </div>
        </Notice>
        {calmLine}
      </div>
    );
  }

  const many = view.candidates.length > 1;
  return (
    <div className="space-y-3" data-testid="student-match">
      <Notice variant="info" testId="student-match-name" title={many ? `В центре уже есть ученики с таким именем: ${view.candidates.length}` : `В центре уже есть ${view.candidates[0].full_name}`}>
        {!many && <p className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{candidateMeta(view.candidates[0])}</p>}
        <p className="mt-2 font-semibold">Это один и тот же ученик?</p>
        <div role="radiogroup" aria-label="Это один и тот же ученик?" className="mt-2 space-y-2">
          {view.candidates.map((candidate) => (
            <RadioCard
              key={candidate.student_id}
              name="student-match"
              value={candidate.student_id}
              checked={choice === "same" && sameId === candidate.student_id}
              testId="student-match-same"
              onChange={() => onChoice("same", candidate.student_id)}
              hint={many ? `${candidateMeta(candidate)}. ${MATCH_CARD_NOTE}` : MATCH_CARD_NOTE}
            >
              {many ? `Да, это ${candidate.full_name} — откроем его карточку` : "Да, это он — откроем его карточку"}
            </RadioCard>
          ))}
          <RadioCard name="student-match" value="other" checked={choice === "other"} testId="student-match-other" onChange={() => onChoice("other")}>
            Нет, это другой ученик — создадим нового
          </RadioCard>
        </div>
      </Notice>
      {calmLine}
    </div>
  );
}
