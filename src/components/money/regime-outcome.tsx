"use client";

import { type ReactNode } from "react";
import { Chip } from "@/components/ui/chip";
import { Disclosure } from "@/components/ui/disclosure";
import { HelpHint } from "@/components/ui/help-hint";
import {
  REASON_CHIP, REASON_WHY, SPECIAL_FLAT_MAX, alreadyNewLine, basisLine, computedLine, hasSums, isPackageRow, lessonVerdict, moreGroupsLabel, reasonCountText, replacesLine,
  rowCells, sectionRight, sectionTitle, specialGroups, specialText, specialTitle, splitRows, studentsText, unchangedLine,
  type RegimeImpact, type RegimeRow, type RegimeSection, type RegimeSpecial,
} from "@/lib/regime-preview";

/**
 * REGIME-PREVIEW: THE one view of the outcome of a change of the way of payment - the window «Изменить способ оплаты?» and the record of the journal of the settings draw the same answer
 * the same way.  The head sentence, the sums, the dates and the words of a part are the server's (143).  Rows are groups with ONE outcome, in three columns «Группа / Без смены / После смены»
 * (a column under another on a phone); the names are ALWAYS behind the fold «Ученики»; the amber is only for a lesson that gets dearer.
 * `variant="journal"`: the sentence over it is the record's own text, so the head and the quiet lines are not drawn again.
 */
export function RegimeOutcome({ impact, variant = "window", stale = false, testId = "regime-outcome" }: { impact: RegimeImpact; variant?: "window" | "journal"; stale?: boolean; testId?: string }) {
  const journal = variant === "journal";
  const packageOnly = impact.sections.length > 0 && impact.sections.every((s) => s.rows.every(isPackageRow));
  const hasPackage = impact.sections.some((s) => s.rows.some(isPackageRow)) || impact.special.some((s) => s.reason === "package_running");
  const basis = journal ? null : basisLine(impact, hasPackage);
  const computed = hasSums(impact) ? computedLine(impact) : null;
  return (
    <div className={`space-y-3 text-sm leading-5 text-slate-700 ${stale ? "opacity-60" : ""}`} data-testid={testId} data-stale={stale ? "true" : undefined}>
      {impact.replaces_today && !journal && <p className="text-slate-600" data-testid="regime-replaces">{replacesLine(impact.replaces_today)}</p>}
      {!journal && impact.text && <p className="text-sm font-medium text-slate-900" data-testid="regime-summary">{impact.text}</p>}
      {basis && (
        <p className="flex items-center gap-1 text-slate-600" data-testid="regime-basis">
          <span>{basis.text}</span>
          <HelpHint text={basis.hint} testId="regime-basis-hint" />
        </p>
      )}
      {impact.unchanged_students > 0 && <p className="text-slate-600" data-testid="regime-unchanged">{unchangedLine(impact.unchanged_students)}</p>}
      {impact.already_on_new_students > 0 && <p className="text-slate-600" data-testid="regime-already-new">{alreadyNewLine(impact.already_on_new_students)}</p>}
      {impact.sections.map((section) => <Section key={section.switch_on} section={section} flat={packageOnly} />)}
      {impact.special_total > 0 && <Special impact={impact} />}
      {computed && <p className="text-xs text-slate-500" data-testid="regime-computed">{computed}</p>}
    </div>
  );
}

function Section({ section, flat }: { section: RegimeSection; flat: boolean }) {
  const { shown, rest } = splitRows(section.rows);
  const package_ = flat;
  return (
    <section data-testid="regime-section" data-switch={section.switch_on}>
      {!flat && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 pb-1">
          <h3 className="text-sm font-semibold text-slate-900" data-testid="regime-section-title">{sectionTitle(section)}</h3>
          <p className="text-xs text-slate-500">{sectionRight(section)}</p>
        </div>
      )}
      <div aria-hidden="true" className={`hidden border-b border-slate-200 pb-1 text-xs text-slate-500 sm:grid ${package_ ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" : COLS}`}>
        <span>Группа</span>
        {!package_ && <><span>Без смены</span><span>После смены</span></>}
      </div>
      <ul className="divide-y divide-slate-100">
        {shown.map((row, index) => <GroupRow key={`${row.group_id}-${index}`} row={row} />)}
      </ul>
      {rest.length > 0 && (
        <div data-testid="regime-more-groups">
          <Disclosure label={moreGroupsLabel(rest.length)} ariaLabel={`Показать: ${moreGroupsLabel(rest.length).toLowerCase()}`}>
            <ul className="divide-y divide-slate-100 text-sm text-slate-700">{rest.map((row, index) => <GroupRow key={`${row.group_id}-r${index}`} row={row} />)}</ul>
          </Disclosure>
        </div>
      )}
    </section>
  );
}

