"use client";

import { IMPORT_OPENING_COLUMNS_HINT, importOpeningsReview } from "@/lib/payments-logica";
import { useState, useEffect, useRef } from "react";
import {
  Upload, Download, FileSpreadsheet, CheckCircle2, AlertTriangle,
  Loader2, Check, ArrowRight, ArrowLeft, X, ChevronDown,
} from "lucide-react";
import {
  orgApi, ImportPreviewResult, ImportCommitResult, ImportCounts,
} from "@/lib/api";
import type { ImportSkipped } from "@/lib/ops-b-types";
import { pluralRu } from "@/lib/plural";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";
import { saveBlobAs } from "@/lib/download";
import {
  IMPORT_REPORT_BUTTON,
  IMPORT_REPORT_FILENAME,
  importErrorText,
  importOutcome,
  importOutcomeInput,
  importReasonCount,
  importReasonGroups,
  importReportCsv,
  issueText,
  type ImportReasonGroup,
} from "@/lib/import-report";
import { FileInput } from "@/components/ui/file-input";
import { Button } from "@/components/ui/button";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void; // called after a successful commit (refresh lists)
}

type Step = "upload" | "review" | "done";

export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // On a phone the step takes the whole screen: a new error is scrolled into view so the footer never hides it (R3 #8)
  useEffect(() => { if (error) errorRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [error]);

  useEffect(() => {
    if (open) {
      setStep("upload"); setFile(null); setBusy(false); setError(null);
      setPreview(null); setResult(null); setDragging(false);
    }
  }, [open]);

  const errorCount = preview ? preview.issues.filter((i) => i.level === "error").length : 0;

  const handleDownloadTemplate = async () => {
    try {
      const blob = await orgApi.downloadImportTemplate();
      saveBlobAs(blob, "algo_import_template.xlsx");
    } catch (e: any) {
      setError(e.message || "Не удалось скачать шаблон");
    }
  };

  const pickFile = (f: File | null) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".xlsx")) {
      setError("Нужен файл .xlsx (Excel). Скачайте наш шаблон.");
      return;
    }
    setError(null);
    setFile(f);
  };

  const clearFile = () => {
    if (inputRef.current) inputRef.current.value = "";
    setFile(null);
    setError(null);
  };

  const runPreview = async () => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const pv = await orgApi.importPreview(file);
      setPreview(pv);
      setStep("review");
    } catch (e: any) {
      setError(importErrorText(e, "Ошибка проверки файла"));
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const res = await orgApi.importCommit(file);
      setResult(res);
      if (res.ok) {
        setStep("done");
        onImported?.();
      } else {
        // Data changed between preview and commit — show the fresh issues.
        setPreview((p) => (p ? { ...p, ok: false, issues: res.issues, counts: res.counts, skipped: res.skipped ?? p.skipped } : p));
        setError("Файл не прошёл повторную проверку — см. ошибки ниже.");
      }
    } catch (e: any) {
      setError(importErrorText(e, "Ошибка импорта"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Импорт данных"
      description={
        step === "upload" ? "Загрузите заполненный шаблон .xlsx"
          : step === "review" ? "Проверьте данные перед записью"
          : "Импорт завершён"
      }
      onClose={onClose}
      busy={busy}
      size="lg"
      bodyClassName="px-6 py-3 overflow-y-auto overscroll-contain min-h-0"
      footerClassName="flex flex-col gap-2 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6 pt-4"
      footer={
        <>
          <div className="text-xs text-slate-600">
            {step === "review" && preview && errorCount > 0 && (
              <span data-testid="import-error-count">{errorCount} {pluralRu(errorCount, ["ошибка", "ошибки", "ошибок"])}</span>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {step === "upload" && (
              <>
                <Button onClick={onClose} variant="ghost" size="md">Отмена</Button>
                <Button
                  onClick={runPreview}
                  disabled={!file || busy}
                  variant="primary" size="md"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  Далее
                </Button>
              </>
            )}
            {step === "review" && (
              <>
                <Button onClick={() => { setStep("upload"); setError(null); }} disabled={busy} variant="ghost" size="md">
                  <ArrowLeft className="w-4 h-4" /> Назад
                </Button>
                <Button
                  onClick={runCommit}
                  disabled={!preview?.ok || busy}
                  variant="primary" size="md"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Подтвердить импорт
                </Button>
              </>
            )}
            {step === "done" && (
              <Button onClick={onClose} variant="primary" size="md">Готово</Button>
            )}
          </div>
        </>
      }
    >
      <div className="pb-3">
        <StepBar step={step} />
      </div>
          {step === "upload" && (
            <UploadStep
              file={file}
              dragging={dragging}
              setDragging={setDragging}
              inputRef={inputRef}
              pickFile={pickFile}
              clearFile={clearFile}
              onDownloadTemplate={handleDownloadTemplate}
            />
          )}
          {step === "review" && preview && (
            <ReviewStep preview={preview} />
          )}
          {step === "done" && result && (
            <DoneStep result={result} />
          )}

          {error && (
            <div ref={errorRef} role="alert" className="mt-4 p-3 bg-red-50/80 border border-red-200 rounded-xl text-sm text-red-600 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{error}</span>
            </div>
          )}
    </Modal>
  );
}

// ── Stepper bar ─────────────────────────────────────────────────────────────
function StepBar({ step }: { step: Step }) {
  const idx = step === "upload" ? 0 : step === "review" ? 1 : 2;
  const labels = ["Загрузка", "Проверка", "Готово"];
  return (
    <div className="flex items-center gap-2">
      {labels.map((label, i) => (
        <div key={label} className="flex items-center gap-2 flex-1">
          <div className={`flex items-center gap-2 ${i <= idx ? "text-primary-600" : "text-slate-300"}`}>
            <div className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center ${i < idx ? "bg-primary-600 text-white" : i === idx ? "bg-primary-100 text-primary-700 ring-2 ring-primary-500" : "bg-slate-100 text-slate-500"}`}>
              {i < idx ? <Check className="w-3.5 h-3.5" /> : i + 1}
            </div>
            <span className="text-xs font-medium hidden sm:inline">{label}</span>
          </div>
          {i < labels.length - 1 && <div className={`h-0.5 flex-1 rounded ${i < idx ? "bg-primary-500" : "bg-slate-100"}`} />}
        </div>
      ))}
    </div>
  );
}

// ── Step 1: upload ──────────────────────────────────────────────────────────
function UploadStep({ file, dragging, setDragging, inputRef, pickFile, clearFile, onDownloadTemplate }: {
  file: File | null; dragging: boolean; setDragging: (v: boolean) => void;
  inputRef: React.RefObject<HTMLInputElement>; pickFile: (f: File | null) => void; clearFile: () => void;
  onDownloadTemplate: () => void;
}) {
  return (
    <div className="space-y-4">
      {/* Download template card */}
      <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-primary-50/60 border border-primary-100">
        <div className="flex items-start gap-3">
          <Download className="w-5 h-5 text-primary-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Шаг 1 — скачайте шаблон</p>
            <p className="text-xs text-slate-500 mt-0.5">Две вкладки: Группы и Ученики. Заполните и загрузите обратно.</p>
            <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{IMPORT_OPENING_COLUMNS_HINT}</p>
          </div>
        </div>
        <Button onClick={onDownloadTemplate} variant="secondary" size="md" className="shrink-0">
          Скачать .xlsx
        </Button>
      </div>

      {/* Dropzone */}
      <div>
        <p className="text-sm font-semibold text-slate-800 mb-1.5">Шаг 2 — загрузите заполненный файл</p>
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); pickFile(e.dataTransfer.files?.[0] ?? null); }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${dragging ? "border-primary-400 bg-primary-50/50" : "border-slate-200 hover:border-slate-300 bg-slate-50/50"}`}
        >
          <FileInput
            ref={inputRef}
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label="Файл .xlsx для импорта"
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <div className="flex items-center justify-center gap-3 text-slate-800">
              <FileSpreadsheet className="w-8 h-8 text-emerald-600" />
              <div className="text-left">
                <p className="text-sm font-semibold">{file.name}</p>
                <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} КБ · нажмите, чтобы заменить</p>
              </div>
              <button
                type="button"
                aria-label="Убрать файл"
                title="Убрать файл"
                onClick={(e) => { e.stopPropagation(); clearFile(); }}
                className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-slate-500">
              <Upload className="w-8 h-8 text-slate-400" />
              <p className="text-sm font-medium">Перетащите файл сюда или нажмите для выбора</p>
              <p className="text-xs text-slate-500">Только .xlsx, до 5 МБ</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Step 2: review ──────────────────────────────────────────────────────────
/** Three counters in one row: the number over, the caption under (equal columns; on a phone a caption may take two lines). */
function Counters({ items }: { items: Array<{ value: number; label: string }> }) {
  return (
    <ul data-testid="import-counters" className="grid grid-cols-3 divide-x divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50 text-center">
      {items.map((item) => (
        <li key={item.label} className="px-1 py-3 sm:px-3">
          <b className="block text-2xl font-bold leading-8 tabular-nums text-slate-900">{item.value}</b>
          <span className="block text-xs font-medium leading-4 text-slate-600">{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

/** One line of the list of reasons: the words and the count, the rows of the file open under it (a native `<details>`: the keyboard works, `aria-expanded` follows). */
function ReasonRow({ group }: { group: ImportReasonGroup }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group/reason" data-testid="import-reason" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary
        aria-expanded={open}
        className="flex cursor-pointer list-none items-start justify-between gap-3 px-3 py-2.5 text-[13px] font-medium leading-5 text-slate-800 marker:hidden group-open/reason:bg-slate-50 max-sm:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/40 [&::-webkit-details-marker]:hidden"
      >
        <span className="min-w-0 [overflow-wrap:anywhere]">{group.text} · {importReasonCount(group)}{group.tail}</span>
        <ChevronDown aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 group-open/reason:rotate-180" />
      </summary>
      <ul className="space-y-1 px-3 pb-2.5 pt-1.5 text-xs leading-4 text-slate-600">
        {group.rows.map((row, index) => (
          <li key={`${row.row}-${index}`} className="[overflow-wrap:anywhere]"><span className="tabular-nums text-slate-600">строка {row.row}</span> — {row.student || "—"}</li>
        ))}
      </ul>
    </details>
  );
}

/** The rows the import does not add and why (LOGIC-B O9): one line per (group, reason) with the rows under it; the informational rows are not here; the CSV has them all. */
export function ReasonList({ title, skipped }: { title: string; skipped: ImportSkipped[] | undefined }) {
  const groups = importReasonGroups(skipped);
  if (groups.length === 0) return null;
  return (
    <div data-testid="import-reasons">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h4 className="text-[13px] font-semibold text-slate-600">{title}</h4>
        <Button
          type="button"
          onClick={() => saveBlobAs(new Blob([importReportCsv(skipped)], { type: "text/csv;charset=utf-8" }), IMPORT_REPORT_FILENAME)}
          variant="secondary" size="sm"
        >
          <Download className="h-3.5 w-3.5" /> {IMPORT_REPORT_BUTTON}
        </Button>
      </div>
      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-100">
        {groups.map((group) => <ReasonRow key={group.key} group={group} />)}
      </div>
    </div>
  );
}

const WARNINGS_SHOWN = 5;

/** The warnings of the server in ONE yellow notice: the texts as the server wrote them («Строка n:» only before a text of a row; row 0 = the group or the file). */
function Warnings({ warnings }: { warnings: ImportPreviewResult["issues"] }) {
  const [all, setAll] = useState(false);
  if (warnings.length === 0) return null;
  const shown = all ? warnings : warnings.slice(0, WARNINGS_SHOWN);
  const rest = warnings.length - shown.length;
  return (
    <Notice variant="warning" testId="import-warnings" role="status">
      <ul className="space-y-1.5">
        {shown.map((issue, index) => <li key={index}>{issue.row > 0 ? `Строка ${issue.row}: ${issue.message}` : issue.message}</li>)}
      </ul>
      {rest > 0 && (
        <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-1" aria-expanded={false} onClick={() => setAll(true)}>ещё {rest}</Button>
      )}
    </Notice>
  );
}

export function ReviewStep({ preview }: { preview: ImportPreviewResult }) {
  const c: ImportCounts = preview.counts;
  const errors = preview.issues.filter((i) => i.level === "error");
  const warnings = preview.issues.filter((i) => i.level === "warning");
  if (!preview.ok) {
    return (
      <Notice variant="error" testId="import-errors" title="Исправьте файл и загрузите снова">
        <ul className="space-y-1">
          {errors.map((issue, index) => <li key={index}>{issueText(issue)}</li>)}
        </ul>
      </Notice>
    );
  }
  const created = (preview.groups_preview ?? []).filter((group) => group.action === "create").map((group) => `«${group.name}»`);
  const openingsIgnored = warnings.some((issue) => issue.code === "OPENINGS_IGNORED");
  const groupsBare = warnings.some((issue) => issue.code === "GROUPS_CREATED_BARE");
  const openings = openingsIgnored ? "" : importOpeningsReview(c.openings);
  return (
    <div className="space-y-4">
      <Counters items={[
        { value: c.students_enrolled, label: "Будет добавлено" },
        { value: c.students_unchanged, label: "Уже в группах" },
        { value: c.students_skipped, label: "Будет пропущено" },
      ]} />
      {(created.length > 0 && !groupsBare) || openings ? (
        <div className="space-y-1 text-xs leading-5 text-slate-600">
          {created.length > 0 && !groupsBare && <p data-testid="import-groups-new">Будут созданы группы: {created.join(", ")}</p>}
          {openings && <p data-testid="import-openings">{openings}</p>}
        </div>
      ) : null}
      <Warnings warnings={warnings} />
      <ReasonList title="Будут пропущены" skipped={preview.skipped} />
    </div>
  );
}

// ── Step 3: done ──────────────────────────────────────────────────────────────
export function DoneStep({ result }: { result: ImportCommitResult }) {
  const outcome = importOutcome(importOutcomeInput(result.counts));
  const created = result.created_groups ?? [];
  return (
    <div className="space-y-4">
      <Notice variant={outcome.tone} prominent testId="import-outcome" title={outcome.title}>{outcome.sub}</Notice>
      <ReasonList title="Не добавлены" skipped={result.skipped} />
      {created.length > 0 && (
        <p className="text-xs leading-5 text-slate-600">
          Созданы группы: {created.map((group) => `«${group.name}»`).join(", ")}. Отката импорта нет: ошибочно добавленных учеников архивируйте вручную.
        </p>
      )}
    </div>
  );
}
