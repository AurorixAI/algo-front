"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Info } from "lucide-react";
import { isTransientApiError, orgApi } from "@/lib/api";
import {
  LESSONS_START_CHANGED,
  lessonsStartLanded,
  lessonsStartRefusalOf,
  lessonsStartSum,
  notEarlierWhy,
  parseLessonsStartAnswer,
  type LessonsStart,
  type LessonsStartAnswer,
  type LessonsStartChoice,
  type LessonsStartMoneyBlock,
  type LessonsStartRefusal,
} from "@/lib/lessons-start";
import { isIssuedNeedsRight, refusalWords } from "@/lib/issued-debt";
import { EFFECTS_LOADING_TEXT, EFFECTS_TITLE, PROBE_FAILED_TEXT } from "@/lib/money-effects";
import { effectsWhyOff, type EffectsPreview } from "@/lib/money-preview";
import { useIssuedGate } from "@/lib/use-issued-gate";
import { useFormMoneyPreview } from "@/lib/use-money-preview";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";

/** The answer «Ответьте, занималась ли группа» stands under the question (the button is open: the reason is where the eye is, A1e). */
export const LESSONS_START_ASK_REQUIRED = "Ответьте, занималась ли группа";
const FIELD = "min-h-10 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500";
const LABEL = "block text-xs font-semibold text-slate-700 mb-1";

export interface LessonsStartSaved {
  /** The day the lessons are counted from now (the answer of the server). */
  date: string;
  /** «Уроки считаются с 11.01» / «Записано: до 15.01 группа не занималась» - the sentence of the server for the toast. */
  text: string;
}

type Choice = LessonsStartChoice;

/** The write that did not answer: the window does not know whether it was written (ALGO-95 п.5). */
export const LESSONS_START_UNKNOWN_TEXT = "Не удалось узнать, записалось ли";
export const LESSONS_START_SAVED_TEXT = "Сохранено";

