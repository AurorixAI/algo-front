"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarOff, Loader2 } from "lucide-react";
import { orgApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { DAY_OFF_NOTICE_PREVIEW, DAY_OFF_NO_RIGHT_TEXT, NOT_RESTORED_TITLE, VOID_EXAMS_NOTE, WAITING_AGAIN_TITLE, dayOffLessonParts, dayOffLine, dayOffNotRestoredLine, dayOffSpan, keptBlock, keptSplit, sortDayOffLessons, splitDaysOff, type DayOffApplied, type DayOffOut, type DayOffVoided } from "@/lib/payf";
import Link from "next/link";
import { Modal } from "@/components/ui/modal";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { canManageMoney } from "@/lib/money-effects";
import { substitutionsPathFor } from "@/lib/substitutions";
import { useAuthStore } from "@/lib/store";
import { DAY_OFF_TITLE, DayOffDialog, DayOffLessonList } from "./day-off-dialog";
import { Button } from "@/components/ui/button";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { useIssuedGate } from "@/lib/use-issued-gate";
import { isIssuedNeedsRight, refusalWords } from "@/lib/issued-debt";

/** The lines «28.10 · 10:00 · Группа — была замена: Имя Ф.» of the lessons that came back without their substitute, by date and time. */
function notRestoredLines(result: Pick<DayOffVoided, "restored" | "warnings">): Array<{ key: string; text: string }> {
  const rows = (result.warnings ?? []).map((warning) => {
    const lesson = result.restored.find((item) => item.lessonId === warning.lessonId && item.date === warning.date);
    return { key: `${warning.groupId}-${warning.lessonId}-${warning.date}`, text: dayOffNotRestoredLine(warning, result.restored), date: warning.date ?? "", startTime: warning.startTime ?? lesson?.startTime ?? null, groupName: warning.groupName ?? lesson?.groupName ?? "" };
  });
  return sortDayOffLessons(rows).map(({ key, text }) => ({ key, text }));
}

/** A line of the notice under the list: «дата · время · группа» and its reason (the server's sentence), if it has one. */
interface NoticeLine { key: string; head: string; reason: string | null }

/**
 * DAYOFF-2А ЭФ9: the reason that is the SAME for every line (a past lesson: «Урок уже прошёл или идёт…») is said once, under the list; different reasons stand under their own lines.  The number of lines is the number
 * of lessons the server named (`blocked`), and «Показать все N» says that same number.
 */
export function commonReasonOf(lines: ReadonlyArray<Pick<NoticeLine, "reason">>): string | null {
  const first = lines[0]?.reason ?? null;
  return first !== null && lines.length > 1 && lines.every((line) => line.reason === first) ? first : null;
}

/** What «Отменить выходной» would do, in words: the sum, the lessons that come back, the ones that stay, the substitutes that do not return, the note about exams (only when something comes back). */
export function VoidPlanBody({ plan }: { plan: DayOffVoided }) {
  const kept = keptBlock(plan.kept);
  const { waiting } = keptSplit(plan.kept);
  // the sentence of the server over the blocks is shown only when there is no block below it: otherwise the number goes into the title of the block (the length of the list, the words are not read)
  const hasBlocks = plan.restored.length > 0 || waiting.length > 0 || kept.lessons.length > 0;
  return (
    <>
      {!hasBlocks && <p className="text-sm font-medium text-slate-900" data-testid="day-off-void-text">{plan.summary}</p>}
      <DayOffLessonList title={`Вернутся в расписание · ${plan.restored.length}`} lessons={plan.restored} tone="ok" testId="day-off-restored" />
      <DayOffLessonList title={`${WAITING_AGAIN_TITLE} · ${waiting.length}`} lessons={waiting.map((lesson) => ({ ...lesson, reason: null }))} tone="warn" testId="day-off-waiting-again" />
      <DayOffLessonList title={`${kept.title} · ${kept.lessons.length}`} lessons={kept.lessons} tone="ok" testId="day-off-kept" note={kept.note} />
      {(plan.warnings ?? []).length > 0 && (
        <div data-testid="day-off-not-restored" className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <p className="font-semibold">{NOT_RESTORED_TITLE}</p>
          <ul className="list-disc space-y-0.5 pl-4 font-medium">{notRestoredLines(plan).map((line) => <li key={line.key}>{line.text}</li>)}</ul>
        </div>
      )}
      {plan.restored.length > 0 && <p className="text-xs text-slate-500" data-testid="day-off-void-exams-note">{VOID_EXAMS_NOTE}</p>}
    </>
  );
}

/** «Отменить выходной»: first says what comes back and what stays cancelled (the dry run), then does it. */
function VoidDialog({ day, onClose, onDone }: { day: DayOffOut | null; onClose: () => void; onDone: (result: DayOffVoided) => void }) {
  const [plan, setPlan] = useState<DayOffVoided | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);        // a second press in the same tick sees the state of the first one (rule 27)
  const [error, setError] = useState<string | null>(null);
  // LEDGER-FREEZE Б1: the debt the cancel leaves where money was handed out (the dry run), the fresh block of a 409, the refusal of a role without the money right
  const [noRight, setNoRight] = useState<string | null>(null);
  const gate = useIssuedGate(day?.id ?? null, plan);

  useEffect(() => {
    setPlan(null);
    setNoRight(null);
    setError(null);
    if (!day) return undefined;
    let cancelled = false;
    orgApi.voidDayOff(day.id, true)
      .then((answer) => { if (!cancelled) setPlan(answer); })
      .catch((cause) => { if (cancelled) return; if (isIssuedNeedsRight(cause)) setNoRight(refusalWords(cause)); else setError(cause instanceof Error ? cause.message : "Не удалось проверить уроки"); });
    return () => { cancelled = true; };
  }, [day]);

  const submit = async () => {
    if (!day || busy || sending.current || gate.unreadable) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      onDone(await orgApi.voidDayOff(day.id, false, gate.body.confirmDebts));
      onClose();
    } catch (cause) {
      if (gate.take(cause)) return;          // 409 «список долгов изменился»: the fresh block, the window stays open
      setError(cause instanceof Error ? cause.message : "Не удалось отменить выходной");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open={day !== null}
      title="Отменить выходной"
      description={day ? `${day.reason} · ${dayOffSpan(day)}` : undefined}
      onClose={onClose}
      busy={busy}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        // the main button is «Отменить выходной» (UX pack №12): the secondary one is «Закрыть» (LESSON-TAILS ЭФ11: nothing is cancelled by it); off - with the line «почему»
        <ConfirmFooter primary={gate.label("Отменить выходной")} onPrimary={() => void submit()} busy={busy} disabled={!plan || noRight !== null || gate.unreadable} why="Проверяем уроки…" whyId="day-off-void-why" onCancel={onClose} cancelLabel="Закрыть" testId="day-off-void-apply" />
      )}
    >
      <div className="space-y-3 pb-2" aria-live="polite">
        {!plan && !error && noRight === null && <p className="flex items-center gap-1.5 text-sm text-slate-600"><Loader2 className="h-3.5 w-3.5 animate-spin" />Проверяем уроки…</p>}
        {plan && <VoidPlanBody plan={plan} />}
        {plan && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} />}
        {noRight !== null && <IssuedRefusal message={noRight} />}
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
      </div>
    </Modal>
  );
}

