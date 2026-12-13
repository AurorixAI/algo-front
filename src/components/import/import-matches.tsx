"use client";

/**
 * ALGO-80 step 5 (the mock v9, frames s1-s6; SPEC 33, 34.9): the list «Проверьте совпадения» of the import window.
 * The screen draws the words of the server (the names of the groups and their notes, the comparisons, the options, the summaries, the labels of the actions) and takes the answers; the counters, the list,
 * the groups and the ready maps of the answers behind «Для всех N» come back from the server after every answer (`lib/import-check.ts`) - nothing is added up or worded here (LESSONS 143, 259).
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { ImportReviewRow, ImportSituation, ImportSituationAction } from "@/lib/ops-b-types";
import {
  SITUATION_ALREADY_HERE, groupRows, leftRows, shownSecond, shownWho,
  type FormerAnswers, type ImportAnswers, type ImportGroup,
} from "@/lib/import-check";
import { RadioCard } from "@/components/ui/radio-card";
import { SegmentedControl } from "@/components/ui/radio";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The words of the screen's own frame (everything else is the server's). */
export const MATCHES_TITLE = "Проверьте совпадения";
export const MATCH_EDIT = "Изменить";
/** 48.1: the action of a folded row that waits for no answer (the server does not need one): it opens the card of the choice. */
export const MATCH_ANSWER = "Ответить";
export const MATCH_MORE = "Ещё";
export const MATCH_SEARCH = "Найти по имени";
export const MATCH_UNDO = "Отменить";
export const MATCHES_CHECKED = "Совпадения проверены";
export const ACTION_DONE = "Применено";
export const MATCHES_LEFT = "Осталось ответить";
export const MATCHES_NEXT = "К следующему";
export const WARNINGS_FOLDED = "Предупреждения";
export const COUNT_RETRY = "Повторить";
/** SPEC 39.2: where the words of the server stood, until the server has counted the answer just given (a service word of the screen, like «Записываем…»). */
export const ROW_CHECKING = "Проверяем…";
/** Why «Подтвердить импорт» waits while the server counts the plan for the answers just given. */
/** SPEC 44.1: why the mass buttons wait while the server counts the answers just given (or a row says «Проверяем…»). */
export const BULK_COUNTING_REASON = "Проверяем ваши ответы…";
export const COUNTING_REASON = "Проверяем ваши ответы — запись откроется после проверки";
const FILE_LABEL = "В файле";
const ROW_WORD = "строка";
/** 48.7: the name of a repeated button for a screen reader: the visible words, then what tells it from the others (the visible words stay as they are). */
export const nameOf = (visible: string, what: string): string => `${visible} — ${what}`;
const NBSP = "\u00a0";
/** 48.11 on the screen's own words: «строка 5» does not break between the word and the number. */
const rowWords = (row: number): string => `${ROW_WORD}${NBSP}${row}`;

/**
 * 48.8: the name of a group in the words the screen builds («строка 5 · 7-Б»): a short word with a hyphen («7-Б») does not break at the hyphen; the rest of the name wraps as usual (a long name must not leave the window).
 * The group's own words from the server (titles, notes) are not touched here.
 */
function GroupName({ name }: { name: string }) {
  const words = name.split(" ");
  return (
    <>
      {words.map((word, index) => (
        <span key={index}>
          {index > 0 && " "}
          {word.includes("-") && word.length <= 10 ? <span className="whitespace-nowrap">{word}</span> : word}
        </span>
      ))}
    </>
  );
}

/** Short rows shown at once; the rest is behind «Ещё N». */
const SHORT_SHOWN = 6;
const FOLD_SHOWN = 3;
/** 51.7: cards of comparison of a group come in portions of this many (2000 open cards made the window heavy); «Ещё N» opens the next portion. */
export const CARDS_PORTION = 50;

