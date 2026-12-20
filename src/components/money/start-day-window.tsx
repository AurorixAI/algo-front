"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { Info } from "lucide-react";
import { isTransientApiError } from "@/lib/api";
import {
  lessonsStartRefusalOf,
  lessonsStartSum,
  notEarlierWhy,
  parseLessonsStartAnswer,
  type LessonsStartAnswer,
  type LessonsStartChoice,
  type LessonsStartMoneyBlock,
  type LessonsStartRefusal,
} from "@/lib/lessons-start";
import { isIssuedNeedsRight, refusalWords, type ConfirmDebt } from "@/lib/issued-debt";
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

/**
 * The ONE window of a day that the money counts from, for two screens: «Начало занятий» of a group (ALGO-95) and «Исправить „Оплату с“» of a student in a group (ALGO-101).
 * What is the same lives here and nowhere else: the field of the date (a day the server moved is put into the field), the probe (`dry_run`, ONE asker for all the money windows), the money by months,
 * the debt that appears, the refusal in the words of the server, the start that changed meanwhile, the write that did not answer.  What differs comes in by the props: the words, the ids of the test,
 * the calls of the server, the codes of the refusals and (only for «Начало занятий») the question with its two tiles.
 */
export const START_DAY_UNKNOWN_TEXT = "Не удалось узнать, записалось ли";
export const START_DAY_SAVED_TEXT = "Сохранено";
export const START_DAY_NOT_SAVED_TEXT = "Не сохранилось. Повторите";

const FIELD = "min-h-10 w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:border-primary-500";
const LABEL = "block text-xs font-semibold text-slate-700 mb-1";

export type StartDayChoice = LessonsStartChoice;

/** What a window tells its parent after a write: the day the money counts from now and the sentence of the server for the toast. */
export interface StartDaySaved { date: string; text: string }

