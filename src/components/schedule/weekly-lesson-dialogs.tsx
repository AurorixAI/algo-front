"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { orgApi, type LessonEvent, type RecurringLessonEndImpact } from "@/lib/api";
import { focusFirstInvalid } from "@/lib/focus-invalid";
import { MAKEUP_DAYS, NO_ONE_OFF_RIGHT_TEXT, choiceProblem, emptyChoice, oneOffAddedText, type OneOffChoice, type OneOffRole } from "@/lib/one-off";
import { OneOffPurposeFields, candidatesOf, useMakeupCandidates } from "@/components/schedule/one-off-purpose";
import { Modal } from "@/components/ui/modal";
import { DateInput } from "@/components/ui/date-input";
import { Checkbox } from "@/components/ui/checkbox";
import { addIsoDays, businessDayOfWeek, businessTimeMinutes, formatBusinessDate, formatIsoDateLabel, isoDateDayOfWeek } from "@/lib/business-time";
import { REASON_LIMITS, reasonProblemFor } from "@/lib/reason-rules";
import { validFromError } from "@/lib/schedule-slots";
import { warningTexts } from "@/lib/ops-errors";
import { laterChangeNote, removalNote, createOneOff, createWeeklyLessons, oneOffRequest, endSeriesNotes, examsToConfirm, laterRevisionNotes, mergeNotices, refusalText, reviseWeeklyLessons, type ExamsToConfirm } from "@/lib/weekly-lessons";
import {
  DAYS, DAY_REQUIRED_TEXT, NO_TEACHER_SCHEDULE_HINT, canVaryTimes, dayList, dayShort, dayTimeProblem, dayTimesOf, isTimeRequiredText, nextBusinessDate, overlappingLesson, pastDayPlan,
  reconcileDayTimes, timeRangeProblem, weeklyResultText, revisionPatch, sharedRevisionPatch, CHANGED_WORDS, type DayTimes, type WeeklyLesson,
} from "@/lib/lesson-slot-form";
import { LessonScopeFields, LessonSlotFields, ShiftedDayNote, SLOT_FIELD_CLASS, WeekdayChips, type LessonScope, type SlotFormValue } from "@/components/schedule/lesson-slot-fields";
import { ModalActions } from "@/components/ui/modal-actions";
import { CancelledAheadRefusal, cancelledAheadOf, type CancelledAhead } from "@/components/schedule/cancelled-ahead-refusal";
import { MakeupMoneyCheck } from "@/components/schedule/makeup-money-check";
import { useMakeupCheck } from "@/lib/use-makeup-check";
import { NewLessonsFields, type NewLessonsRow } from "@/components/schedule/new-lessons-block";
import { choiceWords, SAFE_SERIES_CHOICE, type SeriesChoice } from "@/lib/series-decisions";
import { useWeeklyProbe } from "@/lib/use-weekly-probe";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";

const DATE_REQUIRED_TEXT = "Выберите дату";
const ONE_OFF_NO_TEACHER_TEXT = "У группы нет преподавателя: разовый урок добавить нельзя. Выберите преподавателя в карточке группы.";

// a NEW lesson has no prepared time: the fields are empty, the time is required
const DEFAULT_VALUE: SlotFormValue = { startTime: "", endTime: "", format: "offline", room: "", topic: "", color: "blue" };

export type { WeeklyLesson };

const CANCEL_BUTTON = "px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-50";
const PRIMARY_BUTTON = "inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors shadow-sm";

function Problem({ children, tone = "rose" }: { children: React.ReactNode; tone?: "rose" | "amber" }) {
  const palette = tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-rose-200 bg-rose-50 text-rose-700";
  return (
    <p role="alert" className={`flex items-start gap-2 rounded-xl border p-3 text-xs font-semibold ${palette}`}>
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{children}</span>
    </p>
  );
}

function OverlapNote({ lesson, day }: { lesson: { groupName: string; startTime: string; endTime: string }; day?: number }) {
  return (
    <Problem>
      {day ? `${dayShort(day)}: пересечение` : "Пересечение"} по времени: в это время уже назначен урок группы «{lesson.groupName}» ({lesson.startTime} — {lesson.endTime}).
    </Problem>
  );
}

// ── add a lesson to one group (owner / administrator) ───────────────────────────────────────────────────────────────────────

/**
 * «Добавить в расписание» on the group page: a weekly lesson (one or several weekdays at once) or a one-off lesson of THIS group, with
 * the rules of the teacher's form: nothing in the past of today, a clash of the teacher (409 TEACHER_BUSY) in calm words, a busy room is
 * a note after the save.  Several weekdays are saved one by one and the answer names the days that were added and the days that were
 * refused («Пн и Ср добавлены, Пт — преподаватель занят»): the refused ones stay chosen to be fixed or dropped.  A group without a
 * teacher is saved too (the server allows it): the dialog only says what to do next.
 */