/** What the person did to a group by a ready action: shown as ONE line over its rows with «Отменить». */
/** `resultText`: the server's words about what the action did (`result_text`); without them the line says «Применено: «подпись»». */
export interface AppliedAction { situation: string; label: string; former: FormerAnswers; resultText?: string }

const focusables = "input:not([disabled]), button:not([disabled])";

/** One open row with the comparison: «В файле / В центре», the options as rows, the second choice inside, the result of the server under the answer. */
function CompareCard({ row, answer, stale, onWho, onSecond }: { row: ImportReviewRow; answer: ImportAnswers[string] | undefined; stale: boolean; onWho: (key: string) => void; onSecond: (key: string) => void }) {
  const ids = useId();
  const who = shownWho(row, answer);
  const second = shownSecond(row, answer);
  const lines = [{ label: FILE_LABEL, text: row.file_line }, ...row.similar];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h5 id={`${ids}-t`} className="min-w-0 text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{row.full_name}</h5>
        <span className="min-w-0 text-xs text-slate-600 [overflow-wrap:anywhere]">{rowWords(row.row)} · <GroupName name={row.group} /></span>
      </div>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs leading-4 text-slate-700 sm:grid-cols-[auto_minmax(0,1fr)]">
        {lines.map((line, index) => (
          <div key={index} className="contents">
            <dt className="mt-1.5 text-slate-600 sm:mt-0">{line.label}</dt>
            <dd className="[overflow-wrap:anywhere]">{line.text}</dd>
          </div>
        ))}
      </dl>
      {/* 39.6: the words of the server about the row stand under ALL the lines of the data, a muted line of their own (not a line of the comparison); 39.2: not while the answer is being checked */}
      {!stale && row.note && <p data-testid="import-note" className="text-pretty text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{row.note}</p>}
      <div role="radiogroup" aria-label={row.question ? nameOf(row.question, `${row.full_name}, ${rowWords(row.row)}`) : `${row.full_name}, ${rowWords(row.row)}`} className="space-y-2">
        {row.options.map((option) => (
          <RadioCard key={option.key} name={`${ids}-who`} value={option.key} checked={who === option.key} onChange={() => onWho(option.key)} hint={option.hint || undefined}>
            {option.label}
          </RadioCard>
        ))}
      </div>
      {stale && <p data-testid="import-row-checking" role="status" className="border-t border-primary-100 pt-3 text-xs leading-4 text-slate-600">{ROW_CHECKING}</p>}
      {!stale && row.second && (
        <div className="space-y-2 border-t border-primary-100 pt-3" data-testid="import-second">
          <p id={`${ids}-s`} className="text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{row.second.question}</p>
          <div role="radiogroup" aria-labelledby={`${ids}-s`} className="space-y-2">
            {row.second.options.map((option) => (
              <RadioCard key={option.key} name={`${ids}-second`} value={option.key} checked={second === option.key} onChange={() => onSecond(option.key)}>
                {option.label}
              </RadioCard>
            ))}
          </div>
        </div>
      )}
      {/* SPEC 43.1: a row the server does not need an answer to and has no choice for (a group at a lesson or without seats) keeps its place and says the server's words about the outcome */}
      {!stale && row.result && !row.second && (row.chosen_by === "answer" || (!row.required && row.chosen == null)) && (
        <p data-testid="import-result" className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{row.result}</p>
      )}
    </div>
  );
}

/**
 * A row with the comparison: open until the server says it needs no more answer (`required` false, the answer is the person's), then ONE line with its `summary` and «Изменить» on the same place.
 * 48.1: a row the server does not need an answer to and has no choice for (`required` false, `chosen` null: its group is at a lesson or has no seats) is folded too: the `summary` of the server (48.10; the `result` when it has none) and «Ответить», which opens the card.  The row is never dropped: a row of another group may refer to it (`Тот же, что строка N`) - then the server makes it `required` and it opens by itself.
 * A row answered just now stays open until the server has counted (`pending`); when the card folds under the focus, the focus goes to the button of the line.
 */
