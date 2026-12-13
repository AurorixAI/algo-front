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
  QUESTIONS_CHANGED, buildDecisions, fileIssues, holdsCard, pruneAnswers, pruneOverrides, questionsRefusal, unansweredQuestions,
  type LocalAnswer, type LocalAnswers, type RowOverrides,
} from "@/lib/import-questions";
import {
  FoldedLine, PresumedFold, QUESTIONS_LEFT, QUESTIONS_NEXT, QuestionsSection, RECALC_RETRY, WARNINGS_FOLDED,
} from "@/components/import/import-questions";
import { RECALC_FAILED, RECALC_DELAY_MS, useImportRecount } from "@/lib/use-import-recount";
import { askConfirm } from "@/lib/confirm-dialog";
import type { ImportQuestion } from "@/lib/ops-b-types";
import {
  IMPORT_REPORT_BUTTON,
  IMPORT_REPORT_FILENAME,
  importErrorText,
  importOutcome,
  importOutcomeInput,
  importReasonCount,
  importReasonGroups,
  importReportCsv,
  importWarningLines,
  importWarningText,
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

/** The question before the window closes with answers that are not written (SPEC 22.2): the common confirmation of the product (`askConfirm`, drawn by `ConfirmHost`). */
const CLOSE_WITH_ANSWERS = { title: "Закрыть без записи?", message: "Ответы на вопросы не сохранятся", confirmLabel: "Закрыть", cancelLabel: "Остаться" };
export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The commit refused the file the preview let through: the red block of the file errors says so (ONE block, no second red line under it). */
  const [recheck, setRecheck] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  // ALGO-80 step 4: the answers of the person (the server counts the plan again with them), the rows switched to «another student», the cards opened by «Изменить»
  const [answers, setAnswers] = useState<LocalAnswers>({});
  const [overrides, setOverrides] = useState<RowOverrides>({});
  const [editing, setEditing] = useState<ReadonlySet<string>>(new Set());
  /** The cards answered anew whose count the server has not answered yet: they stay open (the `answered` they carry is the old one). */
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  /** The write (or a re-count) found the data of the centre changed: ONE line over the questions until the next answer. */
  const [changedLine, setChangedLine] = useState<string | null>(null);
  /** The card kept open after its answer (a note under it, the switches, the rows): it folds when the person answers another question or goes on. */
  const [held, setHeld] = useState<string | null>(null);
  const recount = useImportRecount((res) => {
    const refusal = adopt(res, "preview");
    if (refusal) setChangedLine(refusal.message);
  });
  const closing = useRef(false);
  // On a phone the step takes the whole screen: a new error is scrolled into view so the footer never hides it (R3 #8)
  useEffect(() => { if (error) errorRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [error]);

  useEffect(() => {
    if (open) {
      recount.stop();
      setStep("upload"); setFile(null); setBusy(false); setError(null);
      setPreview(null); setResult(null); setDragging(false); setRecheck(false);
      setAnswers({}); setOverrides({}); setEditing(new Set()); setDirty(new Set()); setChangedLine(null); setHeld(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the window resets when it opens
  }, [open]);

  const errorCount = preview ? fileIssues(preview.issues).filter((i) => i.level === "error").length : 0;
  const unanswered = preview?.ok ? unansweredQuestions(preview.questions).length : 0;
  const hasAnswers = Object.keys(answers).length > 0 || Object.keys(overrides).length > 0;

  /** Crosses, the backdrop, Esc and the buttons all come here: answers that are not written are not lost silently (SPEC 22.2). */
  const requestClose = async () => {
    if (closing.current) return;
    if (step !== "done" && hasAnswers) {
      closing.current = true;
      const leave = await askConfirm(CLOSE_WITH_ANSWERS).finally(() => { closing.current = false; });
      if (!leave) return;
    }
    onClose();
  };

  const handleDownloadTemplate = async () => {
    try {
      const blob = await orgApi.downloadImportTemplate();
      saveBlobAs(blob, "algo_import_template.xlsx");
    } catch (e: any) {
      setError(e.message || "Не удалось скачать шаблон");
    }
  };

  /** Another file is another plan: its answers, the rows switched to «another student» and the plan of the old file go. */
  const resetAnswers = () => {
    recount.stop();
    setPreview(null); setAnswers({}); setOverrides({}); setEditing(new Set()); setDirty(new Set()); setChangedLine(null); setHeld(null);
  };

  const pickFile = (f: File | null) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".xlsx")) {
      setError("Нужен файл .xlsx (Excel). Скачайте наш шаблон.");
      return;
    }
    setError(null);
    if (f !== file) resetAnswers();
    setFile(f);
  };

  const clearFile = () => {
    if (inputRef.current) inputRef.current.value = "";
    resetAnswers();
    setFile(null);
    setError(null);
  };

  /**
   * A new state of the server (a re-count or a refused write): its questions, the rows «counted as the same», the counters and the lists replace the old ones; an answer to a question that is
   * gone is dropped.  A re-count is taken WHOLE (its warnings too: they depend on the answers); the refusal of a write carries no lists of its own, so the warnings of the plan stand until the count that follows.
   */
  const adopt = (res: ImportPreviewResult | ImportCommitResult, from: "preview" | "commit") => {
    const refusal = questionsRefusal(res.issues);
    setDirty(new Set());
    setAnswers((a) => pruneAnswers(res.questions ?? [], a));
    setOverrides((o) => pruneOverrides(res.presumed, o));
    if (!refusal) { setPreview(res as ImportPreviewResult); return refusal; }
    // the refusal of the questions is not a defect of the file
    setPreview((p) => (p ? {
      ...p, ...(from === "preview" ? (res as ImportPreviewResult) : {}),
      ok: !fileIssues(res.issues).some((issue) => issue.level === "error"),
      counts: res.counts, skipped: res.skipped ?? p.skipped,
      questions: res.questions, presumed: res.presumed, presumed_texts: res.presumed_texts, plan_token: res.plan_token,
      issues: from === "preview" ? res.issues : p.issues,
    } : p));
    return refusal;
  };

  /** The count for the state that the person has just made (passed in: a redraw has not happened yet). */
  const recalc = (delay: number, next: { preview?: ImportPreviewResult; answers?: LocalAnswers; overrides?: RowOverrides } = {}) => {
    const p = next.preview ?? preview;
    if (!file || !p) return;
    recount.start({ file, planToken: p.plan_token, questions: p.questions ?? [], answers: next.answers ?? answers, overrides: next.overrides ?? overrides }, delay);
  };

  const answer = (question: ImportQuestion, next: LocalAnswer) => {
    const nextAnswers = { ...answers, [question.id]: next };
    setAnswers(nextAnswers);
    setEditing((e) => { const n = new Set(e); n.delete(question.id); return n; });
    setDirty((d) => new Set(d).add(question.id));
    setHeld(holdsCard(question, next) ? question.id : null);
    setChangedLine(null);
    recalc(RECALC_DELAY_MS, { answers: nextAnswers });
  };
  const edit = (id: string) => setEditing((e) => new Set(e).add(id));
  const toggleOverride = (row: number, other: boolean) => {
    setHeld(null);
    const nextOverrides = { ...overrides };
    if (other) nextOverrides[row] = "other"; else delete nextOverrides[row];
    setOverrides(nextOverrides);
    setChangedLine(null);
    recalc(RECALC_DELAY_MS, { overrides: nextOverrides });
  };
  /** «К следующему вопросу»: the first card still waiting for an answer comes into view and its first option has the focus. */
  const goToNext = () => {
    setHeld(null);
    // after the card kept open has folded
    requestAnimationFrame(() => {
      const card = reviewRef.current?.querySelector<HTMLElement>('[data-testid="import-question"][data-answered="false"]');
      if (!card) return;
      card.scrollIntoView?.({ block: "center", behavior: "smooth" });
      card.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
    });
  };

  const runPreview = async () => {
    if (!file) return;
    recount.stop();
    setBusy(true); setError(null);
    setEditing(new Set()); setDirty(new Set()); setChangedLine(null); setHeld(null);
    try {
      // «Назад» → «Далее» with the same file: the answers given go in this first preview (another file has none: `resetAnswers`)
      const again = preview && hasAnswers ? buildDecisions(preview.plan_token, preview.questions ?? [], answers, overrides) : undefined;
      const pv = await orgApi.importPreview(file, again);
      adopt(pv, "preview");
      if (!preview) setPreview(pv);
      setRecheck(false);
      setStep("review");
    } catch (e: any) {
      setError(importErrorText(e, "Ошибка проверки файла"));
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file || !preview) return;
    recount.stop();
    setBusy(true); setError(null);
    try {
      const res = await orgApi.importCommit(file, buildDecisions(preview.plan_token, preview.questions ?? [], answers, overrides));
      if (res.ok) {
        // the server has written: always «Готово» (SPEC 22.1)
        setResult(res);
        setStep("done");
        onImported?.();
      } else if (questionsRefusal(res.issues)) {
        // QUESTIONS_PENDING / QUESTIONS_CHANGED: nothing was written; the person stays here with the questions of the server and answers again (the count starts from what the server just said)
        const refusal = adopt(res, "commit");
        setChangedLine(refusal ? refusal.message : null);
        recalc(0, { preview: { ...preview, plan_token: res.plan_token, questions: res.questions }, answers: pruneAnswers(res.questions ?? [], answers), overrides: pruneOverrides(res.presumed, overrides) });
      } else {
        // Data changed between preview and commit — show the fresh issues.
        setResult(res);
        setPreview((p) => (p ? { ...p, ok: false, issues: res.issues, counts: res.counts, skipped: res.skipped ?? p.skipped } : p));
        setRecheck(true);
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
      onClose={requestClose}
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
            {step === "review" && unanswered > 0 && (
              <div data-testid="import-left" className="flex flex-col items-start">
                <span role="status">{QUESTIONS_LEFT}: {unanswered}</span>
                <Button type="button" variant="ghost" size="md" className="-ml-3 min-h-11 max-md:min-h-11 text-primary-700" onClick={goToNext}>{QUESTIONS_NEXT}</Button>
              </div>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {step === "upload" && (
              <>
                <Button onClick={requestClose} variant="ghost" size="md">Отмена</Button>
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
                <Button onClick={() => { recount.stop(); setStep("upload"); setError(null); }} disabled={busy} variant="ghost" size="md">
                  <ArrowLeft className="w-4 h-4" /> Назад
                </Button>
                <Button
                  onClick={runCommit}
                  disabled={!preview?.ok || busy || recount.recalcing || recount.error !== null || unanswered > 0}
                  variant="primary" size="md"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  Подтвердить импорт
                </Button>
              </>
            )}
            {step === "done" && (
              <Button onClick={requestClose} variant="primary" size="md">Готово</Button>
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
            <div
              ref={reviewRef}
              // a click anywhere outside the card kept open lets it fold (after the click, never under the press: a card that folds at the press moves the next one away)
              onClick={(event) => { if (held && !(event.target as Element).closest?.(`[data-question-id="${held}"]`)) setHeld(null); }}
            >
              <ReviewStep
                preview={preview}
                recheck={recheck}
                ui={{ answers, editing: new Set([...editing, ...dirty]), held, overrides, recalcing: recount.recalcing, recalcError: recount.error, changedLine, locked: busy, onAnswer: answer, onEdit: edit, onToggleOverride: toggleOverride, onRetry: recount.retry }}
              />
            </div>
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
/**
 * Three counters in one row (the fourth, «Ждут решения», only while rows wait for an answer): the number over, the caption under (equal columns; on a phone a caption may take two lines).
 * Four counters: four equal columns from `sm`, a 2x2 grid on a phone - the dividers are drawn per cell so that no line hangs at the start of the second row.
 */
const FOUR_CELL_LOOK = ["", "border-l border-slate-100", "border-t border-slate-100 sm:border-l sm:border-t-0", "border-l border-t border-slate-100 sm:border-t-0"];
function Counters({ items }: { items: Array<{ value: number; label: string; testId?: string }> }) {
  const four = items.length === 4;
  return (
    <ul data-testid="import-counters" className={`grid rounded-2xl border border-slate-100 bg-slate-50 text-center ${four ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3 divide-x divide-slate-100"}`}>
      {items.map((item, index) => (
        <li key={item.label} data-testid={item.testId} className={`px-1 py-3 sm:px-3 ${four ? FOUR_CELL_LOOK[index] : ""}`}>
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
/** The fourth counter while rows wait for an answer: the number is the server's `students_pending` (T1b). */
const PENDING_COUNTER = "Ждут решения";

/** The warnings of the server in ONE yellow notice: the texts as the server wrote them; the same text of several rows is one line («… · строки 3, 4, 5»); «Строка n:» only before a text of ONE row; row 0 = the group or the file. */
function Warnings({ warnings }: { warnings: ImportPreviewResult["issues"] }) {
  const [all, setAll] = useState(false);
  const lines = importWarningLines(warnings);
  if (lines.length === 0) return null;
  const shown = all ? lines : lines.slice(0, WARNINGS_SHOWN);
  const rest = lines.length - shown.length;
  return (
    <Notice variant="warning" testId="import-warnings" role="status">
      <ul className="space-y-1.5">
        {shown.map((line, index) => <li key={index} className="[overflow-wrap:anywhere]">{importWarningText(line)}</li>)}
      </ul>
      {rest > 0 && (
        <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-1" aria-expanded={false} onClick={() => setAll(true)}>ещё {rest}</Button>
      )}
    </Notice>
  );
}

/** What the step «Проверка» needs besides the answer of the server: the answers given and the handlers (absent: no questions are drawn). */
export interface ReviewUi {
  answers: LocalAnswers;
  editing: ReadonlySet<string>;
  held: string | null;
  overrides: RowOverrides;
  recalcing: boolean;
  recalcError: string | null;
  changedLine: string | null;
  /** The write is on its way: the answers cannot change any more (an answer given after the press would stay unaccounted). */
  locked: boolean;
  onAnswer: (question: ImportQuestion, next: LocalAnswer) => void;
  onEdit: (id: string) => void;
  onToggleOverride: (row: number, other: boolean) => void;
  onRetry: () => void;
}

export function ReviewStep({ preview, recheck = false, ui }: { preview: ImportPreviewResult; recheck?: boolean; ui?: ReviewUi }) {
  const c: ImportCounts = preview.counts;
  const issues = fileIssues(preview.issues);
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");
  if (!preview.ok) {
    return (
      <Notice variant="error" testId="import-errors" title={recheck ? "Файл не прошёл повторную проверку — исправьте его и загрузите снова" : "Исправьте файл и загрузите снова"}>
        <ul className="space-y-1">
          {errors.map((issue, index) => <li key={index}>{issueText(issue)}</li>)}
        </ul>
      </Notice>
    );
  }
  const openingsIgnored = warnings.some((issue) => issue.code === "OPENINGS_IGNORED");
  const openings = openingsIgnored ? "" : importOpeningsReview(c.openings);
  const questions = preview.questions ?? [];
  const waiting = unansweredQuestions(questions).length > 0;
  const warningLines = importWarningLines(warnings).length;
  return (
    <div className="space-y-4">
      <div aria-busy={ui?.recalcing || undefined} className={ui?.recalcing ? "opacity-70 transition-opacity" : "transition-opacity"}>
        <Counters items={[
          { value: c.students_enrolled, label: "Будет добавлено" },
          { value: c.students_unchanged, label: "Уже в группах" },
          { value: c.students_skipped, label: "Будет пропущено" },
          ...((c.students_pending ?? 0) > 0 ? [{ value: c.students_pending ?? 0, label: PENDING_COUNTER, testId: "import-pending" }] : []),
        ]} />
      </div>
      {openings && <p data-testid="import-openings" className="text-xs leading-5 text-slate-600">{openings}</p>}
      {ui?.recalcError && (
        <Notice variant="error" compact testId="import-recalc-error" action={<Button type="button" variant="secondary" size="md" className="min-h-11 max-md:min-h-11" onClick={ui.onRetry}>{RECALC_RETRY}</Button>}>
          {RECALC_FAILED}
        </Notice>
      )}
      {ui?.changedLine && <Notice variant="info" compact testId="import-changed">{ui.changedLine}</Notice>}
      {ui && (
        // while the write is on its way nothing of the answers can change (SPEC 22.3)
        <fieldset disabled={ui.locked} className="m-0 min-w-0 space-y-4 border-0 p-0">
          <QuestionsSection questions={questions} answers={ui.answers} editing={ui.editing} held={ui.held} onAnswer={ui.onAnswer} onEdit={ui.onEdit} />
          {(preview.presumed?.length ?? 0) > 0 && preview.presumed_texts && (
            <PresumedFold presumed={preview.presumed ?? []} texts={preview.presumed_texts} overrides={ui.overrides} onToggle={ui.onToggleOverride} />
          )}
        </fieldset>
      )}
      {waiting && warningLines > 0
        ? <FoldedLine label={`${WARNINGS_FOLDED}: ${warningLines}`} testId="import-warnings-folded"><Warnings warnings={warnings} /></FoldedLine>
        : <Warnings warnings={warnings} />}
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
