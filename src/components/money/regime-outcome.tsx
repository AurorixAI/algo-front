"use client";

import { createContext, useContext, type HTMLAttributes, type ReactNode } from "react";
import { Chip } from "@/components/ui/chip";
import { Disclosure } from "@/components/ui/disclosure";
import { HelpHint } from "@/components/ui/help-hint";
import {
  CANCEL_COLS, CANCEL_COLS_JOURNAL, MARKS_NOTE, UNMARKED_HINT, cancelSideCells, marksNoteFor, moreNamesText, unmarkedLine,
  REASON_CHIP, REASON_WHY, SPECIAL_FLAT_MAX, alreadyNewLine, basisLine, computedLine, generalSpecial, hasSums, moreGroupsLabel, packageBlocks, packageCells,
  packageStartWords, pendingMore, pendingParts, reasonCountText, replacesLine, rowCells, sectionHeading, sectionRight, specialCount, specialGroups, specialHeading, specialText, splitRows, studentsText,
  unchangedLine,
  type CancelRow, type CancelSideCells, type Heading, type PendingGroup, type RegimeImpact, type RegimeReason, type RegimeRow, type RegimeSection, type RegimeSpecial, type Verdict,
} from "@/lib/regime-preview";

/**
 * REGIME-PREVIEW: THE one view of the outcome of a change of the way of payment - the window «Изменить способ оплаты?» and the record of the journal of the settings draw the same answer
 * the same way.  The head sentence, the sums, the dates, the words of a part and of a unit are the server's (143).  Rows are groups with ONE outcome, in three columns («Группа / Без смены / После смены»,
 * a package: «Группа / Было / Станет»; on a phone the two value columns stand side by side under the name); the names are ALWAYS behind the fold «Ученики»; the amber is only for a lesson that gets dearer.
 * `variant="journal"`: the sentence over it is the record's own text, so the head and the quiet lines are not drawn again; «Не по общему правилу» is folded.
 * `stale`: the calculation was refused as old - it is muted and not reachable by the keyboard (`inert`).
 * `newIsPackage`: the new way is a package - the owner's choice in the window, the way of the record in the journal; the screen does not guess it from the words or the empty cells of the answer.
 */
/** The record of the journal: it is of the past, so it has no promise of a refinement («уточнится после отметки») and says «До отмены», not «Сейчас». */
const JournalContext = createContext(false);

export function RegimeOutcome({ impact, variant = "window", stale = false, newIsPackage = false, testId = "regime-outcome" }: { impact: RegimeImpact; variant?: "window" | "journal"; stale?: boolean; newIsPackage?: boolean; testId?: string }) {
  return <JournalContext.Provider value={variant === "journal"}><OutcomeBody impact={impact} variant={variant} stale={stale} newIsPackage={newIsPackage} testId={testId} /></JournalContext.Provider>;
}