function CompareRow({ row, answer, folds, editing, stale, onWho, onSecond, onEdit }: {
  row: ImportReviewRow;
  answer: ImportAnswers[string] | undefined;
  folds: boolean;
  editing: boolean;
  stale: boolean;
  onWho: (key: string) => void;
  onSecond: (key: string) => void;
  onEdit: () => void;
}) {
  const focusInside = useRef(false);
  const edit = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLElement>(null);
  const wantsFocus = useRef(false);
  const answered = row.chosen_by === "answer" && Boolean(row.summary);
  const unasked = !row.required && row.chosen == null;
  const folded = folds && !row.required && (answered || unasked) && !editing && !stale;
  const line = row.summary || row.result;
  const action = unasked ? MATCH_ANSWER : MATCH_EDIT;

  useLayoutEffect(() => {
    if (folded && focusInside.current) { edit.current?.focus(); focusInside.current = false; }
    if (!folded && wantsFocus.current) { wantsFocus.current = false; card.current?.querySelector<HTMLElement>(focusables)?.focus(); }
  }, [folded]);

  if (folded) {
    return (
      <div data-testid="import-match-folded" data-row={row.row} data-unasked={unasked ? "true" : undefined} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-1 text-sm leading-5 text-slate-800">
        <span className="min-w-0 text-pretty [overflow-wrap:anywhere]">{line}</span>
        <Button ref={edit} type="button" variant="ghost" size="md" className="-mr-2 min-h-11 max-md:min-h-11 shrink-0 font-medium text-primary-700" aria-label={nameOf(action, `${row.full_name}, ${rowWords(row.row)}`)} onClick={() => { wantsFocus.current = true; onEdit(); }}>{action}</Button>
      </div>
    );
  }
  return (
    <section
      ref={card}
      data-testid="import-match"
      data-row={row.row}
      data-required={row.required ? "true" : "false"}
      data-chosen-by={row.chosen_by ?? ""}
      onFocus={() => { focusInside.current = true; }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusInside.current = false; }}
      className="rounded-2xl border border-primary-100 bg-primary-50/60 p-3 sm:p-4"
    >
      <CompareCard row={row} answer={answer} stale={stale} onWho={onWho} onSecond={onSecond} />
    </section>
  );
}