export function AddLessonDialog({ open, group, teacherAssigned, role, siblings, onClose, onAdded }: {
  open: boolean;
  group: { id: string; name: string };
  teacherAssigned: boolean;
  /** Who adds the lesson (the money of an additional lesson depends on it); never guessed: `null` = a one-off lesson is not offered. */
  role: OneOffRole | null;
  /** The weekly lessons of the group already (for a clash inside the group). */
  siblings: readonly LessonEvent[];
  onClose: () => void;
  /** Something was saved (also when only some days were): the schedule is read again. `closed` = the dialog is done. */
  onAdded: (summary: { text: string; notices: string[]; closed: boolean; /** a WEEKLY lesson was added (not a one-off one): it is what may raise the question «Группа занималась раньше?» */ recurring: boolean }) => void;
}) {
  const [scope, setScope] = useState<LessonScope>("recurring");
  const [days, setDays] = useState<number[]>([]);
  const [date, setDate] = useState(formatBusinessDate());
  const [value, setValue] = useState<SlotFormValue>(DEFAULT_VALUE);
  /** «Разное время по дням»: the time of each chosen day; null = one time for all days. */
  const [dayTimes, setDayTimes] = useState<DayTimes | null>(null);
  const [validFrom, setValidFrom] = useState(formatBusinessDate());
  /** #154: what the one-off lesson is for (a make-up of a cancelled lesson / an additional one) and the money of the teacher. */
  const [choice, setChoice] = useState<OneOffChoice>(() => emptyChoice(role));
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);       // a second submit in the same tick (double click, Enter + click) sees the state of the first one: the state alone is not read yet
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<string[]>([]);
  const errorBox = useRef<HTMLDivElement | null>(null);
  // fix-stage Э2 (220): the outcome of the save stands where the person looks - the window scrolls to the plaque the moment it appears (the last block of a long form on a phone)
  useEffect(() => { if (error) errorBox.current?.scrollIntoView({ block: "nearest" }); }, [error, details]);
  // LEDGER-FREEZE В: the probes of ALL weekdays (what the new lessons do to the months that are already running) come before the writes; the choice is ONE pair for the window
  const [seriesChoice, setSeriesChoice] = useState<SeriesChoice>(SAFE_SERIES_CHOICE);
  const choiceTouched = useRef(false);

  useEffect(() => {
    if (!open) return;
    setSeriesChoice(SAFE_SERIES_CHOICE);
    choiceTouched.current = false;
    setScope("recurring");
    setDays([]);
    setDate(formatBusinessDate());
    setValue(DEFAULT_VALUE);
    setDayTimes(null);
    setValidFrom(formatBusinessDate());
    setChoice(emptyChoice(role));
    setTouched(false);
    setBusy(false);
    setError(null);
    setDetails([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const today = formatBusinessDate();
  const makeup = useMakeupCandidates(group.id, open && scope === "one_off" && role !== null);
  const oneOffBlock = scope === "one_off" ? (!teacherAssigned ? ONE_OFF_NO_TEACHER_TEXT : choiceProblem(choice, role, candidatesOf(makeup.state))) : null;
  const patch = (next: Partial<SlotFormValue>) => { setValue((current) => ({ ...current, ...next })); setError(null); setDetails([]); };

  // the days changed: with fewer than two days the times are one again (what was typed for the single day is kept)
  const applyDays = (next: number[]) => {
    const kept = reconcileDayTimes(next, dayTimes, value);
    setDays(next);
    setDayTimes(kept.perDay);
    if (kept.shared !== value) setValue((current) => ({ ...current, ...kept.shared }));
  };

  // the time of each chosen weekday (one for all, or - «Разное время по дням» - its own); a one-off lesson has one
  const byDay = canVaryTimes(scope, days) && dayTimes !== null;
  const dateDay = scope === "one_off" && /^\d{4}-\d{2}-\d{2}$/.test(date) ? isoDateDayOfWeek(date) : 0;
  const times = scope === "recurring" ? dayTimesOf(days, value, byDay ? dayTimes : null) : [{ day: dateDay, ...value }];
  const timeProblems = (times.length ? times : [{ day: 0, ...value }])
    .map((time) => ({ day: time.day, text: dayTimeProblem(time.day, time, byDay) }))
    .filter((item): item is { day: number; text: string } => item.text !== null);
  const timeProblem = timeProblems[0]?.text ?? null;
  // a clash inside the group: every chosen weekday (with the time of that day) for a weekly lesson, the weekday of the date for a one-off one
  const overlaps = times
    .map((time) => ({
      day: time.day,
      // a weekly lesson that does not act yet on a one-off date is no clash
      lesson: time.day === 0 ? undefined : overlappingLesson(scope === "recurring" ? siblings : siblings.filter((item) => !item.validFrom || item.validFrom <= date), time.day, time.startTime, time.endTime),
    }))
    .filter((item) => item.lesson);
  // the server refuses a lesson of today whose start has gone: a weekly lesson of today's weekday starts a week later (named, nothing blocked),
  // a one-off lesson of today is blocked
  const plan = pastDayPlan({ scope, times, validFrom, date, today, todayDay: businessDayOfWeek(), nowMinutes: businessTimeMinutes() });
  const { slots, pastOneOff } = plan;
  const shifted = timeProblem ? null : plan.shifted;
  const dateProblem = scope === "recurring"
    ? validFromError(validFrom, today)
    : !date ? DATE_REQUIRED_TEXT : date < today ? "Нельзя добавить занятие на прошедшую дату" : null;
  // a make-up is made from today to 60 days ahead (the rule of a move); an additional lesson has no such limit
  const dateMax = scope === "one_off" && choice.purpose === "makeup" ? addIsoDays(today, MAKEUP_DAYS) : undefined;
  // a missing time is said at its field after the first try to save: the button stays on, it is not a reason of its own
  const timeProblemsShown = timeProblems.filter((item) => !isTimeRequiredText(item.text));
  const blocking = timeProblem || pastOneOff || dateProblem || overlaps.length > 0;
  const blockingButton = timeProblemsShown.length > 0 || pastOneOff || dateProblem || overlaps.length > 0;

  // LEDGER-FREEZE В: the probe of every chosen weekday, asked once the form stands still; a day whose probe is refused does not hold the others: the block shows the days that passed, the save writes every day and names the refused one (partial save)
  const probeKey = open && scope === "recurring" && slots.length > 0 && !blocking ? JSON.stringify(slots) : null;
  const probe = useWeeklyProbe({
    key: probeKey, groupId: group.id, slots, draft: value,
    onReady: (result) => {
      const first = result.probes.find((item) => item.block !== null)?.block ?? null;
      if (first && !choiceTouched.current) setSeriesChoice({ students: first.studentsDefault, payroll: first.payrollDefault });
    },
  });
  const { rows: probeRows, pending: probePending, off: probeOff } = probe;

  // S-Y3: a MAKE-UP may lift a deduction over money already handed out - the dry run of the server comes before the button; an additional lesson has no such check
  const makeupCheck = useMakeupCheck(open && scope === "one_off" && choice.purpose === "makeup" && teacherAssigned && role !== null && !oneOffBlock && !blocking && /^\d{4}-\d{2}-\d{2}$/.test(date) ? oneOffRequest(group.id, date, value, choice) : null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || sending.current) return;
    setTouched(true);
    if (scope === "recurring" && days.length === 0) { setError(DAY_REQUIRED_TEXT); focusFirstInvalid(); return; }
    if (blocking) { focusFirstInvalid(); return; }
    if (oneOffBlock) { if (!teacherAssigned || role === null) setError(oneOffBlock); focusFirstInvalid(); return; } // the choice says what is missing at its own field
    if (scope === "one_off" && !makeupCheck.ready) return;          // S-Y3: the save does not go without the answer of the check (counting, failed, no right, unreadable)
    sending.current = true;
    setBusy(true);
    setError(null);
    setDetails([]);
    try {
      if (scope === "one_off") {
        const notices = await createOneOff(group.id, date, value, choice, makeupCheck.gate.body.confirmDebts);
        onAdded({ text: oneOffAddedText(choice), notices, closed: true, recurring: false });
        return;
      }
      const decideRows = probeRows.filter((item) => item.block.canDecide);
      const result = await createWeeklyLessons(group.id, slots, value, decideRows.length > 0 ? { choice: seriesChoice, days: new Set(decideRows.map((item) => item.day)) } : null);
      const failed = result.failed;
      if (failed.length === 0) {
        onAdded({
          text: result.added.length > 1 ? `Уроки добавлены в расписание группы: ${dayList(result.added)}` : "Урок добавлен в расписание группы",
          notices: result.notices,
          closed: true,
          recurring: true,
        });
        return;
      }
      // no silent partial success: say which days were added and which were not; only the refused days stay chosen
      setError(weeklyResultText(result.added, failed));
      // what was written is named WITH the decision it was written with (a failure in the middle of the write leaves the first days saved)
      setDetails([
        ...(result.decided.length > 0 ? [`${dayList(result.decided)} — записано: ${choiceWords(seriesChoice)}`] : []),
        ...failed.map((item) => item.detail.startsWith(`${dayShort(item.day)}:`) ? item.detail : `${dayShort(item.day)}: ${item.detail}`),
        ...result.notices, // the notes of the saved days (a busy room) stand in the window: no toast is shown while it stays open
      ]);
      applyDays(failed.map((item) => item.day));
      if (result.added.length > 0) onAdded({ text: `${dayList(result.added)} — добавлено`, notices: result.notices, closed: false, recurring: true });
    } catch (failure) {
      if (scope === "one_off" && makeupCheck.gate.take(failure)) return;          // 409 «список долгов изменился»: the fresh block stands in the window, nothing is closed
      setError(refusalText(failure, "Не удалось добавить урок. Расписание не изменено — повторите попытку.", scope === "one_off" ? "one_off" : "weekly"));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Добавить в расписание"
      description={`Урок группы «${group.name}»`}
      onClose={onClose}
      busy={busy}
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS} footer={<ModalActions primary={makeupCheck.gate.label("Сохранить урок", "Добавить")} submitFor="lesson-add-form" disabled={busy || Boolean(blockingButton) || probeOff || !makeupCheck.ready} busy={busy} why={probePending || makeupCheck.waiting ? "Проверяем уроки…" : null} whyId="lesson-add-why" onCancel={onClose} />}
    >
      <form id="lesson-add-form" onSubmit={submit} className="space-y-4 pb-1" noValidate>
        {!teacherAssigned && (
          <p data-testid="weekly-no-teacher-hint" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
            {scope === "one_off" ? ONE_OFF_NO_TEACHER_TEXT : `${NO_TEACHER_SCHEDULE_HINT}. Урок сохранится в расписании группы уже сейчас.`}
          </p>
        )}

        <LessonScopeFields
          idPrefix="weekly-add"
          scope={scope}
          onScope={(next) => { setScope(next); setError(null); setDetails([]); }}
          days={days}
          onDays={(next) => { applyDays(next); setError(null); setDetails([]); }}
          daysInvalid={touched && scope === "recurring" && days.length === 0}
          date={date}
          onDate={(next) => { setDate(next); setError(null); }}
          dateMax={dateMax}
          validFrom={validFrom}
          onValidFrom={(next) => { setValidFrom(next); setError(null); }}
          disabled={busy}
          afterOneOffKind={role === null ? (
            <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-800">{NO_ONE_OFF_RIGHT_TEXT}</p>
          ) : (
            <OneOffPurposeFields
              idPrefix="weekly-add"
              role={role}
              choice={choice}
              onChoice={(next) => { setChoice(next); setError(null); }}
              makeup={makeup.state}
              onReload={makeup.reload}
              onPickCandidate={(candidate) => patch({ startTime: candidate.startTime, endTime: candidate.endTime })}
              disabled={busy}
              invalid={touched && scope === "one_off" && Boolean(oneOffBlock)}
            />
          )}
        />

        <LessonSlotFields
          idPrefix="weekly-add"
          value={value}
          onChange={patch}
          disabled={busy}
          endInvalid={timeProblemsShown.length > 0}
          showRequired={touched}
          perDay={scope === "recurring" ? { days, times: dayTimes, onTimes: setDayTimes, invalidDays: timeProblems.map((item) => item.day) } : undefined}
        />

        {scope === "one_off" && <MakeupMoneyCheck check={makeupCheck} />}
        {probeRows.length > 0 && <NewLessonsFields rows={probeRows} choice={seriesChoice} onChoice={(next) => { choiceTouched.current = true; setSeriesChoice(next); }} disabled={busy} idPrefix="weekly-add" />}
        {overlaps.map((item) => item.lesson && <OverlapNote key={item.day} lesson={item.lesson} day={byDay ? item.day : undefined} />)}
        {timeProblemsShown.map((item) => <Problem key={item.day}>{item.text}</Problem>)}
        {pastOneOff && <Problem>{pastOneOff}</Problem>}
        {shifted && <ShiftedDayNote shifted={shifted} />}
        {dateProblem && <Problem>{dateProblem}</Problem>}
        {error && (
          <div ref={errorBox} role="alert" data-testid="weekly-add-error" className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <p className="flex items-start gap-2 font-semibold"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span></p>
            {details.map((line, index) => <p key={`${index}:${line}`} className="pl-6 font-normal leading-relaxed">{line}</p>)}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ── change the weekly lesson from a future date (owner / administrator / teacher) ───────────────────────────────────────────

/** The weekly lesson as it stands on a date (a revision already scheduled counts); null when it cannot be told. */
export type ResolveWeeklyLesson = (date: string) => Promise<WeeklyLesson | null>;

const CHANGED_FIELD_NAME: Record<string, string> = {
  dayOfWeek: "день недели", startTime: "время занятия", endTime: "время занятия", room: "аудиторию", format: "формат проведения", topic: "тему занятия", color: "цветовую метку",
};

/**
 * «Изменить постоянное расписание»: a new time / day / room from a FUTURE date.  The lessons before that date keep their time and
 * their attendance (the server versions the schedule; it never rewrites a past lesson).  The form starts from the lesson as it stands
 * ON that date, and only the fields that were really changed are sent: a revision already scheduled is never undone by a field nobody touched.
 */
export function EditWeeklyLessonDialog({ lesson, siblings, onClose, onSaved, onProgress, defaultEffectiveFrom, resolveAt, aboveLessonPanel = false }: {
  lesson: WeeklyLesson | null;
  /** The date the change starts from when the dialog opens (a future one; default: tomorrow). */
  defaultEffectiveFrom?: string;
  /** The weekly lessons that may clash with the new time (the teacher's, or the group's). */
  siblings: readonly WeeklyLesson[];
  /** The lesson as it stands on another date, when the user moves «Изменения действуют с». */
  resolveAt?: ResolveWeeklyLesson;
  /** Over the lesson panel of the teacher's cabinet (z 99999). */
  aboveLessonPanel?: boolean;
  onClose: () => void;
  onSaved: (notices: string[], effectiveFrom: string) => void | Promise<void>;
  /** Some of the lessons were changed and the dialog stays open (a refused one is left to fix): read the schedule again. */
  onProgress?: () => void;
}) {
  return lesson ? (
    <EditWeeklyLessonForm key={lesson.id} lesson={lesson} siblings={siblings} onClose={onClose} onSaved={onSaved} onProgress={onProgress} defaultEffectiveFrom={defaultEffectiveFrom} resolveAt={resolveAt} aboveLessonPanel={aboveLessonPanel} />
  ) : null;
}

function startingFrom(defaultEffectiveFrom?: string): string {
  return defaultEffectiveFrom && defaultEffectiveFrom >= nextBusinessDate() ? defaultEffectiveFrom : nextBusinessDate();
}

function EditWeeklyLessonForm({ lesson, siblings, onClose, onSaved, onProgress, defaultEffectiveFrom, resolveAt, aboveLessonPanel }: {
  lesson: WeeklyLesson;
  defaultEffectiveFrom?: string;
  siblings: readonly WeeklyLesson[];
  resolveAt?: ResolveWeeklyLesson;
  aboveLessonPanel: boolean;
  onClose: () => void;
  onSaved: (notices: string[], effectiveFrom: string) => void | Promise<void>;
  onProgress?: () => void;
}) {
  const fieldsOf = (source: WeeklyLesson): SlotFormValue => ({ startTime: source.startTime, endTime: source.endTime, format: source.format || "offline", room: source.room ?? "", topic: source.topic || "", color: source.color || "blue" });
  const initialFrom = useMemo(() => startingFrom(defaultEffectiveFrom), [defaultEffectiveFrom]);
  const [baseline, setBaseline] = useState<WeeklyLesson>(lesson);
  const [day, setDay] = useState<number | null>(Number(lesson.dayOfWeek));
  const [value, setValue] = useState<SlotFormValue>(fieldsOf(lesson));
  const [effectiveFrom, setEffectiveFrom] = useState(initialFrom);
  /** S-Y4: the centre cancelled the lesson on a date from the chosen day and took the pay: the words of the server stand at the date, the button beside them puts the day it allows. */
  const [ahead, setAhead] = useState<CancelledAhead | null>(null);
  const [fromTouched, setFromTouched] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [error, setError] = useState<string | null>(null);
  // «Применить также к другим дням группы»: the ids of the other weekly lessons of the group the same change goes to
  const [tickedIds, setTickedIds] = useState<string[]>([]);
  const [mainSaved, setMainSaved] = useState(false);
  const [details, setDetails] = useState<string[]>([]);
  /** W1 S8: the exams of the lessons a change of day / time would move - the server asks for a tick before it returns them to drafts. */
  const [exams, setExams] = useState<ExamsToConfirm[] | null>(null);
  const [releaseExams, setReleaseExams] = useState(false);
  /** W1 F6: the revisions of this weekly lesson already planned after the date of the change (the server's list; they get the same new values). */
  const [laterRevisions, setLaterRevisions] = useState<Array<{ effectiveFrom: string }>>([]);
  const latest = useRef({ baseline, day, value });
  latest.current = { baseline, day, value };

  const formOf = (d: number, v: SlotFormValue) => ({ day: d, ...v });
  // The lesson as it stands on the chosen date: a revision already scheduled for it counts.  A form nobody has touched takes the new state;
  // a form with edits keeps them and is compared with the new state.
  useEffect(() => {
    if (!resolveAt || effectiveFrom === initialFrom || effectiveFrom < nextBusinessDate()) return undefined;
    let cancelled = false;
    void resolveAt(effectiveFrom).then((snapshot) => {
      if (cancelled || !snapshot) return;
      const now = latest.current;
      const untouched = now.day !== null && Object.keys(revisionPatch(now.baseline, formOf(now.day, now.value))).length === 0;
      setBaseline(snapshot);
      if (untouched) { setDay(Number(snapshot.dayOfWeek)); setValue(fieldsOf(snapshot)); }
    }).catch(() => undefined);
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveFrom]);

  useEffect(() => {
    setLaterRevisions([]);
    if (!effectiveFrom || effectiveFrom < nextBusinessDate() || mainSaved) return undefined;
    let cancelled = false;
    orgApi.getRecurrenceRevisions(lesson.id, effectiveFrom)
      .then((out) => { if (!cancelled) setLaterRevisions(out.revisions ?? []); })
      .catch(() => undefined);      // no answer, no note: the answer of the save names them anyway
    return () => { cancelled = true; };
  }, [effectiveFrom, lesson.id, mainSaved]);

  const patch = (next: Partial<SlotFormValue>) => { setValue((current) => ({ ...current, ...next })); setError(null); setDetails([]); setExams(null); setReleaseExams(false); };
  const overlap = day ? overlappingLesson(siblings, day, value.startTime, value.endTime, lesson.id) : undefined;
  const timeProblem = timeRangeProblem(value.startTime, value.endTime);
  // The server refuses an update without a real difference: compare with the lesson as it stands on the date of the change.
  const changed = day !== null ? revisionPatch(baseline, formOf(day, value)) : {};
  const changedNames = Array.from(new Set(Object.keys(changed).map((key) => CHANGED_FIELD_NAME[key]).filter(Boolean)));
  const hasChanges = changedNames.length > 0;
  // W1 F12 (S25): an emptied room / topic is REMOVED from this date on - said while it is true, not as a permanent hint
  const removedNote = removalNote(changed, effectiveFrom);
  const automaticReason = hasChanges ? `Изменены: ${changedNames.join(", ")}` : "Изменено постоянное расписание";

  // the other weekly lessons of THIS group: the same time / room / format / topic can go to them too (never the day)
  const shared = sharedRevisionPatch(changed, value);
  const groupOthers = useMemo(
    () => siblings
      .filter((item) => item.id !== lesson.id && Boolean(lesson.groupId) && item.groupId === lesson.groupId)
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)),
    [siblings, lesson.id, lesson.groupId],
  );
  const showOthers = groupOthers.length > 0 && Object.keys(shared).length > 0;
  const targets = showOthers ? groupOthers.filter((item) => tickedIds.includes(item.id)) : [];
  // each ticked lesson with its new time must not touch another lesson (the edited one at its new place included)
  const targetOverlaps = day === null ? [] : targets.map((target) => {
    const asEdited = { id: lesson.id, groupName: lesson.groupName, dayOfWeek: day, startTime: value.startTime, endTime: value.endTime };
    const others = [...siblings.filter((item) => item.id !== lesson.id && item.id !== target.id), asEdited];
    return { target, clash: overlappingLesson(others, target.dayOfWeek, shared.startTime ?? target.startTime, shared.endTime ?? target.endTime) };
  }).filter((item) => item.clash);
  const toggleTarget = (id: string) => { setTickedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id])); setError(null); setDetails([]); };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || sending.current) return;
    setFromTouched(true);
    if (!effectiveFrom) { focusFirstInvalid(); return; } // the field says «Укажите дату…»
    if (!day) { setError(DAY_REQUIRED_TEXT); return; }
    if (timeProblem) { setError(timeProblem); return; }
    if (!mainSaved && !hasChanges) { setError("Измените хотя бы один параметр расписания."); return; }
    if (!effectiveFrom || effectiveFrom <= formatBusinessDate()) { setError("Постоянное расписание можно менять только начиная с будущей даты."); return; }
    if (exams && !releaseExams) { setError("Подтвердите, что экзамены вернутся в черновики."); return; }
    sending.current = true;
    setBusy(true);
    setError(null);
    setDetails([]);
    const text = reason.trim() || automaticReason;
    let notices: string[] = [];
    const mainFound: Array<{ note: string; day: number }> = [];
    try {
      if (!mainSaved) {
        const revised = await orgApi.reviseRecurringLesson(lesson.id, { effectiveFrom, reason: text, ...changed, ...(releaseExams ? { releaseAffectedExams: true } : {}) });
        for (const note of [...warningTexts(revised), ...laterRevisionNotes(revised)]) mainFound.push({ note, day: Number(lesson.dayOfWeek) });
        notices = mergeNotices(mainFound, 1);
        setMainSaved(true);
      }
    } catch (failure) {
      const needed = examsToConfirm(failure);
      const refusedAhead = cancelledAheadOf(failure);
      if (refusedAhead) { setAhead(refusedAhead); setError(null); }
      else if (needed) { setExams(needed); setReleaseExams(false); setError(null); }
      else setError(refusalText(failure, "Не удалось изменить постоянное расписание. Данные не изменены — повторите попытку."));
      sending.current = false;
      setBusy(false);
      return;
    }
    try {
      if (targets.length === 0) {
        await onSaved(notices, effectiveFrom);
        return;
      }
      // the same change for the ticked days, one by one: a refusal names its day and leaves the others done; only the refused stay ticked
      const result = await reviseWeeklyLessons(targets, effectiveFrom, text, shared, { releaseAffectedExams: releaseExams });
      notices = mergeNotices([...mainFound, ...result.found], targets.length + 1);
      if (result.failed.length === 0) {
        await onSaved(notices, effectiveFrom);
        return;
      }
      setError(weeklyResultText([day, ...result.done], result.failed, CHANGED_WORDS));
      setDetails(result.failed.map((item) => `${dayShort(item.day)}: ${item.detail}`));
      setTickedIds(result.failed.map((item) => item.id));
      const needed = result.failed.flatMap((item) => item.exams ?? []);
      if (needed.length > 0) { setExams(needed); setReleaseExams(false); }
      onProgress?.();
    } catch (failure) {
      setError(refusalText(failure, "Не удалось изменить постоянное расписание. Данные не изменены — повторите попытку."));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Изменить постоянное расписание"
      description="Текущее и прошлые занятия не меняются. Новые правила начнут действовать с выбранной даты."
      onClose={onClose}
      busy={busy}
      aboveLessonPanel={aboveLessonPanel}
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={
        <ModalActions
          primary="Изменить расписание"
          submitFor="weekly-lesson-edit-form"
          disabled={busy || ahead !== null || Boolean(overlap) || targetOverlaps.length > 0 || (!mainSaved && !hasChanges) || (mainSaved && targets.length === 0) || Boolean(timeProblem) || Boolean(exams && !releaseExams)}
          busy={busy}
          onCancel={onClose}
          extra={!hasChanges && !mainSaved ? <p className="text-xs text-slate-600 sm:text-right">Измените хотя бы один параметр расписания.</p> : undefined}
        />
      }
    >
      <form id="weekly-lesson-edit-form" onSubmit={submit} className="space-y-4 pb-1" noValidate>
        {/* A recurring revision cannot silently move a lesson to a different group. */}
        <div>
          <p className="block text-xs font-semibold text-slate-700 mb-1">Группа</p>
          <div className="w-full px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-xl text-slate-700 font-medium">
            {lesson.groupName} ({lesson.classLevel} класс)
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="sched-edit-izmeneniya-deystvuyut-s" className="block text-xs font-semibold text-slate-700 mb-1">Изменения действуют с</label>
            <DateInput id="sched-edit-izmeneniya-deystvuyut-s" value={effectiveFrom} min={nextBusinessDate()} onChange={(next) => { setEffectiveFrom(next); setError(null); setAhead(null); setExams(null); setReleaseExams(false); }} required invalid={fromTouched && !effectiveFrom} disabled={busy || mainSaved} className={SLOT_FIELD_CLASS} />
            {fromTouched && !effectiveFrom && <p role="alert" data-testid="weekly-edit-from-required" className="mt-1 text-xs font-medium text-danger-700">Укажите, с какой даты действуют изменения</p>}
          </div>
          <div className="flex items-end">
            <p className="rounded-xl border border-primary-100 bg-primary-50 px-3 py-2 text-[11px] leading-relaxed text-primary-800">Уроки до этой даты сохраняют прежнее время и посещаемость.</p>
          </div>
        </div>
        {ahead && <CancelledAheadRefusal refusal={ahead} onPick={(picked) => { setEffectiveFrom(picked); setAhead(null); setError(null); setExams(null); setReleaseExams(false); }} />}

        {hasChanges && laterChangeNote(laterRevisions) && <p role="status" data-testid="later-change-note" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">{laterChangeNote(laterRevisions)}</p>}

        <WeekdayChips idPrefix="sched-edit" single days={day ? [day] : []} onChange={(next) => { setDay(next[0] ?? null); setError(null); setDetails([]); }} disabled={busy || mainSaved} />

        <LessonSlotFields
          idPrefix="sched-edit"
          value={value}
          onChange={patch}
          disabled={busy || mainSaved}
          endInvalid={Boolean(timeProblem)}
        />

        {removedNote && <p role="status" data-testid="removed-note" className="text-xs font-medium text-slate-600">{removedNote}</p>}

        {showOthers && (
          <fieldset data-testid="apply-to-others" className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-700">Применить также к другим дням группы</legend>
            <p className="mb-2 text-[11px] leading-4 text-slate-500">Изменённые время, кабинет, формат и тема пойдут и в выбранные уроки с той же даты. День у них не меняется.</p>
            <div className="flex flex-wrap gap-2">
              {groupOthers.map((item) => (
                <label key={item.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700">
                  <Checkbox checked={tickedIds.includes(item.id)} onChange={() => toggleTarget(item.id)} disabled={busy} />
                  {dayShort(item.dayOfWeek)} {item.startTime}–{item.endTime}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {exams && (
          <div role="alert" data-testid="exams-confirm" className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">К урокам, которые сдвинутся, привязаны экзамены. Они вернутся в черновики — назначьте их заново.</p>
            {exams.length > 0 && <ul className="list-disc space-y-0.5 pl-4">{exams.map((exam) => <li key={exam.examId}>{exam.title} — {formatIsoDateLabel(exam.lessonDate, { day: "numeric", month: "long" })}</li>)}</ul>}
            <label className="flex cursor-pointer items-start gap-2.5 font-medium">
              <Checkbox checked={releaseExams} onChange={(event) => setReleaseExams(event.target.checked)} disabled={busy} />
              <span>Вернуть экзамены в черновики</span>
            </label>
            {!releaseExams && <p data-testid="exams-confirm-hint" className="font-normal text-amber-800">Отметьте, чтобы сохранить изменение.</p>}
          </div>
        )}

        <div>
          <label htmlFor="sched-edit-prichina-izmeneniya" className="block text-xs font-semibold text-slate-700 mb-1">
            Причина изменения <span className="font-normal text-slate-500">(необязательно)</span>
          </label>
          <textarea
            id="sched-edit-prichina-izmeneniya"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            rows={2}
            disabled={busy || mainSaved}
            placeholder="Например: постоянная смена аудитории"
            className={`${SLOT_FIELD_CLASS} resize-none`}
          />
          <p className="mt-1 text-[11px] text-slate-500">Если оставить поле пустым, система автоматически зафиксирует изменённые параметры.</p>
        </div>
        {overlap && <OverlapNote lesson={overlap} />}
        {targetOverlaps.map((item) => item.clash && (
          <Problem key={item.target.id}>{dayShort(item.target.dayOfWeek)}: после изменения пересечение по времени с уроком группы «{item.clash.groupName}» ({item.clash.startTime} — {item.clash.endTime}).</Problem>
        ))}
        {timeProblem && <Problem>{timeProblem}</Problem>}
        {error && (
          <div role="alert" data-testid="weekly-edit-error" className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            <p className="flex items-start gap-2 font-semibold"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span></p>
            {details.map((line, index) => <p key={`${index}:${line}`} className="pl-6 font-normal leading-relaxed">{line}</p>)}
          </div>
        )}
      </form>
    </Modal>
  );
}

// ── stop the weekly lesson from a future date ────────────────────────────────────────────────────────────────────────────────

/**
 * «Прекратить занятия»: the lesson stops from a future date; the past lessons, the attendance and the journal stay as they are.
 * Before it the dialog asks the server what the stop would do to the future exams of the lesson (they return to drafts only after an
 * explicit tick), exactly as the teacher's screen always did.  The line of the lesson shows its time on the chosen date.
 */
export function EndWeeklyLessonDialog({ lesson, onClose, onEnded, defaultEffectiveFrom, resolveAt, aboveLessonPanel = false }: {
  lesson: WeeklyLesson | null;
  defaultEffectiveFrom?: string;
  resolveAt?: ResolveWeeklyLesson;
  /** Over the lesson panel of the teacher's cabinet (z 99999). */
  aboveLessonPanel?: boolean;
  onClose: () => void;
  /** After the stop; `notes` say what it closed (waiting requests, substitutes, cancellations set ahead) - nothing is lost silently. */
  onEnded: (notes: string[]) => void | Promise<void>;
}) {
  return lesson ? (
    <EndWeeklyLessonForm key={lesson.id} lesson={lesson} onClose={onClose} onEnded={onEnded} defaultEffectiveFrom={defaultEffectiveFrom} resolveAt={resolveAt} aboveLessonPanel={aboveLessonPanel} />
  ) : null;
}

function EndWeeklyLessonForm({ lesson, onClose, onEnded, defaultEffectiveFrom, resolveAt, aboveLessonPanel }: {
  lesson: WeeklyLesson;
  defaultEffectiveFrom?: string;
  resolveAt?: ResolveWeeklyLesson;
  aboveLessonPanel: boolean;
  onClose: () => void;
  onEnded: (notes: string[]) => void | Promise<void>;
}) {
  const initialFrom = useMemo(() => startingFrom(defaultEffectiveFrom), [defaultEffectiveFrom]);
  const [effectiveFrom, setEffectiveFrom] = useState(initialFrom);
  const [shown, setShown] = useState<WeeklyLesson>(lesson);
  const [reason, setReason] = useState("");
  const [impact, setImpact] = useState<RecurringLessonEndImpact | null>(null);
  const [loadingImpact, setLoadingImpact] = useState(false);
  /** S-Y4: the probe of the stop says at once that the centre cancelled the lesson on a date from the chosen day and took the pay: the words stand at the date, the button beside them puts the day it allows. */
  const [ahead, setAhead] = useState<CancelledAhead | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);        // a second press in the same tick sees the state of the first one (rule 27)
  const [release, setRelease] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resolveRef = useRef(resolveAt);
  resolveRef.current = resolveAt;
  useEffect(() => {
    const resolve = resolveRef.current;
    if (!resolve || effectiveFrom === initialFrom || effectiveFrom < nextBusinessDate()) return undefined;
    let cancelled = false;
    void resolve(effectiveFrom).then((snapshot) => { if (!cancelled && snapshot) setShown(snapshot); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [effectiveFrom, initialFrom]);

  useEffect(() => {
    if (!effectiveFrom) return;
    if (effectiveFrom <= formatBusinessDate()) {
      setImpact(null);
      setError("Выберите будущую дату прекращения занятий.");
      return;
    }
    let cancelled = false;
    setLoadingImpact(true);
    setError(null);
    setAhead(null);
    setImpact(null);
    setRelease(false);
    void orgApi.getRecurringLessonEndImpact(lesson.id, effectiveFrom)
      .then((result) => { if (!cancelled) setImpact(result); })
      .catch((failure) => {
        const refusedAhead = cancelledAheadOf(failure);
        if (!cancelled && refusedAhead) setAhead(refusedAhead);
        else if (!cancelled) {
          setError(failure instanceof Error && failure.message
            ? failure.message
            : "Не удалось проверить связанные экзамены. Для безопасности прекращение сейчас недоступно.");
        }
      })
      .finally(() => { if (!cancelled) setLoadingImpact(false); });
    return () => { cancelled = true; };
  }, [lesson.id, effectiveFrom]);

  const confirm = async () => {
    if (!impact || busy || sending.current) return;
    const text = reason.trim();
    if (reasonProblemFor("cancel", text)) { setError("Укажите понятную причину прекращения регулярных занятий (от 3 до 500 символов)."); return; }
    if (!impact.canEnd) { setError("Сначала завершите или разберите экзамены, которые уже нельзя вернуть в черновик."); return; }
    if (impact.affectedExamCount > 0 && !release) { setError("Подтвердите, что затронутые экзамены будут возвращены в черновики."); return; }
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const ended = await orgApi.endRecurringLesson(lesson.id, { effectiveFrom, reason: text, releaseAffectedExams: release });
      await onEnded(endSeriesNotes(ended));
    } catch (failure) {
      const refusedAhead = cancelledAheadOf(failure);
      if (refusedAhead) setAhead(refusedAhead);
      else setError(failure instanceof Error && failure.message ? failure.message : "Не удалось прекратить регулярные занятия. Расписание не изменено.");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const dayName = DAYS.find((day) => day.id === Number(shown.dayOfWeek))?.name ?? "Регулярное занятие";
  return (
    <Modal
      open
      title="Прекратить занятия"
      description="Прошедшие уроки, посещаемость и журнал останутся без изменений. С выбранной даты этот урок больше не будет появляться в расписании."
      onClose={onClose}
      busy={busy}
      aboveLessonPanel={aboveLessonPanel}
      size="md"
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={<ModalActions primary={busy ? "Прекращаем…" : "Прекратить занятия"} tone="danger" onPrimary={() => void confirm()} disabled={busy || loadingImpact || !impact || !impact.canEnd || Boolean(reasonProblemFor("cancel", reason)) || (impact.affectedExamCount > 0 && !release)} onCancel={onClose} cancelLabel="Назад" cancelDisabled={busy} />}
    >
      <div className="space-y-4 pb-1">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-sm font-semibold text-slate-900">{shown.groupName}</p>
          <p className="mt-0.5 text-xs text-slate-500">{dayName} · {shown.startTime}—{shown.endTime}</p>
        </div>
        <label className="block text-xs font-semibold text-slate-700">
          Прекратить с даты
          <DateInput
            value={effectiveFrom}
            min={nextBusinessDate()}
            onChange={(next) => { setEffectiveFrom(next); setAhead(null); }}
            disabled={busy}
            wrapperClassName="mt-1.5"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100 disabled:cursor-not-allowed disabled:bg-slate-50"
          />
          {ahead && <CancelledAheadRefusal refusal={ahead} onPick={(picked) => { setEffectiveFrom(picked); setAhead(null); setError(null); }} />}
        </label>

        <label className="block text-xs font-semibold text-slate-700">
          Причина
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={REASON_LIMITS.cancel.max}
            rows={2}
            disabled={busy}
            placeholder="Например: группа закончила курс"
            className="mt-1.5 w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-rose-400 focus:ring-2 focus:ring-rose-100 disabled:cursor-not-allowed disabled:bg-slate-50"
          />
        </label>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
          <p className="text-sm font-bold text-slate-900">Проверка будущих экзаменов</p>
          {loadingImpact ? (
            <p className="mt-2 text-xs text-slate-500">Проверяем привязанные экзамены…</p>
          ) : impact ? (
            <div className="mt-2 space-y-3">
              {impact.affectedExamCount === 0 ? (
                <p className="text-xs leading-relaxed text-emerald-700">Связанных будущих экзаменов нет. Расписание можно безопасно прекратить.</p>
              ) : (
                <>
                  <p className="text-xs leading-relaxed text-slate-600">
                    Найдено: {impact.affectedExamCount}. {impact.canEnd
                      ? "После подтверждения они вернутся в черновики, а доступы и печатные комплекты будут закрыты."
                      : "Есть экзамены, которые уже нельзя безопасно вернуть в черновики."}
                  </p>
                  <div className="max-h-32 space-y-2 overflow-y-auto pr-1">
                    {impact.exams.map((exam) => (
                      <div key={exam.examId} className={`rounded-xl border px-3 py-2 ${exam.canRelease ? "border-slate-200 bg-white" : "border-rose-200 bg-rose-50"}`}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800">{exam.title}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{formatIsoDateLabel(exam.lessonDate, { day: "numeric", month: "long", year: "numeric" })} · {exam.deliveryMode === "print" ? "Печатный" : "Онлайн"}</p>
                          </div>
                          <span className={`shrink-0 text-[11px] font-semibold ${exam.canRelease ? "text-emerald-700" : "text-rose-700"}`}>
                            {exam.canRelease ? "Вернётся в черновик" : exam.blockerReason ?? "Нужно проверить"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {impact.canEnd && (
                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-900">
                      <Checkbox checked={release} onChange={(event) => setRelease(event.target.checked)} disabled={busy} />
                      <span>Подтверждаю возврат затронутых экзаменов в черновики.</span>
                    </label>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">{ahead ? "Выберите другой день: экзамены проверим после этого." : "Выберите будущую дату, чтобы проверить последствия."}</p>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs leading-relaxed text-rose-700">{error}</div>
        )}
      </div>
    </Modal>
  );
}