/** The money of the probe: one block per month, the rows «было → станет» and the sentences under them (the words of the server, the numbers as they came). */
function LessonsStartMoney({ blocks }: { blocks: LessonsStartMoneyBlock[] }) {
  return (
    <section aria-label={EFFECTS_TITLE} data-testid="lessons-start-money" data-state="ready" className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-xs font-semibold text-slate-600">{EFFECTS_TITLE}</p>
        <ul className="space-y-1.5">
          {blocks.map((block, index) => (
            <li key={`${block.title}|${index}`} data-testid="lessons-start-month" className="text-sm text-slate-800">
              {block.title && <p>{block.title}</p>}
              {block.rows.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {block.rows.map((row, at) => (
                    <li key={`${row.label}|${at}`} data-testid="lessons-start-row" className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{row.label}</span>
                      <span className="ml-auto flex items-baseline gap-x-3 whitespace-nowrap">
                        <span className="text-slate-600" data-col="before">{lessonsStartSum(row.was)}</span>
                        <span aria-hidden="true" className="text-slate-500">→</span>
                        <span className="font-semibold" data-col="after">{lessonsStartSum(row.will)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {block.notes.map((note) => <p key={note} data-testid="lessons-start-note" className={block.rows.length > 0 || block.title ? "mt-1 text-slate-700" : ""}>{note}</p>)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The two tiles of the question (the same look as «Как добавить занятие»): no tile is chosen until the person chooses; the system does not guess. */
function QuestionTiles({ askText, choice, onChoose, invalid, tileRef }: { askText: string; choice: Choice | null; onChoose: (choice: Choice) => void; invalid: boolean; tileRef: React.Ref<HTMLButtonElement> }) {
  const tile = (value: Choice, title: string, ref?: React.Ref<HTMLButtonElement>) => (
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
 * Before saving the server is asked (`dry_run`, ONE asker for all the money windows: `useFormMoneyPreview` - the delay, the cancel, the order, the limit of the wait, «Повторить»): the day it took, the lessons that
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
  const question = state.question && state.question.askText && state.question.suggested ? state.question : null;
  const expected = state.date;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [date, setDate] = useState(() => (question ? "" : expected));
  /** The day the server took instead of the typed one (`from` typed, `to` taken and put into the field): the answer stands for the typed day - no second ask for the taken one. */
  const [snap, setSnap] = useState<{ from: string; to: string } | null>(null);
  const [asked, setAsked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changedText, setChangedText] = useState<string | null>(null);
  const [unknown, setUnknown] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [writeRefusal, setWriteRefusal] = useState<{ key: string; refusal: LessonsStartRefusal; needsRight: boolean } | null>(null);
  const savingRef = useRef(false);
  const firstTile = useRef<HTMLButtonElement>(null);
  const changedRetries = useRef(0);
  const expectedRef = useRef(expected);
  expectedRef.current = expected;
  const previousExpected = useRef(expected);
  const handled = useRef<unknown>(null);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  // the window starts again when it is opened (or for another group)
  useEffect(() => {
    if (!open) return;
    setSaving(false);
    savingRef.current = false;
    setVerifying(false);
    setChangedText(null);
    handled.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId]);
  // ... and what was chosen / typed is forgotten when the card behind reads ANOTHER start or another kind of the question (the words about the change stay)
  useEffect(() => {
    if (!open) return;
    setChoice(null);
    // the typed day of the edit view is kept when ANOTHER start is read behind it (the sums are asked again for it); a day nobody typed follows the start
    const was = previousExpected.current;
    setDate((typed) => (question ? "" : typed === "" || typed === was || was === expected ? expected : typed));
    previousExpected.current = expected;
    setSnap(null);
    setAsked(false);
    setWriteRefusal(null);
    setError(null);
    setUnknown(false);
    changedRetries.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId, expected, question === null]);

  const clearOutcome = () => { setError(null); setChangedText(null); setUnknown(false); setWriteRefusal(null); changedRetries.current = 0; };

  // what the server is asked: «Да» - the typed day (a day that is not earlier than the start is not asked: the window says so itself); «Нет» - the day it is now; «Изменить» - the typed day, when it is not the day it already is
  const probeDate = snap && snap.to === date ? snap.from : date;
  const notEarlier = Boolean(question) && choice === "yes" && date !== "" && date >= expected && !(snap && snap.to === date);
  const askedDate = question ? (choice === "yes" ? (notEarlier ? "" : probeDate) : choice === "no" ? expected : "") : probeDate !== "" && probeDate !== expected ? probeDate : "";
  const mode = question ? choice ?? "ask" : "edit";
  const answerSent: Choice | null = question ? choice : null;
  const key = open && askedDate ? `${mode}|${askedDate}|${expected}` : null;

  const { preview: hooked, retry } = useFormMoneyPreview(
    key,
    (signal) => orgApi.setLessonsStart(groupId, { date: askedDate, expected, answer: answerSent }, { dryRun: true, signal }),
    choice === "no" ? 0 : undefined,
  );

  // what the preview says: the answer (read by its shape), a refusal in the words of the server (ANY 409 with a code), the start changed meanwhile, or a failure
  const read = useMemo(() => (hooked.status === "ready" ? { answer: parseLessonsStartAnswer(hooked.answer), raw: hooked.answer } : null), [hooked]);
  const answer: LessonsStartAnswer | null = read?.answer ?? null;
  const failure = useMemo<unknown>(() => (hooked.status === "failed" ? hooked.error : read && !read.answer ? { status: 0, message: PROBE_FAILED_TEXT } : null), [hooked, read]);
  const verdict = useMemo(() => {
    if (!failure) return null;
    if (isIssuedNeedsRight(failure)) return { kind: "refusal" as const, needsRight: true, refusal: { code: null, message: refusalWords(failure), link: null } as LessonsStartRefusal };
    const said = lessonsStartRefusalOf(failure);
    if (said.code === LESSONS_START_CHANGED) return { kind: "changed" as const, message: said.message };
    const status = (failure as { status?: unknown }).status;
    if (said.code && (status === 409 || said.code.startsWith("LESSONS_START_"))) return { kind: "refusal" as const, needsRight: false, refusal: said };
    return { kind: "failed" as const };
  }, [failure]);

  // somebody changed the start meanwhile: the words of the server stand, the tile is forgotten, the card reads the start again and the window asks again - once (a server that keeps saying it is not asked in a loop)
  const startChanged = async (message: string, askAgain: boolean) => {
    setChangedText(message);
    setChoice(null);
    setSnap(null);
    setAsked(false);
    setWriteRefusal(null);
    let fresh: LessonsStart | null | void = null;
    try { fresh = await onChangedRef.current(); } catch { /* a failed read keeps what stands */ }
    // another start was read: the key of the ask changes by itself and the window asks again; the same start (or a read that failed): it is asked again here
    if (askAgain && changedRetries.current < 1 && !(fresh && fresh.date !== expectedRef.current)) { changedRetries.current += 1; retry(); }
  };
  useEffect(() => {
    if (hooked.status === "ready") { changedRetries.current = 0; return; }
    if (verdict?.kind === "changed" && handled.current !== hooked) { handled.current = hooked; void startChanged(verdict.message, true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hooked, verdict]);

  // the server took another day (earlier than the books, no lesson that day, the start that is now): the field takes it and the answer stands for it
  useEffect(() => {
    if (!answer || hooked.status !== "ready" || askedDate === "") return;
    if (choice !== "no" && answer.date !== askedDate && date === probeDate) { setSnap({ from: askedDate, to: answer.date }); setDate(answer.date); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hooked]);

  const probeRefusal = verdict?.kind === "refusal" ? verdict : null;
  const refusedNow = (writeRefusal && writeRefusal.key === key ? writeRefusal : null) ?? (probeRefusal ? { key: key ?? "", refusal: probeRefusal.refusal, needsRight: probeRefusal.needsRight } : null);
  const failedNow = verdict?.kind === "failed" ? failure : null;
  const shown = answer && !refusedNow ? { answer, raw: read?.raw } : null;
  const gate = useIssuedGate(key ?? "", shown?.raw ?? null);
  const shownDate = shown ? shown.answer.date : date;
  const waiting = key !== null && shown === null && refusedNow === null && failedNow === null && verdict?.kind !== "changed";
  /** The day the write carries: the day the person SAW worked out (the field holds the day the server took), «Нет» - the start that is now. */
  const writeDate = choice === "no" ? expected : date;
  const noop = question === null && (askedDate === "" ? date === expected : shownDate === expected);
  const blockedNotEarlier = Boolean(question) && choice === "yes" && (notEarlier || (shown !== null && shown.answer.date >= expected));

  const preview: EffectsPreview = failedNow ? { status: "failed", error: failedNow } : waiting ? { status: "loading" } : { status: "idle" };
  const sendable = shown !== null && refusedNow === null && !gate.unreadable && !blockedNotEarlier;
  const canSave = !unknown && !verifying && (question ? choice === null || sendable : sendable);
  const why = unknown ? `${LESSONS_START_UNKNOWN_TEXT}: нажмите «Повторить»`
    : noop ? "Начало занятий не изменилось"
    : question && choice === null ? null
    : blockedNotEarlier ? notEarlierWhy(expected)
    : date === "" && choice !== "no" ? "Укажите дату"
    : refusedNow || (shown && gate.unreadable) ? null
    : shown ? null
    : effectsWhyOff(preview) ?? EFFECTS_LOADING_TEXT;
  const disabled = !canSave || noop;

  const choose = (next: Choice) => {
    setChoice(next);
    setAsked(false);
    clearOutcome();
    // «Да»: the earliest day somebody pays from; coming back to «Да» keeps a day the person already typed
    if (next === "yes" && date === "") setDate(question?.suggested ?? "");
  };

  /** The line was cut / the server did not answer: the start is read back; equal to what was sent - it was saved, and the window says so. */
  const verify = async () => {
    setVerifying(true);
    setUnknown(false);
    let now: LessonsStart | null = null;
    try { now = await orgApi.lessonsStart(groupId); } catch { now = null; }
    setVerifying(false);
    if (lessonsStartLanded(now, { days: [writeDate, shownDate], expected, choice: answerSent })) {
      onSaved({ date: now?.date ?? shownDate, text: LESSONS_START_SAVED_TEXT });
      onClose();
      return;
    }
    setUnknown(true);
  };

  const save = async () => {
    if (saving || savingRef.current) return;
    if (question && choice === null) {
      setAsked(true);
      firstTile.current?.focus();
      return;
    }
    if (disabled || !key) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    setUnknown(false);
    try {
      const raw = await orgApi.setLessonsStart(groupId, { date: writeDate, expected, answer: answerSent, ...gate.body });
      const wrote = parseLessonsStartAnswer(raw);
      onSaved({ date: wrote?.date ?? writeDate, text: wrote?.savedText ?? LESSONS_START_SAVED_TEXT });
      onClose();
    } catch (cause) {
      if (gate.take(cause)) {
        // the list of the money handed out changed: the fresh block stands in the window, the sums are asked again, the person confirms the new list
        retry();
      } else if (isTransientApiError(cause)) {
        savingRef.current = false;
        setSaving(false);
        await verify();
      } else {
        const said = lessonsStartRefusalOf(cause, "Не удалось сохранить");
        const status = (cause as { status?: unknown }).status;
        if (said.code === LESSONS_START_CHANGED) void startChanged(said.message, !question);
        else if (isIssuedNeedsRight(cause)) { setWriteRefusal({ key, refusal: { code: null, message: refusalWords(cause), link: null }, needsRight: true }); retry(); }
        else if (said.code && (status === 409 || said.code.startsWith("LESSONS_START_"))) { setWriteRefusal({ key, refusal: said, needsRight: false }); retry(); }
        else setError(said.message);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const money = useMemo(() => shown?.answer.money ?? [], [shown]);
  const showDate = question ? choice === "yes" : true;

  return (
    <Modal
      open={open}
      title="Начало занятий"
      description={`Группа «${groupName}»`}
      onClose={onClose}
      busy={saving || verifying}
      size="md"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={gate.label("Сохранить")} submitFor="lessons-start-form" busy={saving || verifying} disabled={disabled} why={why} whyId="lessons-start-why" onCancel={onClose} testId="lessons-start-save" />}
    >
      <form id="lessons-start-form" onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-4 pb-2" noValidate>
        {changedText && <Notice variant="warning" role="status" compact testId="lessons-start-changed">{changedText}</Notice>}
        {question && <QuestionTiles askText={question.askText ?? ""} choice={choice} onChoose={choose} invalid={asked && choice === null} tileRef={firstTile} />}

        {showDate && (
          <div>
            <label htmlFor="lessons-start-date" className={LABEL}>Считать уроки с</label>
            <DateInput
              id="lessons-start-date"
              value={date}
              onChange={(next) => { clearOutcome(); setDate(next); }}
              className={FIELD}
              autoFocus={!question}
            />
            {shown?.answer.datesText && <p data-testid="lessons-start-dates" className="mt-1 text-xs leading-4 text-slate-500">{shown.answer.datesText}</p>}
            {shown?.answer.limitText && (
              <p data-testid="lessons-start-limit" className="mt-2 flex items-start gap-1.5 text-xs leading-4 text-slate-500">
                <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{shown.answer.limitText}</span>
              </p>
            )}
          </div>
        )}

        {/* a refusal stands ALONE: the yellow plate with the words of the server, no grey «Что изменится» round a thing that will not change */}
        {refusedNow && (refusedNow.needsRight
          ? <IssuedRefusal message={refusedNow.refusal.message} />
          : (
            <Notice variant="warning" role="alert" compact testId="lessons-start-refusal">
              <span className="[overflow-wrap:anywhere]" data-testid="lessons-start-refusal-text">{refusedNow.refusal.message}</span>
              {refusedNow.refusal.link && canOpenLink && (
                <Link href={refusedNow.refusal.link.href} data-testid="lessons-start-refusal-link" className="mt-1 block w-fit font-medium text-primary-700 hover:underline max-md:flex max-md:min-h-[44px] max-md:items-center">{refusedNow.refusal.link.text}</Link>
              )}
            </Notice>
          ))}
        {!refusedNow && key !== null && (waiting || failedNow !== null) && <MoneyEffectsBlock preview={preview} onRetry={retry} failedText={PROBE_FAILED_TEXT} />}
        {!refusedNow && shown && money.length > 0 && <LessonsStartMoney blocks={money} />}
        {!refusedNow && shown && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} />}

        {(unknown || verifying) && (
          <Notice variant="warning" role="alert" compact testId="lessons-start-unknown" action={unknown ? <Button type="button" variant="secondary" size="sm" onClick={() => { void verify(); }} data-testid="lessons-start-recheck">Повторить</Button> : undefined}>
            {unknown ? LESSONS_START_UNKNOWN_TEXT : "Проверяем, записалось ли…"}
          </Notice>
        )}
        {error && <Notice variant="error" compact testId="lessons-start-error">{error}</Notice>}
      </form>
    </Modal>
  );
}
