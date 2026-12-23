"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CalendarCheck, CheckCircle2, Eraser, Loader2, X } from "lucide-react";
import { FloatingPanel } from "@/components/ui/floating-panel";
import { Button } from "@/components/ui/button";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { IssuedDebtSection } from "@/components/money/issued-debt-block";
import { labelWithDebt } from "@/lib/issued-debt";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";
import { Checkbox } from "@/components/ui/checkbox";
import { tidyMoneyText } from "@/lib/money-format";
import {
  atStudentsWord,
  reasonHint,
  canApplyImport,
  canSave,
  importApplyProblem,
  errorRowIds,
  excelApplyLabel,
  excelFileLine,
  excelMissingLine,
  excelReportRows,
  excelRowText,
  noDebtDay,
  previewErrors,
  OPENING_OVER_PAYMENTS_CODE,
  OPENING_OVER_PAYMENTS_OK,
  previewWarnings,
  quickDates,
  reasonNeeded,
  reasonProblem,
  reviewParts,
  valueText,
  type OpeningBatchPreview,
  type OpeningsImportPreview,
  OPENING_CLOSE_NOTE,
  OPENING_REOPEN_ACTION,
  OPENING_REOPEN_CONFIRM,
} from "@/lib/openings";
import { formatDateRu } from "@/lib/payments";
import { pluralRu } from "@/lib/plural";
import { DateInput } from "@/components/ui/date-input";

const FIELD = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10 sm:text-sm";

// ── The bar of the selected rows ────────────────────────────────────────────

/**
 * The bar over the table while rows are selected: «Оплачено до …» (two quick dates and a date picker), «Долга нет» and «Очистить».
 * It only changes the drafts of the rows - nothing is written until «Проверить» → «Сохранить».
 */
export function OpeningsBulkBar({
  count, total, accountingStart, onPaidUntil, onNoDebt, onClear, onSelectAll, onDeselect,
}: {
  count: number;
  /** Every row the filters show that can be selected (for «Выбрать всех»). */
  total: number;
  accountingStart: string;
  onPaidUntil: (date: string) => void;
  onNoDebt: () => void;
  onClear: () => void;
  onSelectAll: () => void;
  onDeselect: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const trigger = useRef<HTMLButtonElement | null>(null);
  const quick = quickDates(accountingStart);
  const apply = (value: string) => { setOpen(false); setDate(""); onPaidUntil(value); };
  const button = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50";
  return (
    <div role="region" aria-label="Действия с выбранными" data-testid="openings-bulk-bar" className="rounded-2xl border border-primary-200 bg-white px-3.5 py-3 shadow-lg">
      <FloatingPanel open={open} triggerRef={trigger} onClose={() => setOpen(false)} width={320} label="Оплачено до" className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl">
        <div data-testid="openings-bulk-paid-panel">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-900">Оплачено до…</p>
            <Button type="button" onClick={() => setOpen(false)} aria-label="Закрыть" variant="ghost" size="icon"><X className="h-4 w-4" aria-hidden="true" /></Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {quick.map((item) => (
              <button key={item.date} type="button" onClick={() => apply(item.date)} data-testid="openings-quick-date" data-date={item.date} className="rounded-full border border-primary-200 bg-primary-50 px-3 py-1.5 text-sm font-medium text-primary-700 hover:bg-primary-100">{item.label}</button>
            ))}
          </div>
          <div className="mt-3 flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor="openings-bulk-date" className="mb-1 block text-xs font-semibold text-slate-600">Другая дата</label>
              <DateInput id="openings-bulk-date" value={date} onChange={(next) => setDate(next)} className={FIELD} />
            </div>
            <Button type="button" onClick={() => date && apply(date)} disabled={!date} data-testid="openings-bulk-paid-apply" variant="primary" size="md">Применить</Button>
          </div>
        </div>
      </FloatingPanel>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-slate-700" data-testid="openings-bulk-count">
          <span className="font-semibold text-slate-900">Выбрано: {count}</span>
          {count < total && <button type="button" onClick={onSelectAll} className="ml-2 font-medium text-primary-700 hover:underline">Выбрать всех ({total})</button>}
          <button type="button" onClick={onDeselect} className="ml-2 text-slate-500 hover:text-slate-800 hover:underline">Снять выбор</button>
        </p>
        <button ref={trigger} type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} data-testid="openings-bulk-paid" className={button}>
          <CalendarCheck className="h-4 w-4 text-slate-500" aria-hidden="true" /> Оплачено до…
        </button>
        <button type="button" onClick={onNoDebt} title={`Оплачено до ${formatDateRu(noDebtDay(accountingStart)).slice(0, 5)}: на начало учёта долга нет`} data-testid="openings-bulk-nodebt" className={button}>
          <CheckCircle2 className="h-4 w-4 text-slate-500" aria-hidden="true" /> Долга нет
        </button>
        <button type="button" onClick={onClear} data-testid="openings-bulk-clear" className={button}>
          <Eraser className="h-4 w-4 text-slate-500" aria-hidden="true" /> Очистить
        </button>
      </div>
    </div>
  );
}

