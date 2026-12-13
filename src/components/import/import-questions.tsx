"use client";

/**
 * ALGO-80 step 4 (the mock v7, frames t1-t8): the questions of the import window and the line «Считаем теми же учениками».
 * The screen draws the words of the server (titles, comparisons, options, results, notes, summaries, states) and takes the answers; the counters, the skipped, the warnings and the next
 * questions come back from the server after every answer (`lib/import-questions.ts`) - nothing is added up here.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { ImportPresumed, ImportPresumedTexts, ImportQuestion } from "@/lib/ops-b-types";
import { pluralRu } from "@/lib/plural";
import {
  BY_ONE, answerKey, hasRowChoices, secondStepOf,
  type LocalAnswer, type LocalAnswers, type RowOverrides,
} from "@/lib/import-questions";
import { RadioCard } from "@/components/ui/radio-card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The words of the screen's own frame (everything else is the server's). */
export const QUESTIONS_TITLE = "Нужно ваше решение";
export const QUESTION_EDIT = "Изменить";
export const QUESTIONS_MORE = "Ещё";
export const PRESUMED_SEARCH = "Найти по имени";
export const PRESUMED_OTHER = "Другой ученик";
export const PRESUMED_CANCEL = "Отменить";
export const QUESTIONS_LEFT = "Осталось ответить";
export const QUESTIONS_NEXT = "К следующему вопросу";
export const WARNINGS_FOLDED = "Предупреждения";
export const RECALC_RETRY = "Повторить";

const QUESTION_FORMS: [string, string, string] = ["вопрос", "вопроса", "вопросов"];
export const questionsHeading = (n: number): string => `${QUESTIONS_TITLE} · ${n} ${pluralRu(n, QUESTION_FORMS)}`;

const BULK_SHOWN = 4;
const PRESUMED_SHOWN = 5;

function OptionGroup({ name, labelledBy, options, value, onPick }: {
  name: string;
  labelledBy: string;
  options: Array<{ key: string; label: string; hint?: string }>;
  value: string | undefined;
  onPick: (key: string) => void;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="space-y-2">
      {options.map((option) => (
        <RadioCard key={option.key} name={name} value={option.key} checked={value === option.key} onChange={() => onPick(option.key)} hint={option.hint || undefined}>
          {option.label}
        </RadioCard>
      ))}
    </div>
  );
}

/** The rows of a bulk question: «Азиз Рахимов · Физика 9 → Английский 9» with a switch; the first four, «Ещё N» opens the rest in the flow. */
function BulkRows({ question, selected, onToggle }: { question: ImportQuestion; selected: number[]; onToggle: (row: number, on: boolean) => void }) {
  const [all, setAll] = useState(false);
  const items = question.items ?? [];
  const shown = all ? items : items.slice(0, BULK_SHOWN);
  return (
    <div data-testid="import-bulk-rows">
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {shown.map((item) => (
          <li key={item.row} className="flex min-h-11 items-center justify-between gap-3 py-1 text-sm text-slate-800">
            <span id={`${question.id}-r${item.row}`} className="min-w-0 [overflow-wrap:anywhere]">{item.full_name} · {item.from_groups.join(", ")} → {item.to_group}</span>
            <Switch checked={selected.includes(item.row)} ariaLabelledBy={`${question.id}-r${item.row}`} onChange={(on) => onToggle(item.row, on)} />
          </li>
        ))}
      </ul>
      {!all && items.length > BULK_SHOWN && (
        <Button type="button" variant="secondary" size="md" className="mt-2 min-h-11 max-md:min-h-11" aria-expanded={false} onClick={() => setAll(true)}>{QUESTIONS_MORE} {items.length - BULK_SHOWN}</Button>
      )}
    </div>
  );
}

function CardHeader({ question, id }: { question: ImportQuestion; id: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h5 id={id} className="min-w-0 text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{question.title}</h5>
      {question.subtitle && <span className="shrink-0 text-xs text-slate-600">{question.subtitle}</span>}
    </div>
  );
}