/** A confirmed person, only the second group is asked: ONE line - the name and «Физика 9 → Английский 9» on the left (they may wrap), the choice of the server's two words on the right as a compact switch; under the name only when the name is long (40 and more) or the server has a note for the row. */
const LONG_NAME = 40;
function ShortRow({ row, answer, stale, onSecond }: { row: ImportReviewRow; answer: ImportAnswers[string] | undefined; stale: boolean; onSecond: (key: string) => void }) {
  const second = row.second;
  if (!second) return null;
  const under = row.full_name.length >= LONG_NAME || Boolean(row.note);
  return (
    <li data-testid="import-short" data-row={row.row} data-required={row.required ? "true" : "false"} className={`flex gap-x-2 gap-y-1.5 px-3 py-1 max-sm:px-2.5 sm:flex-row sm:items-center sm:justify-between ${under ? "max-sm:flex-col" : "items-center justify-between"}`}>
      <div className="min-w-[5.5rem] flex-1">
        <p className="text-sm font-semibold leading-5 text-slate-900 [overflow-wrap:anywhere]">{row.full_name}</p>
        <p className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{row.file_line}</p>
        {stale && row.note ? <p data-testid="import-row-checking" role="status" className="text-xs leading-4 text-slate-600">{ROW_CHECKING}</p> : row.note && <p data-testid="import-note" className="text-pretty text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{row.note}</p>}
      </div>
      <SegmentedControl
        value={shownSecond(row, answer) ?? ""}
        onChange={onSecond}
        ariaLabel={`${second.question} (${row.full_name})`}
        options={second.options.map((option) => ({ value: option.key, label: option.label, ariaLabel: nameOf(option.label, row.full_name) }))}
        className={`grid shrink-0 grid-flow-col gap-1 ${under ? "max-sm:auto-cols-fr" : "auto-cols-auto"}`}
        buttonClassName="min-h-11 px-1 text-xs sm:min-h-11 sm:px-3 sm:text-sm [&[aria-checked=false]]:font-normal"
      />
    </li>
  );
}

/**
 * The ready actions of a group (SPEC 37.2, 45.1, 46.3): the words of the server over buttons that are all of one rank.  Actions with the SAME `scope_text` stand under ONE caption in ONE row; a different caption is a row of its own.
 * From `sm` the captions are one column and the buttons the next (they start on one edge); on a phone the caption is over its buttons.  A button is as wide as its words (no word of it breaks from `sm`, a lone button is not stretched);
 * a row wraps only on a phone.
 */
function GroupActions({ title, actions, onAction, checking }: { title: string; actions: ImportSituationAction[]; onAction: (action: ImportSituationAction) => void; checking: boolean }) {
  const rows: Array<{ caption: string; actions: ImportSituationAction[] }> = [];
  for (const action of actions) {
    const row = rows.find((one) => one.caption === action.scope_text);
    if (row) row.actions.push(action); else rows.push({ caption: action.scope_text, actions: [action] });
  }
  // 44.1: the buttons are made for the answers of the plan SHOWN; while the server counts the new ones they wait, and the screen says why
  return (
    <>
      <div data-testid="import-actions" className="grid grid-cols-1 gap-x-3 gap-y-2 sm:grid-cols-[fit-content(16rem)_minmax(0,1fr)] sm:items-center">
        {rows.map((row) => (
          <div key={row.caption} data-testid="import-actions-row" className="contents">
            <p className="min-w-0 text-xs leading-4 text-slate-600 [overflow-wrap:anywhere] max-sm:-mb-1">{row.caption}</p>
            <div className="flex min-w-0 flex-wrap gap-2 sm:flex-nowrap">
              {row.actions.map((action) => (
                <Button key={action.label} type="button" variant="secondary" size="md" disabled={checking} aria-label={nameOf(action.label, title)} className="min-h-11 max-md:min-h-11 max-w-full text-center max-sm:whitespace-normal sm:whitespace-nowrap" onClick={() => onAction(action)}>{action.label}</Button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {checking && <p data-testid="import-actions-reason" role="status" className="text-xs leading-4 text-slate-600">{BULK_COUNTING_REASON}</p>}
    </>
  );
}

/** «Ещё N»: the rest of a long list in the flow. */
function MoreButton({ n, what, onClick }: { n: number; what: string; onClick: () => void }) {
  return <Button type="button" variant="secondary" size="md" className="mt-2 min-h-11 max-md:min-h-11" aria-label={nameOf(`${MATCH_MORE} ${n}`, what)} aria-expanded={false} data-testid="import-more" onClick={onClick}>{MATCH_MORE} {n}</Button>;
}

interface RowHandlers {
  answers: ImportAnswers;
  editing: ReadonlySet<number>;
  stale: ReadonlySet<number>;
  onWho: (row: number, key: string) => void;
  onSecond: (row: ImportReviewRow, key: string) => void;
  onEdit: (row: number) => void;
}

function GroupBlock({ group, handlers, applied, checking, expanded, onExpand, cardLimit, onMoreCards, onAction, onUndo }: {
  group: ImportGroup;
  checking: boolean;
  handlers: RowHandlers;
  applied: AppliedAction | null;
  expanded: boolean;
  onExpand: () => void;
  /** How many cards of comparison of the group are drawn (a multiple of CARDS_PORTION). */
  cardLimit: number;
  onMoreCards: () => void;
  onAction: (group: ImportGroup, action: ImportSituationAction) => void;
  onUndo: () => void;
}) {
  const heading = useId();
  // consecutive rows of one view go together: the cards in a column, the short rows in ONE framed list
  const blocks: Array<{ short: boolean; rows: ImportReviewRow[] }> = [];
  for (const row of group.rows) {
    const short = row.view === "short";
    const last = blocks[blocks.length - 1];
    if (last && last.short === short) last.rows.push(row); else blocks.push({ short, rows: [row] });
  }
  let cardsLeft = cardLimit;      // the cards still allowed to be drawn: the blocks of cards of the group share one budget
  const cardsTotal = group.rows.reduce((n, row) => n + (row.view === "short" ? 0 : 1), 0);
  return (
    <section data-testid="import-group" data-situation={group.key} aria-labelledby={heading} className="space-y-2">
      <div>
        <h5 id={heading} className="text-sm font-semibold leading-5 text-slate-700 [overflow-wrap:anywhere]">{group.title} · {group.count}</h5>
        {group.note && <p className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{group.note}</p>}
      </div>
      {/* 41.3 (replaces 37.1): the line of the LAST applied action (the server's words, «Отменить») stands NEXT TO the actions that are still of use, not instead of them */}
      {applied && applied.situation === group.key && (
        <div data-testid="import-applied" role="status" className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 pl-3 pr-1 text-sm leading-5 text-slate-800">
          <span className="min-w-0 py-2 text-pretty [overflow-wrap:anywhere]">{applied.resultText || `${ACTION_DONE}: «${applied.label}»`}</span>
          <Button type="button" variant="ghost" size="md" className="min-h-11 max-md:min-h-11 shrink-0 px-2.5 font-medium text-primary-700" aria-label={nameOf(MATCH_UNDO, applied.resultText || applied.label)} onClick={onUndo}>{MATCH_UNDO}</Button>
        </div>
      )}
      {group.actions.length > 0 && <GroupActions title={group.title} actions={group.actions} checking={checking} onAction={(action) => onAction(group, action)} />}
      {blocks.map((block, index) => {
        if (!block.short) {
          const drawn = block.rows.slice(0, Math.max(cardsLeft, 0));
          cardsLeft -= drawn.length;
          const lastBlock = blocks.slice(index + 1).every((one) => one.short);
          const rest = cardsTotal - Math.min(cardsTotal, cardLimit);
          return (
            <div key={index} className="space-y-3">
              {drawn.map((row) => (
                <CompareRow
                  key={row.row}
                  row={row}
                  answer={handlers.answers[String(row.row)]}
                  folds
                  editing={handlers.editing.has(row.row)}
                  stale={handlers.stale.has(row.row)}
                  onWho={(key) => handlers.onWho(row.row, key)}
                  onSecond={(key) => handlers.onSecond(row, key)}
                  onEdit={() => handlers.onEdit(row.row)}
                />
              ))}
              {lastBlock && rest > 0 && <MoreButton n={Math.min(CARDS_PORTION, rest)} what={group.title} onClick={onMoreCards} />}
            </div>
          );
        }
        const shown = expanded ? block.rows : block.rows.slice(0, SHORT_SHOWN);
        return (
          <div key={index} data-testid="import-short-list">
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-100">
              {shown.map((row) => <ShortRow key={row.row} row={row} answer={handlers.answers[String(row.row)]} stale={handlers.stale.has(row.row)} onSecond={(key) => handlers.onSecond(row, key)} />)}
            </ul>
            {!expanded && block.rows.length > SHORT_SHOWN && <MoreButton n={block.rows.length - SHORT_SHOWN} what={group.title} onClick={onExpand} />}
          </div>
        );
      })}
    </section>
  );
}

/** «Уже в этой группе: N — повторно не добавляем»: ONE folded line; open, the words of the server, the search by name and the same rows with the choice «Новый ученик». */
function AlreadyFold({ group, handlers }: { group: ImportGroup; handlers: RowHandlers }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [all, setAll] = useState(false);
  const panel = useId();
  const needle = search.trim().toLowerCase();
  const found = needle ? group.rows.filter((row) => row.full_name.toLowerCase().includes(needle)) : group.rows;
  const shown = all ? found : found.slice(0, FOLD_SHOWN);
  return (
    <div data-testid="import-already" className="rounded-2xl border border-slate-100 bg-slate-50">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3 py-2 text-left text-sm font-medium text-slate-800 outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{group.title}</span>
        <ChevronDown aria-hidden="true" className={`h-4 w-4 shrink-0 text-slate-500 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div id={panel} className="space-y-3 px-3 pb-3">
          {group.note && <p className="text-xs leading-4 text-slate-600 [overflow-wrap:anywhere]">{group.note}</p>}
          <Input aria-label={MATCH_SEARCH} placeholder={MATCH_SEARCH} value={search} onChange={(event) => { setSearch(event.target.value); setAll(false); }} />
          <div className="space-y-3">
            {shown.map((row) => (
              <CompareRow
                key={row.row}
                row={row}
                answer={handlers.answers[String(row.row)]}
                folds={false}
                editing={false}
                stale={handlers.stale.has(row.row)}
                onWho={(key) => handlers.onWho(row.row, key)}
                onSecond={(key) => handlers.onSecond(row, key)}
                onEdit={() => handlers.onEdit(row.row)}
              />
            ))}
          </div>
          {!all && found.length > FOLD_SHOWN && <MoreButton n={found.length - FOLD_SHOWN} what={group.title} onClick={() => setAll(true)} />}
        </div>
      )}
    </div>
  );
}

/** The list «Проверьте совпадения»: the groups of the server in its order; the rows that stand already in their group are one folded line; no rows to check - no title at all. */
export function MatchesSection({ review, situations, answers, editing, stale, counting, holdOpen, applied, jump, onWho, onSecond, onEdit, onAction, onUndo }: {
  review: ImportReviewRow[];
  situations: ImportSituation[] | undefined;
  answers: ImportAnswers;
  editing: ReadonlySet<number>;
  /** The rows whose answer is not the one the shown plan was counted for (SPEC 39.2): no words of the server under them until the count comes. */
  stale: ReadonlySet<number>;
  /** The server is counting the answers just given (SPEC 44.1: the mass buttons wait for it, like the rows that say «Проверяем…»). */
  counting: boolean;
  /** SPEC 39.1: after a refusal of the write the list stays OPEN (the person looks at it; pressing «Подтвердить импорт» again is the look) - no «Совпадения проверены» until then. */
  holdOpen: boolean;
  applied: AppliedAction | null;
  /** «К следующему»: the row to bring into view (a new object = a new request). */
  jump: { row: number } | null;
  onWho: (row: number, key: string) => void;
  onSecond: (row: ImportReviewRow, key: string) => void;
  onEdit: (row: number) => void;
  onAction: (group: ImportGroup, action: ImportSituationAction) => void;
  onUndo: () => void;
}) {
  const heading = useId();
  const root = useRef<HTMLElement>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  /** 51.7: how many cards of each group are drawn (the group key -> a multiple of the portion). */
  const [cardLimits, setCardLimits] = useState<Readonly<Record<string, number>>>({});
  const [reopened, setReopened] = useState(false);
  const groups = groupRows(review, situations, answers);
  const folded = groups.find((group) => group.key === SITUATION_ALREADY_HERE);
  const listed = groups.filter((group) => group !== folded);
  const listedRows = listed.reduce((n, group) => n + group.rows.length, 0);
  const left = leftRows(review, stale).length;
  const allDone = listedRows > 0 && left === 0;
  // SPEC 43.1: a row with no choice that needs no answer (its group is at a lesson or has no seats) is not «checked» - the list stays open and says the server's words about it
  const unsettled = listed.some((group) => group.rows.some((row) => row.view === "compare" && !row.required && row.chosen == null));
  const collapsed = allDone && !unsettled && !reopened && !applied && editing.size === 0 && stale.size === 0 && !holdOpen;
  const focusInside = useRef(false);
  const checkedEdit = useRef<HTMLButtonElement>(null);

  useEffect(() => { if (!allDone) setReopened(false); }, [allDone]);
  useLayoutEffect(() => { if (collapsed && focusInside.current) { checkedEdit.current?.focus(); focusInside.current = false; } }, [collapsed]);

  // «К следующему»: the group of the row opens its short list when the row is behind «Ещё N» (this render), then the row comes into view with the focus on its first control (the next one)
  const [target, setTarget] = useState<number | null>(null);
  useEffect(() => {
    if (!jump) return;
    const found = review.find((row) => row.row === jump.row);
    if (found && found.view === "short") setExpanded((now) => (now.has(found.situation) ? now : new Set(now).add(found.situation)));
    if (found && found.view !== "short") {
      // 51.7: the portion of cards that holds the row opens (the portions before it too: they are one list)
      const place = review.filter((row) => row.situation === found.situation && row.view !== "short").findIndex((row) => row.row === found.row);
      const need = (Math.floor(place / CARDS_PORTION) + 1) * CARDS_PORTION;
      setCardLimits((now) => ((now[found.situation] ?? CARDS_PORTION) >= need ? now : { ...now, [found.situation]: need }));
    }
    setTarget(jump.row);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new request only
  }, [jump]);
  useEffect(() => {
    if (target == null) return;
    const el = root.current?.querySelector<HTMLElement>(`[data-row="${target}"]`);
    setTarget(null);
    if (!el) return;
    el.scrollIntoView?.({ block: "center", behavior: "smooth" });
    el.querySelector<HTMLElement>(focusables)?.focus({ preventScroll: true });
  }, [target]);

  const handlers: RowHandlers = { answers, editing, stale, onWho, onSecond, onEdit };
  if (groups.length === 0) return null;
  return (
    <section
      ref={root}
      data-testid="import-matches"
      aria-labelledby={listedRows > 0 && !collapsed ? heading : undefined}
      className="space-y-4"
      onFocus={() => { focusInside.current = true; }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) focusInside.current = false; }}
    >
      {listedRows > 0 && (collapsed ? (
        <div data-testid="import-matches-checked" className="flex min-h-11 items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-3 py-1 text-sm leading-5 text-slate-800">
          <span className="min-w-0">{MATCHES_CHECKED}: {listedRows}</span>
          <Button ref={checkedEdit} type="button" variant="ghost" size="md" className="-mr-2 min-h-11 max-md:min-h-11 shrink-0 font-medium text-primary-700" onClick={() => setReopened(true)}>{MATCH_EDIT}</Button>
        </div>
      ) : (
        <>
          <h4 id={heading} className="text-sm font-normal text-slate-600">{MATCHES_TITLE}</h4>
          {listed.map((group) => (
            <GroupBlock
              key={group.key}
              group={group}
              handlers={handlers}
              applied={applied}
              checking={counting || stale.size > 0}
              expanded={expanded.has(group.key)}
              onExpand={() => setExpanded((now) => new Set(now).add(group.key))}
              cardLimit={cardLimits[group.key] ?? CARDS_PORTION}
              onMoreCards={() => setCardLimits((now) => ({ ...now, [group.key]: (now[group.key] ?? CARDS_PORTION) + CARDS_PORTION }))}
              onAction={onAction}
              onUndo={onUndo}
            />
          ))}
        </>
      ))}
      {folded && <AlreadyFold group={folded} handlers={handlers} />}
    </section>
  );
}

/** The warnings folded to one line while rows wait for an answer (they are read after the answers). */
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