function OutcomeBody({ impact, variant, stale, newIsPackage, testId }: { impact: RegimeImpact; variant: "window" | "journal"; stale: boolean; newIsPackage: boolean; testId: string }) {
  const journal = variant === "journal";
  const packageOnly = newIsPackage && impact.sections.length > 0;
  const hasPackage = (newIsPackage && impact.sections.length > 0) || impact.special.some((s) => s.reason === "package_running");
  const basis = journal ? null : basisLine(impact, hasPackage);
  const computed = hasSums(impact) ? computedLine(impact, variant) : null;
  // React 18 writes `inert` only as a string (the types say boolean, which React 18 would drop): the attribute makes the muted calculation unreachable for the keyboard and the pointer
  const inert = stale ? ({ inert: "" } as unknown as HTMLAttributes<HTMLDivElement>) : {};
  const root = `space-y-3 text-sm leading-5 text-slate-700 ${stale ? "opacity-60" : ""}`;
  if (impact.cancel_today) {
    return (
      <div className={root} data-testid={testId} data-stale={stale ? "true" : undefined} {...inert}>
        {!journal && <p className="text-sm font-medium text-slate-900" data-testid="regime-summary">{impact.text}</p>}
        {impact.cancel_rows.length > 0 && (
          <section data-testid="regime-cancel-groups">
            <ColumnHeads cols={journal ? CANCEL_COLS_JOURNAL : CANCEL_COLS} />
            <ul className="divide-y divide-slate-100">{impact.cancel_rows.map((row, i) => <CancelGroupRow key={`${row.group_id}-${i}`} row={row} journal={journal} />)}</ul>
          </section>
        )}
      </div>
    );
  }
  return (
    <div className={root} data-testid={testId} data-stale={stale ? "true" : undefined} {...inert}>
      {impact.replaces_today && !journal && <p className="text-slate-600" data-testid="regime-replaces">{replacesLine(impact.replaces_today)}</p>}
      {!journal && impact.text && <p className="text-sm font-medium text-slate-900" data-testid="regime-summary">{impact.text}</p>}
      {!journal && impact.unmarked_before_students > 0 && (
        <p className="text-slate-600" data-testid="regime-unmarked">
          <span data-testid="regime-unmarked-text">{unmarkedLine(impact.unmarked_before_students)}</span>{" "}
          <HelpHint text={UNMARKED_HINT} testId="regime-unmarked-hint" side="below" />
        </p>
      )}
      {basis && (
        <p className="text-slate-600" data-testid="regime-basis">
          <span data-testid="regime-basis-text">{basis.text}</span>{" "}
          <HelpHint text={basis.hint} testId="regime-basis-hint" side="below" />
        </p>
      )}
      {impact.unchanged_students > 0 && <p className="text-slate-600" data-testid="regime-unchanged">{unchangedLine(impact.unchanged_students)}</p>}
      {impact.already_on_new_students > 0 && <p className="pb-2 text-slate-600" data-testid="regime-already-new">{alreadyNewLine(impact.already_on_new_students)}</p>}
      {impact.sections.map((section) => <Section key={section.switch_on} section={section} flat={packageOnly} startPerRow={packageStartsDiffer(impact)} newIsPackage={newIsPackage} replacing={Boolean(impact.replaces_today)} />)}
      <PendingParts impact={impact} newIsPackage={newIsPackage} />
      {specialCount(impact) > 0 && (journal ? <SpecialFolded impact={impact} /> : <Special impact={impact} />)}
      {computed && <p className="text-xs text-slate-500" data-testid="regime-computed">{computed}</p>}
    </div>
  );
}

/** The package says when it starts in the quiet line when every group starts it the same way, and in the rows when they differ. */
const packageStartsDiffer = (impact: RegimeImpact): boolean => new Set(impact.sections.flatMap((s) => s.rows.map((r) => r.package_from)).filter(Boolean)).size > 1;

/** A heading of a part of the list: the name is bold, the count after the dot is quiet. */
function PartHeading({ heading, testId, right }: { heading: Heading; testId: string; right?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1">
      <h3 className="text-sm" data-testid={testId}><HeadingText heading={heading} /></h3>
      {right && <p className="text-xs text-slate-500">{right}</p>}
    </div>
  );
}

// the three columns of a row; on a phone the group stands over the two values, which stand side by side
const COLS = "grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.35fr)]";
const NAME_CELL = "col-span-2 min-w-0 sm:col-span-1";

/**
 * «11.12–31.12 · 9 уроков из 13»: the pieces stand in ONE line with a dot between them while they fit, and in lines of their own, WITHOUT the dot, when they do not.  The dot is the
 * left edge of the piece that follows; the row is pulled left by that edge and clipped, so a piece that wraps to the start of a line takes its dot out of sight (pure markup and styles).
 */
function DotLine({ parts, className = "" }: { parts: string[]; className?: string }) {
  return (
    <span className={`block overflow-hidden ${className}`} data-testid="regime-dotline">
      <span className="-ml-3 flex flex-wrap">
        {parts.map((part, i) => (
          <span key={i} className="relative pl-3" data-dotline-part="">
            {i > 0 && <span aria-hidden="true" className="absolute left-1" data-dotline-dot="">·</span>}{i > 0 && " "}{part}{i < parts.length - 1 && " "}
          </span>
        ))}
      </span>
    </span>
  );
}

