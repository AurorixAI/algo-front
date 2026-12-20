"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { orgApi } from "@/lib/api";
import { groupsBaseOf } from "@/lib/one-off";
import { useAuthStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { canAnswerQuestion, type LessonsStart, type LessonsStartOpen } from "@/lib/lessons-start";

/**
 * ALGO-95: the line «Уроки считаются с …» under the title of «Расписание группы».  Three looks of ONE place:
 *  - the question waits (yellow): the sentence of the server and «Ответить» - for a role that can answer; a role without the right reads the same sentence in a BLUE plate without a button («… укажет владелец») - it is not his to do;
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
          variant={canAnswer ? "warning" : "info"}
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

/** How many group names stand in the line of «Оплаты»; the rest is «и ещё N». */
export const LESSONS_START_OPEN_SHOWN = 3;

/**
 * ALGO-95 п.5.2: the quiet yellow line over the list of «Оплаты» (the owner and an administrator with the money right): the sentence of the server («Не указано начало занятий: 3 группы. Суммы могут измениться»)
 * and the groups as links to their schedule (the tab where the question is answered); more than three - «и ещё N».  Nothing without the field or at zero.
 */
export function LessonsStartOpenLine({ open, groupsBasePath }: { open: LessonsStartOpen | null; groupsBasePath: string }) {
  if (!open) return null;
  const shown = open.groups.slice(0, LESSONS_START_OPEN_SHOWN);
  const more = open.count - shown.length;
  return (
    <Notice variant="warning" compact testId="lessons-start-open" className="mt-1">
      <span data-testid="lessons-start-open-text">{open.text}</span>
      {shown.length > 0 && (
        <span className="mt-0.5 block" data-testid="lessons-start-open-groups">
          {shown.map((group, index) => (
            <span key={group.id}>
              {index > 0 && ", "}
              <Link href={`${groupsBasePath}/${encodeURIComponent(group.id)}?tab=schedule`} data-testid="lessons-start-open-group" className="font-medium underline">{group.name}</Link>
            </span>
          ))}
          {more > 0 && <span data-testid="lessons-start-open-more"> и ещё {more}</span>}
        </span>
      )}
    </Notice>
  );
}

/** ALGO-95 п.5.3: the words over the sum of a refund when the group has no start of the lessons yet (the server's sentence is not used: this one is ours, the fact is the server's `question`). */
export const LESSONS_START_REFUND_WARNING = "Начало занятий группы не указано: сумма к возврату может измениться";
export const LESSONS_START_REFUND_LINK = "Ответить";

/**
 * ALGO-95 п.5.3: in «Вернуть деньги». Reads `lessonsStart(groupId)` when the window opens; a question that this person may answer (`canEdit`) - the warning and «Ответить» (the group, its schedule).
 * A failed read, no route, no question: nothing at all - the refund is never held back and never waits for this line.
 */
export function LessonsStartRefundWarning({ groupId }: { groupId: string | null | undefined }) {
  const { user } = useAuthStore();
  const [state, setState] = useState<LessonsStart | null>(null);
  useEffect(() => {
    setState(null);
    if (!groupId) return undefined;
    let current = true;
    orgApi.lessonsStart(groupId).then((read) => { if (current) setState(read); }).catch(() => { if (current) setState(null); });
    return () => { current = false; };
  }, [groupId]);
  const base = groupsBaseOf(user?.org_role);
  if (!groupId || !state || !state.question || !state.canEdit || !base) return null;
  return (
    <Notice
      variant="warning"
      compact
      testId="lessons-start-refund-warning"
      action={<Link href={`${base}/${encodeURIComponent(groupId)}?tab=schedule`} data-testid="lessons-start-refund-link" className="inline-flex min-h-10 items-center justify-center rounded-control px-3 text-xs font-semibold text-primary-700 hover:underline">{LESSONS_START_REFUND_LINK}</Link>}
    >
      {LESSONS_START_REFUND_WARNING}
    </Notice>
  );
}
