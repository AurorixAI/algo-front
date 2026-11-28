"use client";

import Link from "next/link";
import { ChevronRight, MessageSquare, AlertTriangle, UserCheck } from "lucide-react";
import { Chip } from "@/components/ui/chip";
import { TAP_ZONE } from "@/lib/tap-zone";
import { Hint } from "@/components/ui/hint";
import type { ChipTone } from "@/lib/chip-tone";
import { LESSON_DELETED_TEXT, deadlineOf, lessonLabel, lessonWhen, suggestedLine, type DeadlineTone } from "@/lib/substitutions";
import { lastActivityLabel, originBadge, outcomeOf, peopleOf, reasonShort, systemReasonOf, type Audience } from "@/lib/substitution-outcome";
import type { SubstitutionItem } from "@/lib/substitution-types";
import { teacherWordsOf } from "@/lib/lesson-rules";
import { ReasonWords } from "@/components/substitutions/reason-words";

/** The cells of a row of «Замены» (#157): the lesson, who -> whom, the reason, the result, when, «Подробнее».  The same cells for the wide table and for the card of a phone. */

/**
 * The lesson: «пн, 26.10 · 10:00–11:30» and the group under it, ONE link to the lesson (the journal of the group on that day).  A lesson that is not in
 * the schedule any more is plain text with the words «урок удалён из расписания» - a link to a lesson that is not there leads nowhere.
 */
export function LessonCell({ item, href }: { item: SubstitutionItem; href: string | null }) {
  const gone = item.lesson.exists === false;
  const body = (
    <>
      <span className="block text-sm font-semibold leading-5 text-slate-900">{lessonWhen(item.lesson.date, item.lesson.startTime, item.lesson.endTime)}</span>
      <span className="block break-words text-xs text-slate-600">{item.group.name}</span>
    </>
  );
  if (gone || !href || !item.lesson.lessonId) {
    return (
      <div data-testid="substitution-lesson-plain" className="min-w-0 text-left">
        {body}
        {gone && <span className="block text-xs text-slate-500">{LESSON_DELETED_TEXT}</span>}
      </div>
    );
  }
  return (
    <Link href={href} data-testid="substitution-lesson-link" aria-label={`Открыть урок: ${lessonLabel(item)}`} data-touch-zone="" className={`block min-w-0 rounded-md text-left ${TAP_ZONE} hover:[&>span:first-child]:text-primary-700 hover:[&>span:first-child]:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500`}>
      {body}
    </Link>
  );
}

/** The quiet badge «без запроса» / «открыт заново» (a gray frame, no colour). */
export function OriginBadge({ item }: { item: SubstitutionItem }) {
  const text = originBadge(item);
  return text ? <span data-testid="origin-badge" className="inline-block rounded-md border border-slate-200 px-1.5 py-px text-[11px] font-medium leading-4 text-slate-500">{text}</span> : null;
}

