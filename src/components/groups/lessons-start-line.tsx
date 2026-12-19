"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { canAnswerQuestion, type LessonsStart } from "@/lib/lessons-start";

/**
 * ALGO-95: the line «Уроки считаются с …» under the title of «Расписание группы».  Three looks of ONE place:
 *  - the question waits (yellow): the sentence of the server and «Ответить» - for a role that can answer; without the right the same sentence without a button («… укажет владелец»);
 *  - answered (a quiet line): «Уроки считаются с 11.01.2027 · Изменить · указал Валиев Р., 14.01» - «Изменить» only for a role that can edit;
 * Nothing at all while the answer is not read (`state` null): the schedule below does not wait for it.  Every word is the server's.
 */
export function LessonsStartLine({ state, archived = false, onOpen }: { state: LessonsStart | null; archived?: boolean; onOpen: () => void }) {
  if (!state) return null;
  if (state.question) {
    const canAnswer = canAnswerQuestion(state) && !archived;
    return (
      <div className="mt-3" data-testid="lessons-start-line" data-kind="question">
        <Notice
          variant="warning"
          compact
          testId="lessons-start-question"
          action={canAnswer ? <Button type="button" variant="secondary" size="sm" onClick={onOpen} data-testid="lessons-start-answer">Ответить</Button> : undefined}
        >
          {state.question.cardText}
        </Notice>
      </div>
    );
  }
  const canEdit = state.canEdit && !archived;
  return (
    <p className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-slate-600" data-testid="lessons-start-line" data-kind="quiet">
      <span data-testid="lessons-start-text">{state.lineText}</span>
      {canEdit && <button type="button" onClick={onOpen} data-testid="lessons-start-edit" className="rounded font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 max-md:min-h-11 max-md:px-1">Изменить</button>}
      {state.setText && <span className="text-slate-500" data-testid="lessons-start-set">{state.setText}</span>}
    </p>
  );
}