const COLS = "gap-x-4 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.35fr)]";

function Caption({ children }: { children: ReactNode }) {
  return <span data-col-caption="" className="mb-0.5 block text-xs text-slate-500 sm:hidden">{children}</span>;
}

function GroupRow({ row }: { row: RegimeRow }) {
  const package_ = isPackageRow(row);
  const verdict = package_ ? lessonVerdict(row) : null;
  const cells = rowCells(row);
  return (
    <li className="py-3" data-testid="regime-row" data-group={row.group_id}>
      <div className={`grid gap-y-2 ${package_ ? "sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4" : COLS}`}>
        <div className="min-w-0">
          <p className="break-words font-semibold text-slate-900">{row.group_name}</p>
          <p className="text-slate-600">{studentsText(row.students)}</p>
        </div>
        {package_ ? (
          <div className="min-w-0">
            {verdict ? (
              <p className="flex flex-wrap items-baseline justify-between gap-x-3" data-testid="regime-verdict">
                <span className="font-semibold text-slate-900" data-testid="regime-verdict-title">{verdict.title}</span>
                {verdict.delta && <span className={`font-medium tabular-nums ${verdict.rise ? "text-amber-800" : "text-slate-600"}`} data-testid="regime-verdict-delta">{verdict.delta}</span>}
              </p>
            ) : <p className="font-semibold text-slate-900">Цена урока та же</p>}
            {row.package_from && <p className="text-slate-600">Пакет начнётся {row.package_from.charAt(0).toLowerCase() + row.package_from.slice(1)}</p>}
          </div>
        ) : (
          <>
            <div className="min-w-0 tabular-nums">
              <Caption>Без смены</Caption>
              <p className="text-slate-800">{cells.withoutSum}</p>
              <p className="text-slate-600">{cells.withoutDates}</p>
            </div>
            <div className="min-w-0 tabular-nums">
              <Caption>После смены</Caption>
              <p className="font-semibold text-slate-900">{cells.afterSum}</p>
              <p className="text-slate-600">{cells.afterDates}</p>
              {cells.nextNote && <p className="text-slate-600">{cells.nextNote}</p>}
            </div>
          </>
        )}
      </div>
      <Disclosure label="Ученики" ariaLabel={`Показать учеников группы ${row.group_name}`} testId="regime-names">
        <ul className="grid gap-x-6 text-sm leading-6 text-slate-700 sm:grid-cols-2">
          {row.student_names.map((name, index) => <li key={`${name}-${index}`} className="break-words" data-testid="regime-name">{name}</li>)}
        </ul>
        {row.names_more > 0 && <p className="text-slate-500">и ещё {row.names_more}</p>}
      </Disclosure>
    </li>
  );
}

function Special({ impact }: { impact: RegimeImpact }) {
  const grouped = impact.special_total > SPECIAL_FLAT_MAX;
  const hidden = impact.special_total - impact.special.length;
  return (
    <section data-testid="regime-special">
      <h3 className="border-b border-slate-200 pb-1 text-sm font-semibold text-slate-900" data-testid="regime-special-title">{specialTitle(impact)}</h3>
      {grouped ? (
        <div className="divide-y divide-slate-100">
          {specialGroups(impact).map((group) => (
            <div key={group.reason} className="py-3" data-testid="regime-special-group" data-reason={group.reason}>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold text-slate-900">{reasonCountText(group.count)}</span><Chip size="sm" pill>{REASON_CHIP[group.reason]}</Chip></p>
              <p className="mt-1 text-slate-600">{REASON_WHY[group.reason]}</p>
              <Disclosure label={`Показать ${reasonCountText(group.rows.length)}`} ariaLabel={`Показать: ${reasonCountText(group.rows.length)}, ${REASON_CHIP[group.reason].toLowerCase()}`}>
                <ul className="divide-y divide-slate-100 text-sm text-slate-700">
                  {group.rows.map((s) => <SpecialRow key={s.membership_id || s.student_name} s={s} chip={false} />)}
                </ul>
                {group.count > group.rows.length && <p className="text-slate-500">и ещё {group.count - group.rows.length}</p>}
              </Disclosure>
            </div>
          ))}
        </div>
      ) : (
        <ul className="divide-y divide-slate-100">{impact.special.map((s) => <SpecialRow key={s.membership_id || s.student_name} s={s} chip />)}</ul>
      )}
      {!grouped && hidden > 0 && <p className="pt-1 text-slate-500">и ещё {hidden}</p>}
    </section>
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
        <p data-testid="regime-special-text" className="text-slate-800">{specialText(s)}</p>
      </div>
    </li>
  );
}