/** «Кто → кто» (`withOrigin={false}` on the tab «Ждут»: the plate of the reason says how a reopened record came to be, the badge would only make the row taller): the teacher, and under him «→ Петров Б.» or «→ чт, 29.10, 16:00».  Left-aligned, long names wrap. */
export function PeopleCell({ item, withOrigin = true }: { item: SubstitutionItem; withOrigin?: boolean }) {
  const { teacher, to } = peopleOf(item);
  return (
    <div className="min-w-0 space-y-0.5 text-left">
      {/* the quiet badge sits on the line of the name: it must not make the row taller (#159 U2) */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
        <p className="break-words text-sm font-medium text-slate-800">{teacher}</p>
        {withOrigin && <OriginBadge item={item} />}
      </div>
      {to && <p data-testid="people-to" className="break-words text-sm text-slate-700"><span aria-hidden>→ </span>{to}</p>}
    </div>
  );
}

export const COMMENT_HINT = "Есть комментарий";

/** A small mark with a tooltip (works on a tap): the ONE look of every note of a row - a comment, the explanation of the system, the colleague that was suggested. */
function NoteMark({ text, icon: Icon, tone = "grey", testId }: { text: string; icon: typeof MessageSquare; tone?: "grey" | "amber"; testId: string }) {
  return (
    <Hint text={text} className={`inline-flex ${tone === "amber" ? "text-amber-600 hover:text-amber-700" : "text-slate-500 hover:text-slate-600"}`} width={260}>
      <Icon data-testid={testId} className="h-4 w-4" aria-label={text} />
    </Hint>
  );
}

/**
 * The reason: ALWAYS a plate and, when there is more to know, a mark - never a line of text, so every row is the same height (#159 U2).
 *  - a request of a teacher: the plate «Болезнь» / «Личное» / «Другое»; the comment is a mark «Есть комментарий» (the text is in «Подробнее» and in the window of the decision);
 *  - a record the system opened again: the plate «Замена выбыла» / «Выходной отменён» / «Нужно решение»; the server's sentence is the tooltip of the mark and a line of the panel;
 *  - the colleague the teacher suggested (the tab «Ждут»): a mark «Предложил: …», or - when he does not lead any more - an amber warning with those words.
 * A record without a request (a move, an assignment) has no reason at all.
 */
/** Has the row a reason to show (the cell would not be empty)?  A column that is empty in every row is not drawn (UX pack №16). */
export function hasReason(item: SubstitutionItem): boolean {
  return Boolean(systemReasonOf(item)?.label ?? reasonShort(item) ?? teacherWordsOf(item));
}

export function ReasonCell({ item, withComment = false }: { item: SubstitutionItem; withComment?: boolean }) {
  const system = systemReasonOf(item);
  const label = system?.label ?? reasonShort(item);
  const comment = (item.comment ?? "").trim();
  const suggested = withComment && !system ? suggestedLine(item) : null;
  const inactive = item.suggestedTeacher?.active === false;
  // LESSON-RULES: «Урока не было» of a teacher - his own words, not a chip (the chips are the reasons of requests)
  const words = !label ? teacherWordsOf(item) : null;
  if (words) return <ReasonWords text={words} />;
  if (!label) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-left">
      <Chip tone="neutral" testId="reason-chip" className="whitespace-nowrap">{label}</Chip>
      {system && system.text && <NoteMark text={system.text} icon={MessageSquare} testId="comment-mark" />}
      {!system && withComment && comment && <NoteMark text={COMMENT_HINT} icon={MessageSquare} testId="comment-mark" />}
      {suggested && <NoteMark text={suggested} icon={inactive ? AlertTriangle : UserCheck} tone={inactive ? "amber" : "grey"} testId="suggested-mark" />}
    </div>
  );
}

const DEADLINE_CHIP_TONE: Record<Exclude<DeadlineTone, "past">, ChipTone> = { calm: "neutral", soon: "warn", now: "danger" };

/**
 * «Срок» of a waiting request (#159 U1): the same words and colours in the table, in the card of a phone and in the window of the decision (the text comes from `deadlineOf`).
 * A calm light chip by the time that is left; a lesson that is over is plain grey text with the day the request closes by itself.  One line, never a solid fill.
 */
export function DeadlineBadge({ item }: { item: SubstitutionItem }) {
  const deadline = deadlineOf(item);
  if (!deadline) return null;
  if (deadline.tone === "past") return <span data-testid="deadline" data-tone="past" className="text-xs font-medium text-slate-500">{deadline.text}</span>;
  return <Chip tone={DEADLINE_CHIP_TONE[deadline.tone]} testId="deadline" className="whitespace-nowrap"><span data-tone={deadline.tone}>{deadline.text}</span></Chip>;
}

/** The result of the row: ONE chip (see `outcomeOf`). */
export function OutcomeChip({ item, audience = "manager" }: { item: SubstitutionItem; audience?: Audience }) {
  const outcome = outcomeOf(item, audience);
  return <Chip tone={outcome.tone} testId="outcome-chip">{outcome.text}</Chip>;
}

/** LESSON-TAILS Э5: under (a phone: next to) the chip «Вид отмены изменён» - WHAT changed into what, as the server said it («по вине центра → праздник»); nothing without the phrase. */
export function KindChangeLine({ item }: { item: SubstitutionItem }) {
  if (!item.kindChange) return null;
  return <p data-testid="kind-change" className="min-w-0 break-words text-xs text-slate-500 xl:mt-0.5">{item.kindChange}</p>;
}

/** «Когда»: the moment of the last event of the row, grey, one line. */
export function WhenCell({ item }: { item: SubstitutionItem }) {
  return <span data-testid="when-cell" className="whitespace-nowrap text-xs text-slate-500">{lastActivityLabel(item)}</span>;
}

/** «›» - «Подробнее»: opens the panel of the row.  A zone of 40 x 40, named by the lesson (fifty rows must not read alike). */
export function DetailsButton({ item, onOpen }: { item: SubstitutionItem; onOpen: (item: SubstitutionItem) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(item)}
      aria-haspopup="dialog"
      aria-label={`Подробнее: ${lessonLabel(item)}`}
      data-testid="substitution-details"
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
    >
      <ChevronRight className="h-5 w-5" aria-hidden />
    </button>
  );
}
