"use client";

import type { Ref } from "react";
import { orgApi } from "@/lib/api";
import { LESSONS_START_CHANGED, lessonsStartLanded, type LessonsStart, type LessonsStartChoice } from "@/lib/lessons-start";
import { START_DAY_SAVED_TEXT, START_DAY_UNKNOWN_TEXT, StartDayWindow, type StartDaySaved } from "@/components/money/start-day-window";

/** The answer «Ответьте, занималась ли группа» stands under the question (the button is open: the reason is where the eye is, A1e). */
export const LESSONS_START_ASK_REQUIRED = "Ответьте, занималась ли группа";

export type LessonsStartSaved = StartDaySaved;

type Choice = LessonsStartChoice;

/** The write that did not answer: the window does not know whether it was written (ALGO-95 п.5). */
export const LESSONS_START_UNKNOWN_TEXT = START_DAY_UNKNOWN_TEXT;
export const LESSONS_START_SAVED_TEXT = START_DAY_SAVED_TEXT;

/** The two tiles of the question (the same look as «Как добавить занятие»): no tile is chosen until the person chooses; the system does not guess. */
function QuestionTiles({ askText, choice, onChoose, invalid, tileRef }: { askText: string; choice: Choice | null; onChoose: (choice: Choice) => void; invalid: boolean; tileRef: Ref<HTMLButtonElement> }) {
  const tile = (value: Choice, title: string, ref?: Ref<HTMLButtonElement>) => (
    <button
      ref={ref}
      type="button"
      aria-pressed={choice === value}
      data-testid={`lessons-start-${value}`}
      onClick={() => onChoose(value)}
      className={`flex min-h-[3.25rem] items-center justify-center rounded-xl border px-3 py-2 text-center text-xs font-bold transition-colors max-md:min-h-11 ${
        choice === value ? "border-primary-500 bg-primary-50 text-primary-800 ring-1 ring-primary-200" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
      }`}
    >
      {title}
    </button>
  );
  return (
    <fieldset aria-describedby={invalid ? "lessons-start-ask-why" : undefined}>
      <legend className="mb-1.5 block text-xs font-semibold text-slate-700" data-testid="lessons-start-ask">{askText}</legend>
      <div className="grid grid-cols-2 gap-2">
        {tile("yes", "Да, занималась", tileRef)}
        {tile("no", "Нет")}
      </div>
      {invalid && <p id="lessons-start-ask-why" role="alert" data-testid="lessons-start-ask-why" className="mt-1.5 text-xs font-medium text-rose-700">{LESSONS_START_ASK_REQUIRED}</p>}
    </fieldset>
  );
}

/**
 * «Начало занятий» (ALGO-95): the day the lessons of a group are counted from.  Two looks of one window:
 *  - WITH the question (`state.question`): «Группа занималась до 15.01?» - two tiles, no answer chosen; «Да» puts `suggested` into «Считать уроки с»; the answer goes to the server as `answer` (yes / no) beside the day;
 *  - WITHOUT it («Изменить»): the field and what the date changes (`answer` null).
 * The window itself is `StartDayWindow` (the same one as «Исправить „Оплату с“»): before saving the server is asked (`dry_run`): the day it took, the lessons that
 * appear or leave the journal, the money «было → станет» and the debt of money already handed out.  «Сохранить» stays shut while the answer is not here, failed or refused (spec 85): the window writes only what the person
 * saw worked out.  «Да» with a day that is not earlier than the start that already is cannot be saved (the reason stands over the button); a write that did not answer is read back before anything is said (`lessonsStartLanded`).
 */
export function LessonsStartDialog({ open, groupId, groupName, state, canOpenLink, onClose, onSaved, onChanged }: {
  open: boolean;
  groupId: string;
  groupName: string;
  /** The start as the card read it: `date` is the `expected` of the write. */
  state: LessonsStart;
  /** The role has the page of the payroll (the owner): the link of a refusal («Открыть ведомость») is shown to him only. */
  canOpenLink: boolean;
  onClose: () => void;
  onSaved: (saved: LessonsStartSaved) => void;
  /** 409 `LESSONS_START_CHANGED`: the start is not the one the person saw - the card reads it again (the window waits for that once and asks again). */
  onChanged: () => Promise<LessonsStart | null | void> | void;
}) {
  const question = state.question && state.question.askText && state.question.suggested ? { askText: state.question.askText, suggested: state.question.suggested } : null;
  return (
    <StartDayWindow<LessonsStart>
      open={open}
      scopeKey={groupId}
      title="Начало занятий"
      description={`Группа «${groupName}»`}
      dateLabel="Считать уроки с"
      prefix="lessons-start"
      expected={state.date}
      noopText="Начало занятий не изменилось"
      codes={{ changed: LESSONS_START_CHANGED, prefix: "LESSONS_START_" }}
      question={question}
      carriesAnswer
      renderQuestion={({ choice, choose, invalid, tileRef }) => (question ? <QuestionTiles askText={question.askText} choice={choice} onChoose={choose} invalid={invalid} tileRef={tileRef} /> : null)}
      canOpenLink={canOpenLink}
      send={(body, options) => orgApi.setLessonsStart(groupId, body, options)}
      readBack={() => orgApi.lessonsStart(groupId)}
      landed={lessonsStartLanded}
      dayOf={(read) => read.date}
      onClose={onClose}
      onSaved={onSaved}
      onChanged={onChanged}
    />
  );
}