/**
 * The days off of the centre: the journal and the two actions (give a day off, cancel one).  For the owner and the administrator; it lives in «Настройки».
 */
export function DaysOffPanel() {
  // R3 #1 (I-6): giving or cancelling a day off cancels the lessons of the whole centre - the money (deductions, pay) moves with it: the money right only; the journal is for every manager
  const moneyRight = canManageMoney(useAuthStore((state) => state.user));
  const [days, setDays] = useState<DayOffOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<DayOffOut | null>(null);
  /** ЭФ4: «Прошедшие» opens by itself when a day off for a PAST date was just given in this session (the person must see where it went). */
  const [pastOpen, setPastOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** What the cancellation of a day off left to do: the lessons that came back without their substitute. */
  const [noticeLines, setNoticeLines] = useState<NoticeLine[]>([]);
  const [noticeLabel, setNoticeLabel] = useState("");
  /** Э5: the list of the lessons that were NOT cancelled shows the first three; «Показать все N» opens the rest. */
  const [noticeAll, setNoticeAll] = useState(false);
  /** Some lesson is back in «Ждут решения» (the CODE `waiting_again` of the server): the notice is amber and leads to the requests of the role. */
  const [noticeWaiting, setNoticeWaiting] = useState(false);
  const user = useAuthStore((state) => state.user);

  const load = useCallback(async () => {
    try {
      setDays(await orgApi.listDaysOff());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить выходные");
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const [unfinishedLocal, setUnfinished] = useState<DayOffOut | null>(null);
  // W1 S10: «not finished» is kept on the server (a day off with `incomplete`), so it is still offered after a reload; the answer of the apply tells at once
  const unfinished = unfinishedLocal ?? (days ?? []).find((day) => day.active && day.incomplete) ?? null;
  const [continuing, setContinuing] = useState(false);
  const continuingRef = useRef(false);        // a second press in the same tick sees the state of the first one (rule 27)
  const sameReason = commonReasonOf(noticeLines);
  const created = (result: DayOffApplied) => {
    // W1: the lessons that were NOT cancelled are named with their reasons (started, held, a one-off set on purpose…), not only counted
    setNoticeAll(false);
    setNoticeLines(result.blocked.map((lesson, index) => ({ key: `${lesson.groupId}-${lesson.lessonId}-${lesson.date}-${index}`, ...dayOffLessonParts(lesson) })));
    setNoticeLabel("Не отменены:");
    setNoticeWaiting(false);
    setNotice(result.summary);
    setUnfinished(result.complete === false ? result.dayOff : null);
    if (result.dayOff.active && result.dayOff.dateTo < formatBusinessDate()) setPastOpen(true);
    void load();
  };
  // exam-service did not answer: the rest of the lessons waits; «Продолжить» tries again (the server skips what is cancelled)
  const proceed = async () => {
    if (!unfinished || continuing || continuingRef.current) return;
    continuingRef.current = true;
    setContinuing(true);
    try {
      created(await orgApi.applyDayOff(unfinished.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось продолжить");
    } finally {
      continuingRef.current = false;
      setContinuing(false);
    }
  };
  const voided = (result: DayOffVoided) => {
    setNoticeAll(false);
    setNoticeLines(notRestoredLines(result).map((line) => ({ key: line.key, head: line.text, reason: null })));
    setNoticeLabel(`${NOT_RESTORED_TITLE}:`);
    setNoticeWaiting(result.kept.some((lesson) => lesson.code === "waiting_again"));
    setNotice(result.summary);
    void load();
  };

  return (
    <section aria-labelledby="days-off-title" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5" data-testid="days-off-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="days-off-title" className="flex items-center gap-2 text-base font-bold text-slate-900"><CalendarOff className="h-4 w-4 text-slate-500" aria-hidden />{DAY_OFF_TITLE}</h2>
          <p className="mt-0.5 text-xs text-slate-600" data-testid={moneyRight ? undefined : "day-off-no-right"}>{moneyRight ? "Праздник или день, когда центр не работает: уроки всех групп отменяются сразу." : DAY_OFF_NO_RIGHT_TEXT}</p>
        </div>
        {moneyRight && <Button type="button" onClick={() => setCreating(true)} data-testid="day-off-new" variant="primary" size="md">Назначить выходной</Button>}
      </div>
      {notice && (
        <div role="status" className={`space-y-1 rounded-xl px-3 py-2 text-xs font-medium ${noticeLines.length > 0 || noticeWaiting ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
          <p>{notice}</p>
          {noticeWaiting && <p><Link href={substitutionsPathFor(user)} data-testid="day-off-notice-substitutions" className="font-semibold underline underline-offset-2 hover:no-underline">Открыть в „Заменах“</Link></p>}
          {noticeLines.length > 0 && <p className="font-semibold">{noticeLabel}</p>}
          {noticeLines.length > 0 && (
            <ul data-testid="day-off-notice-lines" className="list-disc space-y-1 pl-4 [overflow-wrap:anywhere]">
              {(noticeAll ? noticeLines : noticeLines.slice(0, DAY_OFF_NOTICE_PREVIEW)).map((line) => (
                <li key={line.key}>{line.head}{line.reason !== null && sameReason === null && <span data-testid="day-off-notice-reason" className="block font-normal text-amber-800">{line.reason}</span>}</li>
              ))}
            </ul>
          )}
          {sameReason !== null && <p data-testid="day-off-notice-common-reason" className="font-normal text-amber-800 [overflow-wrap:anywhere]">{sameReason}</p>}
          {noticeLines.length > DAY_OFF_NOTICE_PREVIEW && (
            <button type="button" onClick={() => setNoticeAll((previous) => !previous)} aria-expanded={noticeAll} data-testid="day-off-notice-toggle" className="font-semibold underline underline-offset-2 hover:no-underline">
              {noticeAll ? "Свернуть" : `Показать все ${noticeLines.length}`}
            </button>
          )}
        </div>
      )}
      {unfinished && (
        <p role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900" data-testid="day-off-unfinished">
          Сервис экзаменов не ответил: часть уроков не отменена.
          {moneyRight && <button type="button" onClick={() => void proceed()} disabled={continuing} className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700 disabled:opacity-50">{continuing ? "Продолжаем…" : "Продолжить"}</button>}
        </p>
      )}
      {error && <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>}
      {days === null && !error && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Загрузка…</p>}
      {days !== null && days.length === 0 && <p className="text-sm text-slate-500">Выходных пока нет.</p>}
      {days !== null && days.length > 0 && (() => {
        const today = formatBusinessDate();
        const { current, past, cancelled } = splitDaysOff(days, today);
        // Э7: «отменён» and the button are decided by the SERVER's `active`, not by the date: a day off that has passed is still live for the server (it cancels it on request)
        const row = (day: DayOffOut) => (
          <li key={day.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className={`min-w-0 max-w-full [overflow-wrap:anywhere] ${!day.active ? "text-slate-500 line-through" : day.dateTo < today ? "text-slate-600" : "text-slate-900"}`}>{/* Э2-4: inside «Прошедшие» / «Отменённые» the section title says the state; a struck-through row keeps the word for the screen reader only */}{dayOffLine(day)}{!day.active && <span className="sr-only"> · отменён</span>}</span>
            {moneyRight && day.active && <button type="button" onClick={() => setVoiding(day)} aria-label={`Отменить выходной: ${day.reason}, ${dayOffSpan(day)}`} className="shrink-0 text-xs font-semibold text-primary-700 hover:underline">Отменить выходной</button>}
          </li>
        );
        return (
          <>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Действующие</h3>
              {current.length === 0
                ? <p className="py-2 text-sm text-slate-500" data-testid="days-off-current-empty">Действующих выходных нет.</p>
                : <ul className="divide-y divide-slate-100" data-testid="days-off-list">{current.map(row)}</ul>}
            </div>
            {past.length > 0 && (
              // ЭФ4: a day off whose date has passed is still live for the server: its own folded section, each row with its button; open when one was just given for a past date in this session
              <details className="group" data-testid="days-off-past" open={pastOpen} onToggle={(event) => setPastOpen(event.currentTarget.open)}>
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-500">{`Прошедшие (${past.length})`}</summary>
                <ul className="divide-y divide-slate-100" data-testid="days-off-past-list">{past.map(row)}</ul>
              </details>
            )}
            {cancelled.length > 0 && (
              <details className="group" data-testid="days-off-cancelled">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wide text-slate-500">{`Отменённые (${cancelled.length})`}</summary>
                <ul className="divide-y divide-slate-100" data-testid="days-off-cancelled-list">{cancelled.map(row)}</ul>
              </details>
            )}
          </>
        );
      })()}
      <DayOffDialog open={creating} onClose={() => setCreating(false)} onDone={created} />
      <VoidDialog day={voiding} onClose={() => setVoiding(null)} onDone={voided} />
    </section>
  );
}
