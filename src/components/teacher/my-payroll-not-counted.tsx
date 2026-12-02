"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { formatDayMonthRu } from "@/lib/business-time";
import { lessonKey } from "@/lib/lesson-remarks-view";
import type { ProfileRemark } from "@/lib/lesson-remarks";
import { groupTitle, lessonStamp, newestFirst, type NotCountedLesson } from "@/lib/my-payroll-profile";
import { RemarkTrace } from "./my-payroll-remarks";

/** The id the link «не вошли N ↓» of the summary leads to. */
export const NOT_COUNTED_ID = "my-not-counted";

/** More rows than this: the first ones and a quiet «Показать все (N)» (a long month is not a feed). */
export const NOT_COUNTED_SHOWN = 5;

/** The journal of the group on the day of the lesson: the place where the teacher marks it (the server decides whether he still can - `can_mark`; its refusal is shown there in its own words). */
export const journalHref = (item: Pick<NotCountedLesson, "groupId" | "date" | "lessonId">): string =>
  `/teacher/groups/${encodeURIComponent(item.groupId)}?tab=attendance&month=${item.date.slice(0, 7)}&lesson=${encodeURIComponent(item.lessonId)}&date=${item.date}`;

/** The name of the link for a screen reader: tells the lessons of one day apart («Отметить урок: Математика 7, 20.11 17:00»). */
const markLabel = (item: NotCountedLesson): string =>
  `Отметить урок: ${[item.groupName && groupTitle({ name: item.groupName, kind: item.kind, kindLabel: item.kindLabel }), [formatDayMonthRu(item.date), item.start].filter(Boolean).join(" ")].filter(Boolean).join(", ")}`;

/**
 * «Не вошли в зарплату · N»: every lesson of the month that is mine by the schedule (or that I held) and is not in the sum, with the reason in TWO lines - the server's `reason_text` and `next_text`
 * («ждёт подтверждения центра», «отметку ставит администратор»).  The name of the group is told as the block of groups tells it (`groupTitle`: «Индивидуально: Азизов»).  The screen knows no list of reasons: the codes are not read for words; `can_mark` gives the link «Отметить» to the journal of the day.
 * No row - no block.
 */
export function MyPayrollNotCounted({ items, remarks }: { items: NotCountedLesson[]; remarks: ReadonlyMap<string, ProfileRemark[]> }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const sorted = newestFirst(items);
  const folded = items.length > NOT_COUNTED_SHOWN;
  const shown = folded && !all ? sorted.slice(0, NOT_COUNTED_SHOWN) : sorted;
  return (
    <section aria-labelledby="my-not-counted-title" id={NOT_COUNTED_ID} data-testid="my-not-counted" className="scroll-mt-4 space-y-2">
      <h2 id="my-not-counted-title" tabIndex={-1} className="text-base font-semibold text-slate-900 outline-none">Не вошли в зарплату · {items.length}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {shown.map((item) => (
          <li key={`${item.groupId}|${item.date}|${item.lessonId}`} data-testid="my-not-counted-row" data-reason={item.reasonCode} className="grid gap-1 px-4 py-3 md:grid-cols-2 md:gap-x-4">
            <div className="min-w-0">
              <p className="text-sm tabular-nums text-slate-900">{lessonStamp(item.date, item.start)}</p>
              {item.groupName && <p className="break-words text-xs leading-5 text-slate-600">{groupTitle({ name: item.groupName, kind: item.kind, kindLabel: item.kindLabel })}</p>}
            </div>
            <div className="min-w-0 md:text-right">
              <p className="text-sm font-medium text-slate-900" data-testid="my-not-counted-reason">{item.reasonText}</p>
              {(item.nextText || item.canMark) && (
                <p className="flex flex-wrap items-center gap-x-3 text-xs leading-5 text-slate-600 md:justify-end">
                  {item.nextText && <span data-testid="my-not-counted-next">{item.nextText}</span>}
                  {item.canMark && <Link href={journalHref(item)} aria-label={markLabel(item)} data-testid="my-not-counted-mark" className="-mx-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 md:mx-0 md:min-h-0 md:px-0">Отметить</Link>}
                </p>
              )}
              {/* step 2: the trace of the remark of this lesson - the third quiet line */}
              {(remarks.get(lessonKey(item.groupId, item.date, item.lessonId)) ?? []).map((remark) => <RemarkTrace key={remark.id} remark={remark} />)}
            </div>
          </li>
        ))}
      </ul>
      {folded && (
        <Button type="button" variant="ghost" size="sm" onClick={() => setAll((open) => !open)} aria-expanded={all} data-testid="my-not-counted-toggle" className="-mx-2 max-md:min-h-11">
          {all ? "Свернуть" : `Показать все (${items.length})`}
        </Button>
      )}
    </section>
  );
}