// ── «Проверить» → the summary → «Сохранить» ────────────────────────────────

export interface ReviewState {
  phase: "loading" | "ready" | "saving" | "error";
  preview: OpeningBatchPreview | null;
  /** The refusal of the last call, in words (the dialog stays open: «Сохранить» may be pressed again). */
  error: string | null;
  /** What the dialog says first: the figures were refreshed (`PREVIEW_STALE`). */
  notice: string | null;
  /** The server asked for a reason although the preview did not (`REASON_REQUIRED` of the save). */
  reasonForced: boolean;
}

/** The summary of the batch: who, what, and what it does to the debts - the server's figures; the reason when there is money. */
export function OpeningsReviewDialog({
  state, reason, onReason, onSave, onClose, onDropErrors,
}: {
  state: ReviewState | null;
  reason: string;
  onReason: (value: string) => void;
  onSave: () => void;
  onClose: () => void;
  /** «Сохранить без этих строк»: the rows with an error are left out of the batch. */
  onDropErrors: () => void;
}) {
  const preview = state?.preview ?? null;
  const saving = state?.phase === "saving";
  const review = preview ? reviewParts(preview) : null;
  const errors = preview ? previewErrors(preview) : {};
  const errorIds = preview ? errorRowIds(preview) : [];
  const names = new Map((preview?.items ?? []).map((item) => [item.membership_id, item.student_name ?? "Ученик"] as const));
  const warnings = preview ? previewWarnings(preview) : [];
  // Money-1 V4 (walk Д4): a coverage that changes over payments is a WARNING with its own tick on the row, not an error and not a reason
  const [understood, setUnderstood] = useState<Record<string, boolean>>({});
  useEffect(() => { setUnderstood({}); }, [preview]);
  const overRows = warnings.filter((warning) => warning.code === OPENING_OVER_PAYMENTS_CODE);
  const unticked = overRows.filter((warning) => !understood[warning.id]).length;
  const needReason = Boolean(preview && reasonNeeded(preview)) || Boolean(state?.reasonForced);
  const problem = needReason ? reasonProblem(reason) : null;
  const saveable = Boolean(preview) && canSave(preview, reason) && !saving && (!state?.reasonForced || problem === null) && unticked === 0;
  // the line over the off button says the REAL reason it is off (errors / the tick / the reason), never the wrong one
  const why = saveable ? null
    : errorIds.length > 0 ? "Исправьте строки с ошибками или уберите их"
    : unticked > 0 ? (unticked === 1 ? `Отметьте «${OPENING_OVER_PAYMENTS_OK}» у строки` : `Отметьте «${OPENING_OVER_PAYMENTS_OK}» у каждой строки`)
    : needReason && problem ? problem
    : "Исправьте строки с ошибками или уберите их";
  const goodCount = preview ? preview.summary.changed : 0;

  const dropErrors = errorIds.length > 0 && goodCount > 0 ? <Button variant="ghost" onClick={onDropErrors} disabled={saving} data-testid="openings-review-drop-errors" className="max-md:min-h-11">Без этих строк</Button> : null;
  return (
    <Modal
      open={state !== null}
      title="Проверьте перед сохранением"
      onClose={onClose}
      busy={saving}
      size="lg"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={labelWithDebt(goodCount > 0 ? `Сохранить ${goodCount}` : "Сохранить", preview?.issued ?? null)} onPrimary={onSave} busy={saving} disabled={!saveable} why={why} whyId="openings-review-why" onCancel={onClose} cancelLabel={errorIds.length > 0 ? "Вернуться к таблице" : "Отмена"} testId="openings-review-save" extra={dropErrors} />}
    >
      <div className="space-y-3.5 pb-1" data-testid="openings-review">
        {state?.phase === "loading" && (
          <div className="flex items-center gap-2.5 py-6 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-primary-600" aria-hidden="true" /> Проверяем…</div>
        )}
        {state?.notice && (
          <p role="status" data-testid="openings-review-notice" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{state.notice}</p>
        )}
        {state?.error && (
          <p role="alert" data-testid="openings-review-error" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{state.error}</p>
        )}
        {review && preview && (
          <>
            {goodCount > 0 ? (
              <div className="space-y-1.5">
                <p className="text-base font-semibold text-slate-900" data-testid="openings-review-headline">{review.headline}</p>
                {review.parts.length > 0 && (
                  <ul className="space-y-0.5 text-sm text-slate-700" data-testid="openings-review-parts">
                    {review.parts.map((part) => <li key={part}>{part}</li>)}
                  </ul>
                )}
                <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-800" data-testid="openings-review-effect">{review.effect}</p>
                {review.notes.map((note) => <p key={note} className="text-sm text-slate-600">{note}</p>)}
              </div>
            ) : errorIds.length === 0 ? (
              <p className="text-sm text-slate-600" data-testid="openings-review-nothing">Ничего не изменится: в этих строках уже стоят такие же значения.</p>
            ) : null}
            {errorIds.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2.5" data-testid="openings-review-errors">
                <p className="text-sm font-semibold text-rose-800">Не получится сохранить: {errorIds.length} {pluralRu(errorIds.length, "строка", "строки", "строк")} с ошибкой — они отмечены в таблице</p>
                <ul className="mt-1 space-y-0.5 text-sm text-rose-800">
                  {errorIds.slice(0, 5).map((id) => <li key={id}><span className="font-medium">{names.get(id)}</span>: {errors[id]}</li>)}
                  {errorIds.length > 5 && <li>… и ещё {errorIds.length - 5}</li>}
                </ul>
              </div>
            )}
            {warnings.some((warning) => warning.code !== OPENING_OVER_PAYMENTS_CODE) && (
              <ul className="space-y-0.5 text-sm text-amber-800" data-testid="openings-review-warnings">
                {warnings.filter((warning) => warning.code !== OPENING_OVER_PAYMENTS_CODE).slice(0, 5).map((warning, index) => <li key={`${warning.id}-${index}`}><span className="font-medium">{warning.student}</span>: {warning.text}</li>)}
              </ul>
            )}
            {overRows.length > 0 && (
              <ul className="space-y-2" data-testid="openings-over-payments">
                {overRows.map((warning) => (
                  <li key={warning.id} className="space-y-1">
                    <Notice variant="warning" compact><span className="font-medium">{warning.student}</span>: {tidyMoneyText(warning.text)}</Notice>
                    <label className="flex min-h-10 items-center gap-2 text-sm text-slate-800">
                      <Checkbox checked={Boolean(understood[warning.id])} onChange={(event) => setUnderstood((previous) => ({ ...previous, [warning.id]: event.target.checked }))} data-testid="openings-over-payments-ok" />
                      {OPENING_OVER_PAYMENTS_OK}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <IssuedDebtSection block={preview.issued ?? null} />
            {needReason && (
              <div>
                <label htmlFor="openings-reason" className="mb-1 block text-xs font-semibold text-slate-600">
                  Причина <span className="font-normal text-slate-500">({reasonHint(preview.needs_reason.length)})</span>
                </label>
                <input id="openings-reason" value={reason} onChange={(event) => onReason(event.target.value)} maxLength={500} autoComplete="off" placeholder="Например: сверили с тетрадью учёта" data-testid="openings-reason" className={FIELD} />
                {reason !== "" && problem && <p className="mt-1 text-xs text-rose-700">{problem}</p>}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

// ── The Excel report ────────────────────────────────────────────────────────

export interface ExcelState {
  phase: "loading" | "ready" | "saving" | "error";
  fileName: string;
  report: OpeningsImportPreview | null;
  error: string | null;
  notice: string | null;
  reasonForced: boolean;
}

/** «Загрузить файл»: what the file says (read / changes / unchanged / errors with the row numbers), then «Применить N изменений». */
export function OpeningsExcelDialog({
  state, reason, onReason, onApply, onClose,
}: {
  state: ExcelState | null;
  reason: string;
  onReason: (value: string) => void;
  onApply: () => void;
  onClose: () => void;
}) {
  const report = state?.report ?? null;
  const saving = state?.phase === "saving";
  const rows = report ? excelReportRows(report.rows) : null;
  const review = report && report.summary.changed > 0 ? reviewParts(report) : null;
  const itemsById = new Map((report?.items ?? []).map((item) => [item.membership_id, item] as const));
  const missingLine = report ? excelMissingLine(report.file) : null;
  const needReason = Boolean(report && reasonNeeded(report)) || Boolean(state?.reasonForced);
  const applyable = canApplyImport(report, reason, Boolean(state?.reasonForced)) && !saving;
  const count = report?.batch_items.length ?? 0;
  const start = report?.accounting_start ?? "";

  return (
    <Modal
      open={state !== null}
      title="Файл с остатками"
      description={state?.fileName}
      onClose={onClose}
      busy={saving}
      size="lg"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={labelWithDebt(count > 0 ? excelApplyLabel(count) : "Применить", report?.issued ?? null)} onPrimary={onApply} busy={saving} disabled={!applyable} why={saving || !report ? null : importApplyProblem(report, reason, Boolean(state?.reasonForced))} whyId="openings-excel-why" onCancel={onClose} testId="openings-excel-apply" />}
    >
      <div className="space-y-3.5 pb-1" data-testid="openings-excel">
        {state?.phase === "loading" && <div className="flex items-center gap-2.5 py-6 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin text-primary-600" aria-hidden="true" /> Читаем файл…</div>}
        {state?.notice && <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{state.notice}</p>}
        {state?.error && <p role="alert" data-testid="openings-excel-error" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{state.error}</p>}
        {report && rows && (
          <>
            <div>
              <p className="text-sm font-semibold text-slate-900" data-testid="openings-excel-file-line">{excelFileLine(report.file)}</p>
              {missingLine && <p className="mt-0.5 text-sm text-slate-500" data-testid="openings-excel-missing">{missingLine}</p>}
            </div>
            {report.file.notes.length > 0 && (
              <ul role="status" data-testid="openings-excel-notes" className="space-y-1 rounded-xl bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
                {report.file.notes.map((note) => <li key={`${note.code}-${note.message}`} data-testid="openings-excel-note" data-code={note.code} className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{note.message}</li>)}
              </ul>
            )}
            {review && (
              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-800" data-testid="openings-excel-effect">{review.effect}</p>
            )}
            <IssuedDebtSection block={report.issued ?? null} />
            {rows.errors.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50/60 px-3 py-2.5" data-testid="openings-excel-errors">
                <p className="text-sm font-semibold text-rose-800">Эти строки не будут применены — исправьте их в файле и загрузите снова</p>
                <ul className="mt-1 max-h-44 space-y-0.5 overflow-y-auto text-sm text-rose-800">
                  {rows.errors.slice(0, 100).map((row) => (
                    <li key={row.row} data-testid="openings-excel-error-row">
                      {excelRowText(row)}
                      {row.student_name && <span className="text-rose-700/80"> ({row.student_name}{row.group_name ? `, ${row.group_name}` : ""})</span>}
                    </li>
                  ))}
                  {rows.errors.length > 100 && <li>… и ещё {rows.errors.length - 100}</li>}
                </ul>
              </div>
            )}
            {rows.changes.length > 0 && (
              <div data-testid="openings-excel-changes">
                <p className="mb-1 text-xs font-semibold text-slate-500">Что изменится</p>
                <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {rows.changes.slice(0, 200).map((row) => {
                    const item = row.membership_id ? itemsById.get(row.membership_id) : undefined;
                    return (
                      <li key={row.row} className="px-3 py-2 text-sm">
                        <p className="text-slate-900"><span className="font-medium">{row.student_name ?? item?.student_name ?? "Ученик"}</span>{(row.group_name ?? item?.group_name) && <span className="text-slate-500"> · {row.group_name ?? item?.group_name}</span>}</p>
                        {item && (
                          <p className="text-xs text-slate-600">
                            {valueText(item.before?.opening, start)} <span className="text-slate-500">→</span>{" "}
                            <span className={item.kind === "cleared" ? "font-medium text-rose-700" : "font-medium text-slate-800"}>{item.kind === "cleared" ? "остаток убрать" : valueText(item.target, start)}</span>
                          </p>
                        )}
                      </li>
                    );
                  })}
                  {rows.changes.length > 200 && <li className="px-3 py-2 text-xs text-slate-500">… и ещё {rows.changes.length - 200}</li>}
                </ul>
              </div>
            )}
            {needReason && (
              <div>
                <label htmlFor="openings-excel-reason" className="mb-1 block text-xs font-semibold text-slate-600">Причина <span className="font-normal text-slate-500">({reasonHint(0)})</span></label>
                <input id="openings-excel-reason" value={reason} onChange={(event) => onReason(event.target.value)} maxLength={500} autoComplete="off" data-testid="openings-excel-reason" className={FIELD} />
                {reason !== "" && reasonProblem(reason) && <p className="mt-1 text-xs text-rose-700">{reasonProblem(reason)}</p>}
              </div>
            )}
            {count === 0 && rows.errors.length === 0 && <p className="text-sm text-slate-600" data-testid="openings-excel-nothing">В файле нет изменений: остатки такие же, как в ALGO.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

// ── «Готово» ────────────────────────────────────────────────────────────────

/** «Готово — остальным остаток не нужен»: ends the checklist (state `done`); the banner of «Должники» goes away. */
export function OpeningsDoneDialog({ open, missing, busy, error, onConfirm, onClose }: { open: boolean; missing: number; busy: boolean; error: string | null; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title="Закончить заполнение остатков?"
      onClose={onClose}
      busy={busy}
      size="sm"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary="Да, готово" onPrimary={onConfirm} busy={busy} onCancel={onClose} testId="openings-done-confirm" />}
    >
      {missing === 0 ? <p className="text-sm text-slate-700">Список заполнен. Если всё внесено, можно завершить запуск учёта.</p> : (
        <p className="text-sm text-slate-700">У {missing} {atStudentsWord(missing)} остаток не заполнен. Если у них до начала учёта не было ни долга, ни оплаты вперёд, можно закончить: напоминание в «Должниках» исчезнет, а долги будут считаться с даты начала учёта.</p>
      )}
      <p className="mt-2 text-sm text-slate-500" data-testid="openings-close-consequence">{OPENING_CLOSE_NOTE}</p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-rose-700">{error}</p>}
    </Modal>
  );
}

/** «Вернуть запуск учёта»: one sentence of what changes; the server decides who may (`can_reopen_launch`). */
export function OpeningsReopenDialog({ open, busy, error, onConfirm, onClose }: { open: boolean; busy: boolean; error: string | null; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal
      open={open}
      title={OPENING_REOPEN_ACTION + "?"}
      onClose={onClose}
      busy={busy}
      size="sm"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary="Да, вернуть" onPrimary={onConfirm} busy={busy} onCancel={onClose} testId="openings-reopen-confirm" />}
    >
      <p className="text-sm text-slate-700">{OPENING_REOPEN_CONFIRM}</p>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-rose-700" data-testid="openings-reopen-error">{error}</p>}
    </Modal>
  );
}
