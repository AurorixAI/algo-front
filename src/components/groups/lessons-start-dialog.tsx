"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Info } from "lucide-react";
import { orgApi } from "@/lib/api";
import {
  LESSONS_START_CHANGED,
  lessonsStartRefusalOf,
  lessonsStartSum,
  parseLessonsStartAnswer,
  type LessonsStart,
  type LessonsStartAnswer,
  type LessonsStartMoneyBlock,
  type LessonsStartRefusal,
} from "@/lib/lessons-start";
import { isIssuedNeedsRight, refusalWords } from "@/lib/issued-debt";
import { EFFECTS_LOADING_TEXT, EFFECTS_TITLE, PROBE_FAILED_TEXT } from "@/lib/money-effects";
import { effectsWhyOff, type EffectsPreview } from "@/lib/money-preview";
import { createRequestSequence } from "@/lib/request-sequence";
import { useIssuedGate } from "@/lib/use-issued-gate";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { DateInput } from "@/components/ui/date-input";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";

/** Wait this long after the last keystroke before asking the server what the date would change. */
const PROBE_DEBOUNCE_MS = 350;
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

type Choice = "yes" | "no";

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
 *  - WITH the question (`state.question`): «Группа занималась до 15.01?» - two tiles, no answer chosen; «Да» puts `suggested` into «Считать уроки с», «Нет» writes the answer (the same PUT with `date = expected`);
 *  - WITHOUT it («Изменить»): the field and what the date changes.
 * Before saving the server is asked (`dry_run`): the day it took, the lessons that appear or leave the journal, the money «было → станет» and the debt of money already handed out.  «Сохранить» stays shut while the answer
 * is not here, failed or refused (spec 85): the window writes only what the person saw worked out; an old answer never wins over a newer one (a sequence of the asks, the key of the answer).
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
  /** 409 `LESSONS_START_CHANGED`: the start is not the one the person saw - the card reads it again. */
  onChanged: () => void;
}) {
  const question = state.question && state.question.askText && state.question.suggested ? state.question : null;
  const expected = state.date;
  const [choice, setChoice] = useState<Choice | null>(null);
  const [date, setDate] = useState("");
  const [asked, setAsked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [changedText, setChangedText] = useState<string | null>(null);
  const [probe, setProbe] = useState<{ key: string; answer: LessonsStartAnswer; raw: unknown } | null>(null);
  const [failure, setFailure] = useState<{ key: string; error: unknown } | null>(null);
  const [refusal, setRefusal] = useState<{ key: string; refusal: LessonsStartRefusal; needsRight: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [nonce, setNonce] = useState(0);
  const sequence = useRef(createRequestSequence());
  const probeRef = useRef(probe);
  probeRef.current = probe;
  const savingRef = useRef(false);
  const firstTile = useRef<HTMLButtonElement>(null);

  // the window starts again when it is opened (or for another group), not when the card behind it reads the start again
  useEffect(() => {
    if (!open) return;
    setChoice(null);
    setDate(question ? "" : expected);
    setAsked(false);
    setSaving(false);
    savingRef.current = false;
    setError(null);
    setChangedText(null);
    setProbe(null);
    setFailure(null);
    setRefusal(null);
    setChecking(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId]);

  // what the server is asked: «Да» - the typed day; «Нет» - the day it is now (`date = expected`: «раньше не занималась»); «Изменить» - the typed day, when it is not the day it already is
  const askedDate = question ? (choice === "yes" ? date : choice === "no" ? expected : "") : date !== "" && date !== expected ? date : "";
  const mode = question ? choice ?? "ask" : "edit";
  const key = askedDate ? `${mode}|${askedDate}|${expected}` : "";

  useEffect(() => {
    if (!open || !key) { setChecking(false); return undefined; }
    // the answer is already here (the server moved the day and the field took it): nothing to ask
    if (probeRef.current && probeRef.current.key === key) { setChecking(false); return undefined; }
    const token = sequence.current.next();
    const controller = new AbortController();
    setChecking(true);
    setFailure(null);
    setRefusal(null);
    const timer = setTimeout(() => {
      orgApi.setLessonsStart(groupId, { date: askedDate, expected }, { dryRun: true, signal: controller.signal })
        .then((raw) => {
          if (!sequence.current.isCurrent(token)) return;
          const answer = parseLessonsStartAnswer(raw);
          if (!answer) { setProbe(null); setFailure({ key, error: { status: 0, message: PROBE_FAILED_TEXT } }); setChecking(false); return; }
          // the server took another day (earlier than the books, no lesson that day): the field takes it and the answer stands for it
          if (answer.date !== askedDate && choice !== "no") {
            setProbe({ key: `${mode}|${answer.date}|${expected}`, answer, raw });
            setDate(answer.date);
          } else {
            setProbe({ key, answer, raw });
          }
          setChecking(false);
        })
        .catch((cause) => {
          if (!sequence.current.isCurrent(token)) return;
          setProbe(null);
          setChecking(false);
          if (isIssuedNeedsRight(cause)) { setRefusal({ key, refusal: { code: null, message: refusalWords(cause), link: null }, needsRight: true }); return; }
          const said = lessonsStartRefusalOf(cause);
          if (said.code === LESSONS_START_CHANGED) { setChangedText(said.message); onChanged(); return; }
          if (said.code && said.code.startsWith("LESSONS_START_")) { setRefusal({ key, refusal: said, needsRight: false }); return; }
          setFailure({ key, error: cause });
        });
    }, choice === "no" ? 0 : PROBE_DEBOUNCE_MS);
    return () => { clearTimeout(timer); controller.abort(); sequence.current.next(); };
    // `key` stands for the asked day, the way and the start the person saw
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId, key, nonce]);

  const shown = probe && probe.key === key ? probe : null;
  const refusedNow = refusal && refusal.key === key ? refusal : null;
  const failedNow = failure && failure.key === key ? failure : null;
  const gate = useIssuedGate(key, shown?.raw ?? null);
  const waiting = key !== "" && shown === null && refusedNow === null && failedNow === null;
  const noop = question === null && askedDate === "" && date === expected;

  const preview: EffectsPreview = failedNow ? { status: "failed", error: failedNow.error } : waiting ? { status: "loading" } : { status: "idle" };
  const canSave = question
    ? choice === null || (shown !== null && refusedNow === null && !gate.unreadable)
    : shown !== null && refusedNow === null && !gate.unreadable && !checking;
  const why = noop ? "Начало занятий не изменилось"
    : question && choice === null ? null
    : date === "" && choice !== "no" ? "Укажите дату"
    : refusedNow || (shown && gate.unreadable) ? null
    : shown ? null
    : effectsWhyOff(preview) ?? EFFECTS_LOADING_TEXT;
  const disabled = !canSave || noop;

  const choose = (next: Choice) => {
    setChoice(next);
    setAsked(false);
    setError(null);
    setChangedText(null);
    // «Да»: the earliest day somebody pays from; coming back to «Да» keeps a day the person already typed
    if (next === "yes" && date === "") setDate(question?.suggested ?? "");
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
    try {
      const raw = await orgApi.setLessonsStart(groupId, { date: askedDate, expected, ...gate.body });
      const answer = parseLessonsStartAnswer(raw);
      onSaved({ date: answer?.date ?? askedDate, text: answer?.savedText ?? "Сохранено" });
      onClose();
    } catch (cause) {
      if (gate.take(cause)) {
        // the list of the money handed out changed: the fresh block stands in the window, the person confirms the new list
      } else {
        const said = lessonsStartRefusalOf(cause, "Не удалось сохранить");
        if (said.code === LESSONS_START_CHANGED) { setChangedText(said.message); onChanged(); }
        else if (said.code && said.code.startsWith("LESSONS_START_")) setRefusal({ key, refusal: said, needsRight: false });
        else if (isIssuedNeedsRight(cause)) setRefusal({ key, refusal: { code: null, message: refusalWords(cause), link: null }, needsRight: true });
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
      busy={saving}
      size="md"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={gate.label("Сохранить")} submitFor="lessons-start-form" busy={saving} disabled={disabled} why={why} whyId="lessons-start-why" onCancel={onClose} testId="lessons-start-save" />}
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
              onChange={(next) => { setError(null); setChangedText(null); setDate(next); }}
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
        {!refusedNow && key !== "" && ((waiting && choice !== "no") || failedNow) && <MoneyEffectsBlock preview={preview} onRetry={() => setNonce((value) => value + 1)} failedText={PROBE_FAILED_TEXT} />}
        {!refusedNow && shown && choice !== "no" && money.length > 0 && <LessonsStartMoney blocks={money} />}
        {!refusedNow && shown && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} />}

        {error && <Notice variant="error" compact testId="lessons-start-error">{error}</Notice>}
      </form>
    </Modal>
  );
}
