"use client";

import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { formatMoney } from "@/lib/payments";
import { NBSP, moneyUnitTail } from "@/lib/money-format";
import { lessonsText } from "@/lib/my-payroll";
import { lessonKey } from "@/lib/lesson-remarks-view";
import type { ProfileRemark } from "@/lib/lesson-remarks";
import { attendancePercent, extraText, groupTitle, lessonStamp, newestFirst, unitLine, type ProfileGroup, type ProfileLesson } from "@/lib/my-payroll-profile";
import { Chip } from "@/components/ui/chip";
import { HelpHint } from "@/components/ui/help-hint";
import { RemarkTrace } from "./my-payroll-remarks";

/**
 * The columns of a lesson row from a tablet up; on a phone the row is a card: the day and the sum, under them «были … · в расчёте …».  The sum column is of a fixed width (the header and the rows share their columns: «Были» stands over «8 из 9»).  The LAST column (1 rem) is empty: it is the column of the chevron of the
 * group row, so the sum of a group and the sums of its lessons end on ONE vertical.  The gap between the columns is the gap between the sum and the chevron of the group row (`GROUP_GAP`).
 */
const ROW_COLS = "grid-cols-[minmax(0,1fr)_auto_1rem] gap-x-3 gap-y-0.5 px-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,2fr)_6rem_1rem] md:items-center md:gap-x-4";
const GROUP_GAP = "gap-3 md:gap-4";

/**
 * «По группам» of the profile: one row per group (a button: the name, «6 уроков · посещаемость 93 %», the sum), several groups are folded, ONE group is open at once (nothing to press for one lesson).
 * Open: the unit of the calculation and the lessons - «Урок · Были · В расчёте · Сумма» (the sum of a lesson is the server's number; the lessons of a group add up to the sum of its row).
 */
export function MyPayrollGroups({ groups, ruleText, remarks }: { groups: ProfileGroup[]; ruleText: string; remarks: ReadonlyMap<string, ProfileRemark[]> }) {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  return (
    <section aria-labelledby="my-groups-title" data-testid="my-groups" className="space-y-2">
      <h2 id="my-groups-title" className="text-base font-semibold text-slate-900">По группам</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {groups.map((group, index) => {
          const key = `${index}|${group.name}`;
          const open = toggled[key] ?? groups.length === 1;
          return <GroupRow key={key} group={group} ruleText={ruleText} remarks={remarks} open={open} onToggle={() => setToggled((all) => ({ ...all, [key]: !open }))} />;
        })}
      </ul>
    </section>
  );
}