/** The money of the probe: one block per month, the rows «было → станет» and the sentences under them (the words of the server, the numbers as they came). */
function StartDayMoney({ blocks, prefix }: { blocks: LessonsStartMoneyBlock[]; prefix: string }) {
  return (
    <section aria-label={EFFECTS_TITLE} data-testid={`${prefix}-money`} data-state="ready" className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-xs font-semibold text-slate-600">{EFFECTS_TITLE}</p>
        <ul className="space-y-1.5">
          {blocks.map((block, index) => (
            <li key={`${block.title}|${index}`} data-testid={`${prefix}-month`} className="text-sm text-slate-800">
              {block.title && <p>{block.title}</p>}
              {block.rows.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {block.rows.map((row, at) => (
                    <li key={`${row.label}|${at}`} data-testid={`${prefix}-row`} className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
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
              {block.notes.map((note) => <p key={note} data-testid={`${prefix}-note`} className={block.rows.length > 0 || block.title ? "mt-1 text-slate-700" : ""}>{note}</p>)}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** What a question is for the window: its words and the day «Да» puts into the field.  `null` - the window has no question («Изменить», «Оплата с»). */
export interface StartDayQuestion { askText: string; suggested: string }

export interface StartDayWindowProps<T> {
  open: boolean;
  /** The group / the membership the window is about: another one starts the window again. */
  scopeKey: string;
  title: string;
  description: string;
  /** «Считать уроки с» / «Оплата с». */
  dateLabel: string;
  /** The prefix of the ids and `data-testid` of the window («lessons-start», «pay-from»). */
  prefix: string;
  /** The day that stands now (the `expected` of the write). */
  expected: string;
  /** The reason of the shut button while the day is the one that already stands. */
  noopText: string;
  /** The refusal codes: the start changed meanwhile, and the prefix of every refusal of this window. */
  codes: { changed: string; prefix: string };
  question?: StartDayQuestion | null;
  /** The body carries `answer` (yes / no / null) beside the day: «Начало занятий» does, «Оплата с» has no such field. */
  carriesAnswer?: boolean;
  /** The two tiles of the question; `tileRef` is where the focus goes when the person presses «Сохранить» without an answer. */
  renderQuestion?: (view: { choice: StartDayChoice | null; choose: (choice: StartDayChoice) => void; invalid: boolean; tileRef: Ref<HTMLButtonElement> }) => ReactNode;
  /** The role has the page the link of a refusal leads to (the payroll of the owner). */
  canOpenLink: boolean;
  /** The header of the window already names the (only) student: the block of the debt does not name him a second time. */
  studentKnown?: boolean;
  /** The probe and the write: `dryRun` asks, nothing is written. */
  send: (body: { date: string; expected: string; answer?: StartDayChoice | null; confirmDebts?: ConfirmDebt[] }, options: { dryRun?: boolean; signal?: AbortSignal }) => Promise<unknown>;
  /** The day the money counts from, read AGAIN (a write that did not answer: was it written?).  `null` - could not be read. */
  readBack: () => Promise<T | null>;
  /** Is what was read back the day that was sent? */
  landed: (read: T | null, sent: { days: string[]; expected: string; choice: StartDayChoice | null }) => boolean;
  dayOf: (read: T) => string;
  onClose: () => void;
  onSaved: (saved: StartDaySaved) => void;
  /** The start is not the one the person saw: the screen behind reads it again (the window waits for that once and asks again). */
  onChanged: () => Promise<{ date: string } | null | void> | void;
}

export function StartDayWindow<T>({
  open, scopeKey, title, description, dateLabel, prefix, expected, noopText, codes, question = null, carriesAnswer = false, renderQuestion, canOpenLink, studentKnown = false, send, readBack, landed, dayOf, onClose, onSaved, onChanged,
}: StartDayWindowProps<T>) {
  const [choice, setChoice] = useState<StartDayChoice | null>(null);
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
  /** The words of the last refusal of the WRITE: they stay in the window after a good new probe opened the button (the person sees why the first press did nothing), until he types, chooses or presses again. */
  const [writeWords, setWriteWords] = useState<{ refusal: LessonsStartRefusal; needsRight: boolean } | null>(null);
  const savingRef = useRef(false);
  const firstTile = useRef<HTMLButtonElement>(null);
  const changedRetries = useRef(0);
  const expectedRef = useRef(expected);
  expectedRef.current = expected;
  const previousExpected = useRef(expected);
  const handled = useRef<unknown>(null);
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;

  // the window starts again when it is opened (or for another group / membership)
  useEffect(() => {
    // closed: the typed day is forgotten AT ONCE, so the next opening already paints the day that stands (no flash of the abandoned day)
    if (!open) { setDate(question ? "" : expectedRef.current); setChoice(null); setSnap(null); return; }
    setSaving(false);
    savingRef.current = false;
    setVerifying(false);
    setChangedText(null);
    handled.current = null;
    // a window that is opened again holds the day that stands now, not the day that was typed and left last time
    setDate(question ? "" : expected);
    previousExpected.current = expected;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scopeKey]);
  // ... and what was chosen / typed is forgotten when the screen behind reads ANOTHER day or another kind of the question (the words about the change stay)
  useEffect(() => {
    if (!open) return;
    setChoice(null);
    // the typed day of the edit view is kept when ANOTHER day is read behind it (the sums are asked again for it); a day nobody typed follows the day that stands
    const was = previousExpected.current;
    setDate((typed) => (question ? "" : typed === "" || typed === was || was === expected ? expected : typed));
    previousExpected.current = expected;
    setSnap(null);
    setAsked(false);
    setWriteRefusal(null);
    setWriteWords(null);
    setError(null);
    setUnknown(false);
    changedRetries.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scopeKey, expected, question === null]);

  const clearOutcome = () => { setError(null); setChangedText(null); setUnknown(false); setWriteRefusal(null); setWriteWords(null); changedRetries.current = 0; };

  // what the server is asked: «Да» - the typed day (a day that is not earlier than the day that stands is not asked: the window says so itself); «Нет» - the day it is now; no question - the typed day, when it is not the day it already is
  const probeDate = snap && snap.to === date ? snap.from : date;
  const notEarlier = Boolean(question) && choice === "yes" && date !== "" && date >= expected && !(snap && snap.to === date);
  const askedDate = question ? (choice === "yes" ? (notEarlier ? "" : probeDate) : choice === "no" ? expected : "") : probeDate !== "" && probeDate !== expected ? probeDate : "";
  const mode = question ? choice ?? "ask" : "edit";
  const answerSent: StartDayChoice | null = question ? choice : null;
  const key = open && askedDate ? `${mode}|${askedDate}|${expected}` : null;
  /** The body of the probe and of the write. */
  const bodyOf = (day: string) => (carriesAnswer ? { date: day, expected, answer: answerSent } : { date: day, expected });

  const { preview: hooked, retry } = useFormMoneyPreview(
    key,
    (signal) => send(bodyOf(askedDate), { dryRun: true, signal }),
    choice === "no" ? 0 : undefined,
  );

  // what the preview says: the answer (read by its shape), a refusal in the words of the server (ANY 409 with a code), the day changed meanwhile, or a failure
  const read = useMemo(() => (hooked.status === "ready" ? { answer: parseLessonsStartAnswer(hooked.answer), raw: hooked.answer } : null), [hooked]);
  const answer: LessonsStartAnswer | null = read?.answer ?? null;
  const failure = useMemo<unknown>(() => (hooked.status === "failed" ? hooked.error : read && !read.answer ? { status: 0, message: PROBE_FAILED_TEXT } : null), [hooked, read]);
  const verdict = useMemo(() => {
    if (!failure) return null;
    if (isIssuedNeedsRight(failure)) return { kind: "refusal" as const, needsRight: true, refusal: { code: null, message: refusalWords(failure), link: null } as LessonsStartRefusal };
    const said = lessonsStartRefusalOf(failure);
    if (said.code === codes.changed) return { kind: "changed" as const, message: said.message };
    const status = (failure as { status?: unknown }).status;
    if ((said.code && (status === 409 || said.code.startsWith(codes.prefix))) || status === 403) return { kind: "refusal" as const, needsRight: false, refusal: said };
    return { kind: "failed" as const };
  }, [failure, codes.changed, codes.prefix]);

  // somebody changed the day meanwhile: the words of the server stand, the tile is forgotten, the screen behind reads the day again and the window asks again - once (a server that keeps saying it is not asked in a loop)
  const startChanged = async (message: string, askAgain: boolean) => {
    setChangedText(message);
    setChoice(null);
    setSnap(null);
    setAsked(false);
    setWriteRefusal(null);
    let fresh: { date: string } | null | void = null;
    try { fresh = await onChangedRef.current(); } catch { /* a failed read keeps what stands */ }
    // another day was read: the key of the ask changes by itself and the window asks again; the same day (or a read that failed): it is asked again here
    if (askAgain && changedRetries.current < 1 && !(fresh && fresh.date !== expectedRef.current)) { changedRetries.current += 1; retry(); }
  };
  useEffect(() => {
    if (hooked.status === "ready") { changedRetries.current = 0; return; }
    if (verdict?.kind === "changed" && handled.current !== hooked) { handled.current = hooked; void startChanged(verdict.message, true); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hooked, verdict]);

  // the server took another day (earlier than the books, no lesson that day, the day that stands): the field takes it and the answer stands for it
  useEffect(() => {
    if (!answer || hooked.status !== "ready" || askedDate === "") return;
    if (choice !== "no" && answer.date !== askedDate && date === probeDate) { setSnap({ from: askedDate, to: answer.date }); setDate(answer.date); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hooked]);

  // a refusal of the WRITE stands until the probe asked again after it is answered: a good answer opens the button (a refusal that lasts is returned by the probe itself)
  useEffect(() => { if (hooked.status === "ready") setWriteRefusal(null); }, [hooked]);

  const probeRefusal = verdict?.kind === "refusal" ? verdict : null;
  const refusedNow = (writeRefusal && writeRefusal.key === key ? writeRefusal : null) ?? (probeRefusal ? { key: key ?? "", refusal: probeRefusal.refusal, needsRight: probeRefusal.needsRight } : null);
  const failedNow = verdict?.kind === "failed" ? failure : null;
  const shown = answer && !refusedNow ? { answer, raw: read?.raw } : null;
  const gate = useIssuedGate(key ?? "", shown?.raw ?? null);
  const shownDate = shown ? shown.answer.date : date;
  const waiting = key !== null && shown === null && refusedNow === null && failedNow === null && verdict?.kind !== "changed";
  /** The day the write carries: the day the person SAW worked out (the field holds the day the server took), «Нет» - the day that stands now. */
  const writeDate = choice === "no" ? expected : date;
  const noop = question === null && (askedDate === "" ? date === expected : shownDate === expected);
  const blockedNotEarlier = Boolean(question) && choice === "yes" && (notEarlier || (shown !== null && shown.answer.date >= expected));

  const preview: EffectsPreview = failedNow ? { status: "failed", error: failedNow } : waiting ? { status: "loading" } : { status: "idle" };
  const sendable = shown !== null && refusedNow === null && !gate.unreadable && !blockedNotEarlier;
  const canSave = !unknown && !verifying && (question ? choice === null || sendable : sendable);
  const why = unknown ? `${START_DAY_UNKNOWN_TEXT}: нажмите «Повторить»`
    : noop ? noopText
    : question && choice === null ? null
    : blockedNotEarlier ? notEarlierWhy(expected)
    : date === "" && choice !== "no" ? "Укажите дату"
    : refusedNow || (shown && gate.unreadable) ? null
    : shown ? null
    : effectsWhyOff(preview) ?? EFFECTS_LOADING_TEXT;
  const disabled = !canSave || noop;

  const choose = (next: StartDayChoice) => {
    setChoice(next);
    setAsked(false);
    clearOutcome();
    // «Да»: the earliest day somebody pays from; coming back to «Да» keeps a day the person already typed
    if (next === "yes" && date === "") setDate(question?.suggested ?? "");
  };

  /** The line was cut / the server did not answer: the day is read back; equal to what was sent - it was saved, and the window says so. */
  const verify = async () => {
    setVerifying(true);
    setUnknown(false);
    let now: T | null = null;
    try { now = await readBack(); } catch { now = null; }
    setVerifying(false);
    if (landed(now, { days: [writeDate, shownDate], expected, choice: answerSent })) {
      onSaved({ date: now ? dayOf(now) : shownDate, text: START_DAY_SAVED_TEXT });
      onClose();
      return;
    }
    // the read WORKED and it is not the day that was sent: the write did not happen - say so, the button is open (a repeat is safe: the server checks `expected`);
    // only a read that failed leaves the person without an answer
    if (now !== null) { setError(START_DAY_NOT_SAVED_TEXT); return; }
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
    setWriteWords(null);
    try {
      const raw = await send({ ...bodyOf(writeDate), ...gate.body }, {});
      const wrote = parseLessonsStartAnswer(raw);
      onSaved({ date: wrote?.date ?? writeDate, text: wrote?.savedText ?? START_DAY_SAVED_TEXT });
      onClose();
    } catch (cause) {
      if (gate.take(cause)) {
        // the list of the money handed out changed: the fresh block stands in the window, the sums are asked again, the person confirms the new list
        retry();
      } else if ((cause as { nothingWritten?: unknown }).nothingWritten === true) {
        // the server says itself that nothing was written: its words, the button is open, nothing is read back
        setError(lessonsStartRefusalOf(cause, START_DAY_NOT_SAVED_TEXT).message);
      } else if (isTransientApiError(cause)) {
        savingRef.current = false;
        setSaving(false);
        await verify();
      } else {
        const said = lessonsStartRefusalOf(cause, "Не удалось сохранить");
        const status = (cause as { status?: unknown }).status;
        if (said.code === codes.changed) void startChanged(said.message, !question);
        else if (isIssuedNeedsRight(cause)) { const refusal = { code: null, message: refusalWords(cause), link: null }; setWriteRefusal({ key, refusal, needsRight: true }); setWriteWords({ refusal, needsRight: true }); retry(); }
        else if ((said.code && (status === 409 || said.code.startsWith(codes.prefix))) || status === 403) { setWriteRefusal({ key, refusal: said, needsRight: false }); setWriteWords({ refusal: said, needsRight: false }); retry(); }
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
      title={title}
      description={description}
      onClose={onClose}
      busy={saving || verifying}
      size="md"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={gate.label("Сохранить")} submitFor={`${prefix}-form`} busy={saving || verifying} disabled={disabled} why={why} whyId={`${prefix}-why`} onCancel={onClose} testId={`${prefix}-save`} />}
    >
      <form id={`${prefix}-form`} onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-4 pb-2" noValidate>
        {changedText && <Notice variant="warning" role="status" compact testId={`${prefix}-changed`}>{changedText}</Notice>}
        {question && renderQuestion?.({ choice, choose, invalid: asked && choice === null, tileRef: firstTile })}

        {showDate && (
          <div>
            <label htmlFor={`${prefix}-date`} className={LABEL}>{dateLabel}</label>
            <DateInput
              id={`${prefix}-date`}
              value={date}
              onChange={(next) => { clearOutcome(); setDate(next); }}
              className={FIELD}
              autoFocus={!question}
            />
            {shown?.answer.datesText && <p data-testid={`${prefix}-dates`} className="mt-1 text-xs leading-4 text-slate-500">{shown.answer.datesText}</p>}
            {shown?.answer.limitText && (
              <p data-testid={`${prefix}-limit`} className="mt-2 flex items-start gap-1.5 text-xs leading-4 text-slate-500">
                <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{shown.answer.limitText}</span>
              </p>
            )}
          </div>
        )}

        {/* a refusal stands ALONE: the yellow plate with the words of the server, no grey «Что изменится» round a thing that will not change */}
        {(refusedNow ?? writeWords) && ((refusedNow ?? writeWords)!.needsRight
          ? <IssuedRefusal message={(refusedNow ?? writeWords)!.refusal.message} />
          : (
            <Notice variant="warning" role="alert" compact testId={`${prefix}-refusal`}>
              <span className="[overflow-wrap:anywhere]" data-testid={`${prefix}-refusal-text`}>{(refusedNow ?? writeWords)!.refusal.message}</span>
              {(refusedNow ?? writeWords)!.refusal.link && canOpenLink && (
                <Link href={(refusedNow ?? writeWords)!.refusal.link!.href} data-testid={`${prefix}-refusal-link`} className="mt-1 block w-fit font-medium text-primary-700 hover:underline max-md:flex max-md:min-h-[44px] max-md:items-center">{(refusedNow ?? writeWords)!.refusal.link!.text}</Link>
              )}
            </Notice>
          ))}
        {!refusedNow && key !== null && (waiting || failedNow !== null) && <MoneyEffectsBlock preview={preview} onRetry={retry} failedText={PROBE_FAILED_TEXT} />}
        {!refusedNow && shown && money.length > 0 && <StartDayMoney blocks={money} prefix={prefix} />}
        {!refusedNow && shown && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} studentKnown={studentKnown} />}

        {(unknown || verifying) && (
          <Notice variant="warning" role="alert" compact testId={`${prefix}-unknown`} action={unknown ? <Button type="button" variant="secondary" size="sm" onClick={() => { void verify(); }} data-testid={`${prefix}-recheck`}>Повторить</Button> : undefined}>
            {unknown ? START_DAY_UNKNOWN_TEXT : "Проверяем, записалось ли…"}
          </Notice>
        )}
        {error && <Notice variant="error" compact testId={`${prefix}-error`}>{error}</Notice>}
      </form>
    </Modal>
  );
}