/** A text of the server with «a · b · c» in a sentence: the sentences (to «.» and «;») are lines, the dotted one is a DotLine; a text without the dot is as it was. */
function DotText({ text, className = "", testId }: { text: string; className?: string; testId?: string }) {
  if (!text.includes(" · ")) return <p data-testid={testId} className={className}>{text}</p>;
  // a sentence ends with «.» or «;» and a space: cut after the sign (no look-behind in a regular expression - Safari before 16.4 does not parse it)
  const sentences = text.split(/([.;]) /).reduce<string[]>((out, piece, i) => { if (i % 2 === 0) out.push(piece); else out[out.length - 1] += piece; return out; }, []);
  return (
    <p data-testid={testId} className={className}>
      {sentences.map((sentence, i) => {
        const parts = sentence.split(" · ");
        return (
          <span key={i} className="block">
            {parts.length > 1 ? <DotLine parts={parts} /> : sentence}
            {i < sentences.length - 1 && " "}
          </span>
        );
      })}
    </p>
  );
}

function ColumnHeads({ cols }: { cols: [string, string, string] }) {
  return (
    <div aria-hidden="true" className={`hidden border-b border-slate-200 pb-1 text-xs text-slate-500 sm:grid sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.35fr)] sm:gap-x-4`}>
      {cols.map((name) => <span key={name}>{name}</span>)}
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <span data-col-caption="" className="mb-0.5 block text-xs text-slate-500 sm:hidden">{children}</span>;
}

/** ALGO-47: the left column of a window that REPLACES today's saved switch is «Сейчас» - the book as it stands with that record (the server counts it); «Без смены» / «Было» would name the way before the record. */
const NOW_LABEL = "Сейчас";

function Section({ section, flat, startPerRow, newIsPackage, replacing }: { section: RegimeSection; flat: boolean; startPerRow: boolean; newIsPackage: boolean; replacing: boolean }) {
  const { shown, rest } = splitRows(section.rows);
  return (
    <section data-testid="regime-section" data-switch={section.switch_on}>
      {!flat && <PartHeading heading={sectionHeading(section)} testId="regime-section-title" right={sectionRight(section)} />}
      <RowsTable rows={shown} startPerRow={startPerRow} newIsPackage={newIsPackage} replacing={replacing} />
      {rest.length > 0 && (
        <div data-testid="regime-more-groups">
          <Disclosure label={moreGroupsLabel(rest.length)} ariaLabel={`${moreGroupsLabel(rest.length)}: показать`}>
            <RowsTable rows={rest} startPerRow={startPerRow} newIsPackage={newIsPackage} replacing={replacing} />
          </Disclosure>
        </div>
      )}
    </section>
  );
}

/** The rows of a part of the list: a package has its verdict over its columns (one per lesson price), the others have «Без смены / После смены». */
function RowsTable({ rows, startPerRow, newIsPackage, replacing }: { rows: RegimeRow[]; startPerRow: boolean; newIsPackage: boolean; replacing: boolean }) {
  const packages = newIsPackage ? rows : [];
  const others = newIsPackage ? [] : rows;
  return (
    <>
      {packageBlocks(packages).map((block, index) => (
        <div key={index} className="space-y-1" data-testid="regime-package-block">
          <VerdictLine verdict={block.verdict} />
          <ColumnHeads cols={["Группа", replacing ? NOW_LABEL : "Было", "Станет"]} />
          <ul className="divide-y divide-slate-100">{block.rows.map((row, i) => <PackageRow key={`${row.group_id}-${i}`} row={row} startPerRow={startPerRow} left={replacing ? NOW_LABEL : "Было"} />)}</ul>
        </div>
      ))}
      {others.length > 0 && (
        <>
          <ColumnHeads cols={["Группа", replacing ? NOW_LABEL : "Без смены", "После смены"]} />
          <ul className="divide-y divide-slate-100">{others.map((row, i) => <GroupRow key={`${row.group_id}-${i}`} row={row} left={replacing ? NOW_LABEL : "Без смены"} />)}</ul>
        </>
      )}
    </>
  );
}

/** «Урок подорожает: ≈ 53 846 → 58 333 сум» over the table; the amber change stands at the right in its own column from `sm` (under the line on a phone) - always in the same place. */
function VerdictLine({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) return <p className="font-semibold text-slate-900" data-testid="regime-verdict">Цена урока та же</p>;
  return (
    <div className="grid gap-x-3 gap-y-0.5 pb-1 sm:grid-cols-[minmax(0,1fr)_auto]" data-testid="regime-verdict">
      <p className="font-semibold text-slate-900" data-testid="regime-verdict-title">{verdict.title}</p>
      {verdict.delta && <p className={`font-medium tabular-nums sm:text-right ${verdict.rise ? "text-amber-800" : "text-slate-600"}`} data-testid="regime-verdict-delta">{verdict.delta}</p>}
    </div>
  );
}

function Names({ names, group, more = 0 }: { names: string[]; group: string; more?: number }) {
  return (
    <Disclosure label="Ученики" ariaLabel={`Ученики группы ${group}`} testId="regime-names">
      <ul className="text-sm leading-6 text-slate-700 sm:columns-2 sm:gap-x-6">
        {names.map((name, index) => <li key={`${name}-${index}`} className="break-inside-avoid break-words" data-testid="regime-name">{name}</li>)}
        {more > 0 && <li className="text-slate-500" data-testid="regime-names-more">{moreNamesText(more)}</li>}
      </ul>
    </Disclosure>
  );
}

/** A sign beside the day of the switch: the day waits for the lessons that are not marked yet. */
function MarksNote({ show, strong = false, className }: { show: boolean; strong?: boolean; className?: string }) {
  const journal = useContext(JournalContext);
  return show && !journal ? <p className={className ?? (strong ? "font-medium text-slate-700" : "text-slate-500")} data-testid="regime-marks-note">{MARKS_NOTE}</p> : null;
}

/** A row of the return: «Сейчас» and «После отмены» are the server's words; the names are behind the fold. */
function CancelGroupRow({ row, journal }: { row: CancelRow; journal: boolean }) {
  const cols = journal ? CANCEL_COLS_JOURNAL : CANCEL_COLS;
  return (
    <li className="py-3" data-testid="regime-cancel-row" data-group={row.group_id}>
      <div className={COLS}>
        <div className={NAME_CELL}>
          <p className="break-words font-semibold text-slate-900">{row.group_name}</p>
          <p className="text-slate-600">{studentsText(row.students)}</p>
        </div>
        <CancelSideCell caption={cols[1]} cells={cancelSideCells(row.now)} testId="regime-cancel-now" />
        <CancelSideCell caption={cols[2]} cells={cancelSideCells(row.after_cancel)} testId="regime-cancel-after" strong />
      </div>
      <Names names={row.student_names} group={row.group_name} more={row.names_more} />
    </li>
  );
}

/** A side of the return written like a cell of «Без смены / После смены»: the sum on the first line (bold when it is the side that stays), the dates and the part under it; a package is the words of the server. */
function CancelSideCell({ caption, cells, testId, strong = false }: { caption: string; cells: CancelSideCells; testId: string; strong?: boolean }) {
  return (
    <div className="min-w-0 tabular-nums" data-testid={testId}>
      <Caption>{caption}</Caption>
      <p className={`break-words ${strong ? "font-semibold text-slate-900" : "text-slate-800"}`} data-testid={`${testId}-sum`}>{cells.sum ?? cells.words}</p>
      {cells.parts.length > 0 && <p className="text-slate-600"><DotLine parts={cells.parts} /></p>}
    </div>
  );
}

function GroupRow({ row, left }: { row: RegimeRow; left: string }) {
  const cells = rowCells(row);
  return (
    <li className="py-3" data-testid="regime-row" data-group={row.group_id}>
      <div className={COLS}>
        <div className={NAME_CELL}>
          <p className="break-words font-semibold text-slate-900">{row.group_name}</p>
          <p className="text-slate-600">{studentsText(row.students)}</p>
        </div>
        <div className="min-w-0 tabular-nums">
          <Caption>{left}</Caption>
          <p className="text-slate-800">{cells.withoutSum}</p>
          {cells.withoutDates && <p className="text-slate-600">{cells.withoutDates}</p>}
        </div>
        <div className="min-w-0 tabular-nums">
          <Caption>После смены</Caption>
          <p className="font-semibold text-slate-900">{cells.afterSum}</p>
          <p className="text-slate-600"><DotLine parts={cells.afterParts} /></p>
          <MarksNote show={row.depends_on_marks} />
          {cells.nextNote && <p className="text-slate-600">{cells.nextNote}</p>}
        </div>
      </div>
      <Names names={row.student_names} group={row.group_name} more={row.names_more} />
    </li>
  );
}

function PackageRow({ row, startPerRow, left }: { row: RegimeRow; startPerRow: boolean; left: string }) {
  const cells = packageCells(row);
  return (
    <li className="py-3" data-testid="regime-row" data-group={row.group_id}>
      <div className={COLS}>
        <div className={NAME_CELL}>
          <p className="break-words font-semibold text-slate-900">{row.group_name}</p>
          <p className="text-slate-600">{studentsText(row.students)}</p>
        </div>
        <div className="min-w-0 tabular-nums">
          <Caption>{left}</Caption>
          <p className="text-slate-800">{cells.price}</p>
          <p className="text-slate-600">{cells.before}</p>
        </div>
        <div className="min-w-0 tabular-nums">
          <Caption>Станет</Caption>
          <p className="font-semibold text-slate-900">{cells.price}</p>
          <p className="text-slate-600">{cells.after}</p>
          {startPerRow && row.package_from && <p className="text-slate-600">{packageStartWords(row.package_from)}</p>}
          <MarksNote show={row.depends_on_marks} />
        </div>
      </div>
      <Names names={row.student_names} group={row.group_name} more={row.names_more} />
    </li>
  );
}

// ── a package that is still running: one line per group, the names behind «Ученики» ─────────────────

function PendingParts({ impact, newIsPackage }: { impact: RegimeImpact; newIsPackage: boolean }) {
  const parts = pendingParts(impact, newIsPackage);
  const more = pendingMore(impact);
  if (parts.length === 0) return null;
  return (
    <>
      {parts.map((part) => (
        <section key={part.heading.main} data-testid="regime-pending">
          <PartHeading heading={part.heading} testId="regime-pending-title" />
          <ul className="divide-y divide-slate-100 border-t border-slate-200">{part.groups.map((group) => <PendingRow key={group.key} group={group} />)}</ul>
        </section>
      ))}
      {more > 0 && <p className="text-slate-500">и ещё {more}</p>}
    </>
  );
}

function PendingRow({ group }: { group: PendingGroup }) {
  return (
    <li className="py-3" data-testid="regime-pending-row">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,0.7fr)_minmax(0,2.4fr)]">
        <div className="min-w-0">
          <p className="break-words font-semibold text-slate-900">{group.group_name}</p>
          <p className="text-slate-600">{studentsText(group.names.length)}</p>
        </div>
        <div className="min-w-0 space-y-1">
          <p className="text-slate-800">{group.words}</p>
          {group.after && <p className="text-slate-800" data-testid="regime-pending-without"><span className="text-slate-500">Без смены:</span> идёт пакет</p>}
          {group.after && <p className="flex gap-x-1 text-slate-800" data-testid="regime-pending-after"><span className="shrink-0 text-slate-500">После смены:</span>{" "}<DotLine className="min-w-0" parts={group.after} /></p>}
          {group.paid && <p className="text-slate-800" data-testid="regime-pending-paid">{group.paid}</p>}
          {group.verdict && <VerdictLine verdict={group.verdict} />}
          <MarksNote show={group.marks} />
        </div>
      </div>
      <Names names={group.names} group={group.group_name} />
    </li>
  );
}