function Compare({ lines }: { lines: NonNullable<ImportQuestion["compare"]> }) {
  if (lines.length === 0) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs leading-4 text-slate-700">
      {lines.map((line, index) => (
        <div key={index} className="contents">
          <dt className="text-slate-600">{line.label}</dt>
          <dd className="[overflow-wrap:anywhere]">{line.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One open question: the comparison, the question, the options as rows; a second step inside the same card; the line of the result and the grey notes under it. */
function OpenCard({ question, answer, onChange }: { question: ImportQuestion; answer: LocalAnswer | undefined; onChange: (next: LocalAnswer) => void }) {
  const ids = useId();
  const titleId = `${ids}-t`;
  const questionId = `${ids}-q`;
  const step = secondStepOf(question, answer);
  const key = answerKey(question, answer);
  const result = key ? question.result_lines?.[key] : undefined;
  const note = key ? question.note_lines?.[key] : undefined;
  const byOne = question.kind === "second_group_bulk" && answer?.choice === BY_ONE;
  const rowChoices = question.row_choices ?? [];
  const stateLine = <p data-testid="import-question-state" className="text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{question.state_text}</p>;

  const pickFirst = (choice: string) => {
    if (choice === answer?.choice) return;
    onChange(choice === BY_ONE && question.kind === "second_group_bulk" ? { choice, selected_rows: [] } : { choice });
  };

  return (
    <div className="space-y-3">
      <CardHeader question={question} id={titleId} />
      <Compare lines={question.compare ?? []} />
      <p id={questionId} className="text-sm font-semibold leading-5 text-slate-900">{question.question}</p>
      {hasRowChoices(question) ? (
        <div className="space-y-3">
          {rowChoices.map((rowChoice) => {
            const labelId = `${ids}-row${rowChoice.row}`;
            return (
              <div key={rowChoice.row}>
                <p id={labelId} className="mb-1.5 text-sm font-semibold leading-5 text-slate-900">{rowChoice.label}</p>
                <OptionGroup
                  name={`${ids}-row${rowChoice.row}`}
                  labelledBy={labelId}
                  options={rowChoice.options}
                  value={answer?.picks?.[rowChoice.row]}
                  onPick={(pick) => onChange({ picks: { ...(answer?.picks ?? {}), [rowChoice.row]: pick } })}
                />
              </div>
            );
          })}
        </div>
      ) : (
        <OptionGroup name={`${ids}-first`} labelledBy={questionId} options={question.options} value={answer?.choice} onPick={pickFirst} />
      )}
      {byOne && question.state_text && stateLine}
      {byOne && (
        <BulkRows
          question={question}
          selected={answer?.selected_rows ?? []}
          onToggle={(row, on) => {
            const now = new Set(answer?.selected_rows ?? []);
            if (on) now.add(row); else now.delete(row);
            onChange({ choice: BY_ONE, selected_rows: [...now] });
          }}
        />
      )}
      {step && (
        <div className="space-y-2 border-t border-primary-100 pt-3" data-testid="import-second-step">
          <p id={`${ids}-s`} className="text-sm font-semibold leading-5 text-slate-900">{step.question}</p>
          <OptionGroup name={`${ids}-second`} labelledBy={`${ids}-s`} options={step.options} value={answer?.second_step} onPick={(pick) => onChange({ choice: answer?.choice, second_step: pick })} />
        </div>
      )}
      {question.state_text && !byOne && stateLine}
      {result && !question.state_text && <p data-testid="import-question-result" className="text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{result}</p>}
      {note && <p data-testid="import-question-note" className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{note}</p>}
    </div>
  );
}

/**
 * A question: open until the server says it is answered, then ONE line with its `summary` and «Изменить» (on the same place).  A card whose answer needs the person's eyes - a note under it
 * (two students with one name), the switches of «по одному», a choice per row - stays open (`held`) until he answers another question or goes on with «К следующему вопросу»: a card that
 * folds under the pointer would move the next one away between the press and the release.  When the card folds under the focus, the focus goes to «Изменить».
 */
export function QuestionCard({ question, answer, editing, held, onChange, onEdit }: {
  question: ImportQuestion;
  answer: LocalAnswer | undefined;
  editing: boolean;
  held: boolean;
  onChange: (next: LocalAnswer) => void;
  onEdit: () => void;
}) {
  const focusInside = useRef(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const wantsFocus = useRef(false);
  const folded = question.answered && !editing && !held;

  useLayoutEffect(() => {
    if (folded && focusInside.current) { editButton.current?.focus(); focusInside.current = false; }
    if (!folded && wantsFocus.current) {
      wantsFocus.current = false;
      card.current?.querySelector<HTMLElement>("input, button")?.focus();
    }
  }, [folded]);

  if (folded) {
    const key = hasRowChoices(question) ? "partition" : answerKey(question, answer);
    const text = (key && question.summary?.[key]) || question.title;
    return (
      <div data-testid="import-question-folded" data-question-id={question.id} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1 text-sm leading-5 text-slate-800">
        <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
        <Button ref={editButton} type="button" variant="ghost" size="md" className="-mr-2 min-h-11 max-md:min-h-11 shrink-0 text-primary-700" aria-label={`${QUESTION_EDIT}: ${question.title}`} onClick={() => { wantsFocus.current = true; onEdit(); }}>{QUESTION_EDIT}</Button>
      </div>
    );
  }
  return (
    <section
      ref={card}
      data-testid="import-question"
      data-question-id={question.id}
      data-kind={question.kind}
      data-answered={question.answered ? "true" : "false"}
      onFocus={() => { focusInside.current = true; }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusInside.current = false; }}
      className="rounded-2xl border border-primary-100 bg-primary-50/60 p-3 sm:p-4"
    >
      <OpenCard question={question} answer={answer} onChange={onChange} />
    </section>
  );
}

/** The section «Нужно ваше решение · N вопросов»: the cards of the server in its order. */
export function QuestionsSection({ questions, answers, editing, held, onAnswer, onEdit }: {
  questions: ImportQuestion[];
  answers: LocalAnswers;
  editing: ReadonlySet<string>;
  /** The id of the card kept open after its answer (see `QuestionCard`). */
  held: string | null;
  onAnswer: (question: ImportQuestion, next: LocalAnswer) => void;
  onEdit: (id: string) => void;
}) {
  const heading = useId();
  const section = useRef<HTMLElement>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const hadFocus = useRef(false);
  // A question that gave its place to others («Решить по одному»: one block became the cards of its students): the person who was working in the section goes on in the first card that appeared (SPEC 22.8).
  useLayoutEffect(() => {
    const known = knownIds.current;
    knownIds.current = new Set(questions.map((question) => question.id));
    if (!known || !hadFocus.current) return;
    const appeared = questions.find((question) => !known.has(question.id) && !question.answered);
    if (!appeared) return;
    section.current?.querySelector<HTMLElement>(`[data-testid="import-question"][data-question-id="${appeared.id}"] input, [data-testid="import-question"][data-question-id="${appeared.id}"] button`)?.focus({ preventScroll: false });
  }, [questions]);
  if (questions.length === 0) return null;
  return (
    <section
      ref={section}
      data-testid="import-questions"
      aria-labelledby={heading}
      className="space-y-2"
      onFocus={() => { hadFocus.current = true; }}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) hadFocus.current = false; }}
    >
      <h4 id={heading} className="text-sm font-semibold text-slate-600">{questionsHeading(questions.length)}</h4>
      <div className="space-y-3">
        {questions.map((question) => (
          <QuestionCard
            key={question.id}
            question={question}
            answer={answers[question.id]}
            editing={editing.has(question.id)}
            held={held === question.id}
            onChange={(next) => onAnswer(question, next)}
            onEdit={() => onEdit(question.id)}
          />
        ))}
      </div>
    </section>
  );
}

/** «Считаем теми же учениками: N» - folded; open: the search by name, the explanation, the rows with «Другой ученик» / «Отменить», «Ещё N» opens the rest in the flow. Every text of it is the server's. */
export function PresumedFold({ presumed, texts, overrides, onToggle }: {
  presumed: ImportPresumed[];
  texts: ImportPresumedTexts;
  overrides: RowOverrides;
  onToggle: (row: number, other: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const panel = useId();
  const needle = search.trim().toLowerCase();
  const found = needle ? presumed.filter((one) => one.full_name.toLowerCase().includes(needle)) : presumed;
  const shown = all ? found : found.slice(0, PRESUMED_SHOWN);
  return (
    <div data-testid="import-presumed" className="rounded-2xl border border-slate-100 bg-slate-50">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-sm font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{texts.title}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} />
      </button>
      <p className="px-3 pb-2 text-xs leading-4 text-slate-600">{texts.caption}</p>
      {open && (
        <div id={panel} className="space-y-3 px-3 pb-3">
          <Input aria-label={PRESUMED_SEARCH} placeholder={PRESUMED_SEARCH} value={search} onChange={(event) => { setSearch(event.target.value); setAll(false); }} />
          <p className="text-xs leading-4 text-slate-600">{texts.note}</p>
          <ul className="divide-y divide-slate-100">
            {shown.map((one) => {
              const other = overrides[one.row] === "other";
              return (
                <li key={one.row} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 text-sm leading-5 text-slate-800 [overflow-wrap:anywhere]">
                    <b className="font-semibold text-slate-900">{one.full_name}</b> · строка {one.row} · {one.group}{one.state_text ? ` ${one.state_text}` : ""}
                  </span>
                  <Button type="button" variant="secondary" size="md" className="min-h-11 max-md:min-h-11 shrink-0" aria-label={`${PRESUMED_OTHER}: ${one.full_name}, строка ${one.row}`} aria-pressed={other} onClick={() => onToggle(one.row, !other)}>
                    {other ? PRESUMED_CANCEL : PRESUMED_OTHER}
                  </Button>
                </li>
              );
            })}
          </ul>
          {!all && found.length > PRESUMED_SHOWN && (
            <Button type="button" variant="secondary" size="md" className="min-h-11 max-md:min-h-11" aria-expanded={false} onClick={() => setAll(true)}>{QUESTIONS_MORE} {found.length - PRESUMED_SHOWN}</Button>
          )}
        </div>
      )}
    </div>
  );
}

/** The warnings folded to one line while there are unanswered questions (they are read after the answers). */
export function FoldedLine({ label, testId, children }: { label: string; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div data-testid={testId}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-2 text-left text-sm font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
      >
        <span>{label}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div id={panel} className="mt-2">{children}</div>}
    </div>
  );
}
