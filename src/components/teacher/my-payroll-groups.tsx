"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { formatMoney } from "@/lib/payments";
import { lessonsText } from "@/lib/my-payroll";
import { attendancePercent, extraText, groupTitle, lessonStamp, newestFirst, unitLine, type ProfileGroup, type ProfileLesson } from "@/lib/my-payroll-profile";
import { Chip } from "@/components/ui/chip";
import { HelpHint } from "@/components/ui/help-hint";

/** The columns of a lesson row from a tablet up; on a phone the row is a card: the day and the sum, under them «были … · в расчёте …». */
const ROW_COLS = "grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,2fr)_auto] md:items-center md:gap-x-4";

/**
 * «По группам» of the profile: one row per group (a button: the name, «6 уроков · посещаемость 93 %», the sum), several groups are folded, ONE group is open at once (nothing to press for one lesson).
 * Open: the unit of the calculation and the lessons - «Урок · Были · В расчёте · Сумма» (the sum of a lesson is the server's number; the lessons of a group add up to the sum of its row).
 */
export function MyPayrollGroups({ groups, ruleText }: { groups: ProfileGroup[]; ruleText: string }) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  return (
    <section aria-labelledby="my-groups-title" data-testid="my-groups" className="space-y-2">
      <h2 id="my-groups-title" className="text-base font-semibold text-slate-900">По группам</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {groups.map((group, index) => {
          const key = `${index}|${group.name}`;
          const open = toggled[key] ?? groups.length === 1;
          return <GroupRow key={key} group={group} ruleText={ruleText} open={open} onToggle={() => setToggled((all) => ({ ...all, [key]: !open }))} />;
        })}
      </ul>
    </section>
  );
}

function GroupRow({ group, ruleText, open, onToggle }: { group: ProfileGroup; ruleText: string; open: boolean; onToggle: () => void }) {
  const panel = useId();
  const percent = attendancePercent(group);
  const unit = unitLine(group.unit, formatMoney);
  return (
    <li data-testid="my-group" data-open={open ? "true" : "false"}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} data-testid="my-group-toggle" className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">
            <span className="min-w-0 break-words">{groupTitle(group)}</span>
            {group.substitution && <Chip size="sm" tone="neutral">замена</Chip>}
          </span>
          <span className="block text-xs leading-5 text-slate-600">{lessonsText(group.lessonsCount)}{percent !== null ? ` · посещаемость ${percent} %` : ""}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-semibold tabular-nums text-slate-900" data-testid="my-group-total">
          {formatMoney(group.total)}
          {open ? <ChevronUp className="h-4 w-4 text-slate-500" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden="true" />}
        </span>
      </button>
      {open && (
        <div id={panel} className="border-t border-slate-100 bg-slate-50/60 pb-1">
          {unit && (
            <p className="flex items-center gap-1 px-4 pt-3 text-xs leading-5 text-slate-600">
              <span data-testid="my-group-unit">{unit}</span>
              {ruleText && <span className="md:hidden"><HelpHint text={ruleText} testId="my-rule-hint-phone" /></span>}
            </p>
          )}
          {!unit && ruleText && <p className="flex px-4 pt-3 md:hidden"><HelpHint text={ruleText} testId="my-rule-hint-phone" /></p>}
          <div className={`hidden ${ROW_COLS} border-b border-slate-100 pb-2 pt-3 text-xs font-semibold text-slate-600 md:grid`}>
            <span>Урок</span>
            <span>Были</span>
            <span className="flex items-center gap-1">В расчёте {ruleText && <HelpHint text={ruleText} testId="my-rule-hint" />}</span>
            <span className="text-right">Сумма, сум</span>
          </div>
          <ul className="divide-y divide-slate-100">
            {newestFirst(group.lessons).map((lesson) => <LessonRow key={`${lesson.date}|${lesson.lessonId}`} lesson={lesson} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

function LessonRow({ lesson }: { lesson: ProfileLesson }) {
  const extra = extraText(lesson.extra);
  return (
    <li className={`grid ${ROW_COLS} py-3`} data-testid="my-lesson-row" data-date={lesson.date}>
      <span className="text-sm tabular-nums text-slate-900" data-testid="my-lesson-stamp">{lessonStamp(lesson.date, lesson.start)}</span>
      <span className="col-span-2 flex flex-wrap items-baseline gap-x-1 text-xs leading-5 text-slate-600 md:contents md:text-sm md:text-slate-800">
        <span data-testid="my-lesson-present"><span className="md:hidden">были </span>{lesson.present} из {lesson.roster}</span>
        <span className="md:hidden" aria-hidden="true">·</span>
        <span className="flex flex-wrap items-baseline gap-x-1 md:flex-nowrap md:gap-2">
          <span><span className="md:hidden">в расчёте </span><span data-testid="my-lesson-counted">{lesson.counted}</span></span>
          {extra && (
            <>
              <span className="md:hidden" aria-hidden="true">·</span>
              <span className="text-xs text-slate-600" data-testid="my-lesson-extra">{extra}</span>
            </>
          )}
        </span>
      </span>
      <span className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-900 md:col-start-4" data-testid="my-lesson-amount">{lesson.amount === null ? "—" : formatMoney(lesson.amount)}</span>
    </li>
  );
}