// ── «Не по общему правилу» ─────────────────────────────────────────────────────────────────────────

/** The window: few students - one line each with the chip; many - by reason, every reason folds its students. */
function Special({ impact }: { impact: RegimeImpact }) {
  const count = specialCount(impact);
  const grouped = count > SPECIAL_FLAT_MAX;
  const rows = generalSpecial(impact);
  const hidden = count - rows.length;
  return (
    <section data-testid="regime-special">
      <h3 className="border-b border-slate-200 pb-1 text-sm" data-testid="regime-special-title"><HeadingText heading={specialHeading(impact)} /></h3>
      {grouped ? (
        <div className="divide-y divide-slate-100">
          {specialGroups(impact).map((group) => (
            <SpecialGroup key={group.reason} reason={group.reason} count={group.count} rows={group.rows} folded />
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">{rows.map((s) => <SpecialRow key={s.membership_id || s.student_name} s={s} chip />)}</ul>
      )}
      {!grouped && hidden > 0 && <p className="pt-1 text-slate-500">и ещё {hidden}</p>}
    </section>
  );
}

function HeadingText({ heading }: { heading: Heading }) {
  return (
    <>
      <span className="font-semibold text-slate-900">{heading.main}</span>
      <span className="font-normal text-slate-500">{` · ${heading.count}`}</span>
    </>
  );
}

/** The journal: the title and the chips of the reasons with their numbers stay in view, the students are behind the fold. */
function SpecialFolded({ impact }: { impact: RegimeImpact }) {
  const groups = specialGroups(impact);
  return (
    <section data-testid="regime-special">
      <h3 className="border-b border-slate-200 pb-1 text-sm" data-testid="regime-special-title"><HeadingText heading={specialHeading(impact)} /></h3>
      <ul className="flex flex-wrap gap-1.5 py-2" data-testid="regime-special-chips">
        {groups.map((group) => <li key={group.reason}><Chip size="sm" pill>{`${REASON_CHIP[group.reason]} · ${group.count}`}</Chip></li>)}
      </ul>
      <Disclosure label={`Показать ${reasonCountText(specialCount(impact))}`} ariaLabel={`Показать ${reasonCountText(specialCount(impact))}, не по общему правилу`} testId="regime-special-fold">
        <div className="divide-y divide-slate-100">
          {groups.map((group) => <SpecialGroup key={group.reason} reason={group.reason} count={group.count} rows={group.rows} folded={false} />)}
        </div>
      </Disclosure>
    </section>
  );
}

/** One reason: the count, the chip (a line of its own) and the words that are common to all of them; the line of a student carries only his difference. */
function SpecialGroup({ reason, count, rows, folded }: { reason: RegimeReason; count: number; rows: RegimeSpecial[]; folded: boolean }) {
  const list = (
    <>
      <ul className="divide-y divide-slate-100 text-sm text-slate-700">{rows.map((s) => <SpecialCompactRow key={s.membership_id || s.student_name} s={s} />)}</ul>
      {count > rows.length && <p className="text-slate-500">и ещё {count - rows.length}</p>}
    </>
  );
  return (
    <div className="py-3 text-sm" data-testid="regime-special-group" data-reason={reason}>
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <p className="font-semibold text-slate-900">{reasonCountText(count)}</p>
        <div className="min-w-0 space-y-1">
          <p><Chip size="sm" pill>{REASON_CHIP[reason]}</Chip></p>
          <p className="text-slate-600">{REASON_WHY[reason]}</p>
        </div>
      </div>
      {folded ? (
        <Disclosure label={`Показать ${reasonCountText(rows.length)}`} ariaLabel={`Показать ${reasonCountText(rows.length)}, ${REASON_CHIP[reason].toLowerCase()}`}>{list}</Disclosure>
      ) : list}
    </div>
  );
}

/** A student in a list under the header of his reason: «Имя · Группа · его отличие» in a grid, one font. */
function SpecialCompactRow({ s }: { s: RegimeSpecial }) {
  const text = specialText(s, true);
  return (
    <li className="grid gap-x-4 gap-y-0.5 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.5fr)]" data-testid="regime-special-row" data-reason={s.reason}>
      <p className="min-w-0 break-words font-semibold text-slate-900">{s.student_name}</p>
      <p className="min-w-0 break-words text-slate-600">{s.group_name}</p>
      {text && <DotText testId="regime-special-text" className="min-w-0 tabular-nums text-slate-800" text={text} />}
      <MarksNote show={marksNoteFor(s)} className="min-w-0 font-medium text-slate-700 sm:col-start-3" />
    </li>
  );
}

function SpecialRow({ s, chip }: { s: RegimeSpecial; chip: boolean }) {
  return (
    <li className="grid gap-x-4 gap-y-1 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" data-testid="regime-special-row" data-reason={s.reason}>
      <div className="min-w-0">
        <p className="break-words font-semibold text-slate-900">{s.student_name}</p>
        <p className="text-slate-600">{s.group_name}</p>
      </div>
      <div className="min-w-0 tabular-nums">
        {chip && <p className="mb-1"><Chip size="sm" pill>{REASON_CHIP[s.reason]}</Chip></p>}
        <DotText testId="regime-special-text" className="text-slate-800" text={specialText(s)} />
        <MarksNote show={marksNoteFor(s)} strong />
      </div>
    </li>
  );
}