function GroupRow({ group, ruleText, remarks, open, onToggle }: { group: ProfileGroup; ruleText: string; remarks: ReadonlyMap<string, ProfileRemark[]>; open: boolean; onToggle: () => void }) {
  const panel = useId();
  const percent = attendancePercent(group);
  const unit = unitLine(group.unit, formatMoney);
  const hintText = group.unit?.hint || ruleText;
  const title = groupTitle(group);
  return (
    <li data-testid="my-group" data-open={open ? "true" : "false"}>
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={panel} data-testid="my-group-toggle" className={`flex min-h-[56px] w-full items-start ${GROUP_GAP} px-4 py-3 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none`}>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2 text-sm font-semibold leading-5 text-slate-900">
            {/* a long name is two lines at most (the whole of it is the hint); the sum and the chevron stand at its FIRST line */}
            <span className="line-clamp-2 min-w-0 break-words" title={title} data-testid="my-group-name">{title}</span>
            {group.substitution && <Chip size="sm" tone="neutral" className="shrink-0">замена</Chip>}
          </span>
          <span className="block text-xs leading-5 text-slate-600">{lessonsText(group.lessonsCount)}{percent !== null ? ` · посещаемость ${percent} %` : ""}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap text-sm font-semibold leading-5 tabular-nums text-slate-900" data-testid="my-group-total">{formatMoney(group.total)}</span>
        <span className="mt-0.5 flex h-4 w-4 shrink-0" data-testid="my-group-chevron" aria-hidden="true">
          {open ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
        </span>
      </button>
      {open && (
        <div id={panel} className="border-t border-slate-100 bg-slate-50/60 pb-1">
          {unit && (
            <p className="flex items-center gap-1 px-4 pt-3 text-xs leading-5 text-slate-600">
              <span data-testid="my-group-unit">{unit}</span>
              {hintText && <span className="md:hidden"><HelpHint text={hintText} testId="my-rule-hint-phone" /></span>}
            </p>
          )}
          {!unit && hintText && <p className="flex px-4 pt-3 md:hidden"><HelpHint text={hintText} testId="my-rule-hint-phone" /></p>}
          <div className={`hidden ${ROW_COLS} border-b border-slate-100 pb-2 pt-3 text-xs font-semibold text-slate-600 md:grid`}>
            <span>Урок</span>
            <span>Были</span>
            <span className="flex items-center gap-1">В расчёте {hintText && <HelpHint text={hintText} testId="my-rule-hint" />}</span>
            <span className="text-right">Сумма, сум</span>
            <span aria-hidden="true" />
          </div>
          <ul className="divide-y divide-slate-100">
            {newestFirst(group.lessons).map((lesson) => <LessonRow key={`${lesson.date}|${lesson.lessonId}`} lesson={lesson} remarks={remarks.get(lessonKey(group.groupId, lesson.date, lesson.lessonId)) ?? []} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

/** The number of a sum without its unit: «150 000» (the unit is in the header of the column from a tablet up). */
const withoutUnit = (text: string): string => text.replace(moneyUnitTail("\\s*"), "");

/**
 * A lesson row.  From a tablet up: the columns of the table (the unit «сум» is in the header, the cells are numbers).  On a phone: «были 9 из 9»; «в расчёте …» and the reasons only when there is something to say -
 * the number differs from «были» or there is a reason (a quiet row does not say the same number twice).
 */
function LessonRow({ lesson, remarks }: { lesson: ProfileLesson; remarks: ProfileRemark[] }) {
  const extra = extraText(lesson.extra);
  const quiet = lesson.counted === lesson.present && !extra;
  const amount = lesson.amount === null ? null : withoutUnit(formatMoney(lesson.amount));
  return (
    <li className={`grid ${ROW_COLS} py-3`} data-testid="my-lesson-row" data-date={lesson.date}>
      <span className="text-sm tabular-nums text-slate-900" data-testid="my-lesson-stamp">{lessonStamp(lesson.date, lesson.start)}</span>
      <span className="col-span-3 flex flex-wrap items-baseline gap-x-1 text-xs leading-5 text-slate-600 md:contents md:text-sm md:text-slate-800">
        <span data-testid="my-lesson-present"><span className="md:hidden">были </span>{lesson.present} из {lesson.roster}</span>
        <span className={quiet ? "hidden" : "md:hidden"} aria-hidden="true">·</span>
        <span className={`flex flex-wrap items-baseline gap-x-1 md:flex-nowrap md:gap-2${quiet ? " max-md:hidden" : ""}`}>
          <span><span className="md:hidden">в расчёте </span><span data-testid="my-lesson-counted">{lesson.counted}</span></span>
          {extra && (
            <>
              <span className="md:hidden" aria-hidden="true">·</span>
              <span className="text-xs text-slate-600" data-testid="my-lesson-extra">{extra}</span>
            </>
          )}
        </span>
      </span>
      <span className="col-start-2 row-start-1 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-900 md:col-start-4" data-testid="my-lesson-amount">
        {amount === null ? "—" : <>{amount}<span className="md:hidden">{NBSP}сум</span></>}
      </span>
      <span className="col-start-3 row-start-1 md:col-start-5" aria-hidden="true" />
      {/* step 2: the trace of the remark of the teacher about this lesson - quiet, under «в расчёте» (a phone: under the row) */}
      {remarks.length > 0 && (
        <div className="col-span-3 space-y-0.5 md:col-span-1 md:col-start-3" data-testid="my-lesson-remarks">
          {remarks.map((remark) => <RemarkTrace key={remark.id} remark={remark} />)}
        </div>
      )}
    </li>
  );
}
