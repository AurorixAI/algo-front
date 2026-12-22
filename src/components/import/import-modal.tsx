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
import { Disclosure } from "@/components/ui/disclosure";
import { saveBlobAs } from "@/lib/download";
import {
  QUESTIONS_PENDING, applyAction, buildDecisions, fileIssues, isNothingWrittenRefusal, leftRows, putAnswer, questionsRefusal, removeRows, removedWords, rowsLimitWords, seenAnswers, staleRows, undoAction,
  type ImportAnswers, type ImportGroup,
} from "@/lib/import-check";
import {
  COUNTING_REASON, COUNT_RETRY, FoldedLine, MATCHES_LEFT, MATCHES_NEXT, MatchesSection, WARNINGS_FOLDED,
  type AppliedAction,
} from "@/components/import/import-matches";
import { COUNT_DELAY_MS, COUNT_FAILED, useImportCheck } from "@/lib/use-import-check";
import { askConfirm } from "@/lib/confirm-dialog";
import type { ImportReviewRow, ImportSituationAction } from "@/lib/ops-b-types";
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
  notAddedWords,
  closeIsTheWay,
  nothingToAdd,
  nothingToWrite,
  type ImportReasonGroup,
} from "@/lib/import-report";
import { opsErrorCode } from "@/lib/ops-errors";
import { FileInput } from "@/components/ui/file-input";
import { Button } from "@/components/ui/button";

interface ImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported?: () => void; // called after a successful commit (refresh lists)
}

type Step = "upload" | "review" | "done";

/** SPEC 39.8: on the button while the write is on its way (a service word of the screen). */
const WRITING = "Записываем…";
/** SPEC 47.1: on the same button while the file is looked at again after a cut line (nothing is being written then). */
const CHECKING = "Проверяем…";
/** SPEC 44.2: words of the screen's own frame for a write without an answer (the 409 uses the server's words when it has them). */
export const WRITE_LOST = "Связь прервалась. Запись могла пройти — проверяем файл ещё раз";
export const WRITE_BUSY = "Запись ещё идёт. Подождите и проверьте файл ещё раз";
export const WRITE_RECHECK = "Проверить";
/** SPEC 45.2: after the file is looked at again - what is left to write; and nothing is: the way out is «Закрыть». */
export const WRITE_LOST_CHECKED = "Связь прервалась во время записи. Файл проверен заново — ниже то, что ещё не записано.";
export const WRITE_LOST_DONE = "Связь прервалась во время записи. Файл проверен заново — всё уже записано.";
export const WRITE_CLOSE = "Закрыть";
/** SPEC 55.7: after a 409 / «запись ещё идёт» the person looked at the file again and nothing is left: the same rule as after a cut line, with its own words (no line was cut). */
export const WRITE_DONE_AFTER_WAIT = "Запись закончилась. Файл проверен заново — всё уже записано.";
/** SPEC 55.8: the fuse of the server refused the write before it began (nothing is written): the screen's own words, no look at the file. */
export const WRITE_OVERLOAD = "Сервер занят — ничего не записано. Повторите через несколько секунд.";
/** SPEC 51.1: the screen's own words when the plan changed between two answers of the server and the server has none of its own (a refusal of the write carries its words). */
export const PLAN_CHANGED = "Данные в центре изменились, пока окно было открыто. Проверьте ответы.";
const PLAN_CHANGED_HEAD = "Данные в центре изменились, пока окно было открыто.";
/** S-Z 1: the refusal of the write says «подтвердите ещё раз», but nothing is left to add and the main button is «Закрыть»: the screen's words stand in place of the sentence of the server (the rows it touched are named after them as before). */
export const CHANGED_NOTHING_TO_ADD = "Данные в центре изменились, пока вы отвечали. Добавлять больше нечего.";
/** SPEC 62.5 (а): the notice with the rows the server took the answers off (`dropped_rows` / `changed_rows`) that stay in the list; no rows - the plain words. */
export const changedWords = (rows: readonly number[]): string => (rows.length > 0 ? `${PLAN_CHANGED_HEAD} ${removedWords(rows)}` : PLAN_CHANGED);
/** Why «Подтвердить импорт» waits: after a 409 until the file is looked at again (SPEC 46.4).  When everything is written already (48.3) there is no such button: the footer's main button is «Закрыть». */
export const COMMIT_WAITS_RECHECK = "Сначала проверьте файл ещё раз — нажмите «Проверить»";
/** The notice over the list about the write that got no clear answer (SPEC 45.2, 46.4): the same place as «данные изменились». */
export type CommitLine = { kind: "lost" | "lost-checked" | "lost-done" | "busy" | "overload"; text: string; /** SPEC 70.2.2: «lost-done» with rows skipped: nothing to add, but not «всё записано» (the number of the rows). */ skipped?: number };
/** SPEC 70.2.1: the file could not be read at the choice (it was changed or removed on the disk): nothing is chosen. */
export const FILE_UNREADABLE = "Не удалось прочитать файл. Выберите его ещё раз";
/** SPEC 70.2.1: under the name of the file on the first step. */
export const FILE_FIXED_HINT = "Исправили файл? Выберите его ещё раз";
/** The same bytes: the answers of the person stay (SPEC 70.2.1). */
const sameBytes = (a: ArrayBuffer | null, b: ArrayBuffer): boolean => {
  if (!a || a.byteLength !== b.byteLength) return false;
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  for (let i = 0; i < left.length; i += 1) if (left[i] !== right[i]) return false;
  return true;
};
/** The question before the window closes with answers that are not written (SPEC 22.2): the common confirmation of the product (`askConfirm`, drawn by `ConfirmHost`). */
const CLOSE_WITH_ANSWERS = { title: "Закрыть без записи?", message: "Ответы на вопросы не сохранятся", confirmLabel: "Закрыть", cancelLabel: "Остаться" };
export function ImportModal({ open, onClose, onImported }: ImportModalProps) {
  const [step, setStep] = useState<Step>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  /** The write itself is on its way (not the look at the file): the words on the main button. */
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);
  const [result, setResult] = useState<ImportCommitResult | null>(null);
  const [dragging, setDragging] = useState(false);
  /** The commit refused the file the preview let through: the red block of the file errors says so (ONE block, no second red line under it). */
  const [recheck, setRecheck] = useState(false);
  /** SPEC 62.6: the limit of rows per sheet, said on the first step before a file is chosen (the server's number; null = the server did not say: no hint). */
  const [maxRows, setMaxRows] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  /** SPEC 70.2.1: the bytes of the chosen file as they were READ at the choice (the file is sent from memory: the person may change it on the disk meanwhile) and the number of the last choice (a slow read of an older one is dropped). */
  const fileBytes = useRef<ArrayBuffer | null>(null);
  const pickTicket = useRef(0);
  /** SPEC 70.2.3: the write of THIS window was cut: the plan that moved after it is the person's own doing, not news (until a look at the file after it ends). */
  const ownWrite = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  // ALGO-80 step 5: the answers of the person by row (the server counts the plan again with them), the rows opened by «Изменить»,
  // and the answers the shown plan was counted for (SPEC 39.2: a row whose answer is another is «being checked»: no words of the server under it)
  const [answers, setAnswers] = useState<ImportAnswers>({});
  const [editing, setEditing] = useState<ReadonlySet<number>>(new Set());
  const [counted, setCounted] = useState<ImportAnswers>({});
  /** SPEC 39.1: after a refusal of the write the list stays open until the person presses «Подтвердить импорт» again. */
  const [holdOpen, setHoldOpen] = useState(false);
  /** The last ready action of a group («Для всех N»): ONE line over its rows with «Отменить» until the person answers anything else. */
  const [applied, setApplied] = useState<AppliedAction | null>(null);
  /** The write (or a count) found the data of the centre changed, or an answer unfit: ONE line over the list until the next answer. */
  const [changedLine, setChangedLine] = useState<string | null>(null);
  const refusalMessage = useRef<string | null>(null);
  /** SPEC 44.2: what the person is told when the write got no answer («lost») or another write of the centre is still on («busy»). */
  const [commitLine, setCommitLine] = useState<CommitLine | null>(null);
  /** «К следующему»: the row to bring into view (a new object = a new request). */
  const [jump, setJump] = useState<{ row: number } | null>(null);
  // SPEC 62.5: the answers as the screen holds them right now (each carries the key of its row - it is only SENT) and the token of the last plan taken while no write of the centre was on
  const commitLineKind = useRef<CommitLine["kind"] | null>(null);
  const answersNow = useRef<ImportAnswers>({});
  const tokenNow = useRef<string | undefined>(undefined);
  /** SPEC 63.1: a write of the centre was met in this window (a 409, a cut line, a preview with `import_running`) - after it a file with nothing left is «уже записано». */
  const writeSeen = useRef(false);
  /** SPEC 55.7 / 55.8: since the write was met - did the person give an answer to a row that was NOT asked again (`reopened`: the rows the server took the answer off)?  An answer given after the failure is not the answer of the write: «всё уже записано» is not said. */
  const sinceWrite = useRef<{ touched: boolean; reopened: Set<string> }>({ touched: false, reopened: new Set() });
  const touch = (rows: string[]) => { if (writeSeen.current && rows.some((row) => !sinceWrite.current.reopened.has(row))) sinceWrite.current.touched = true; };
  /**
   * SPEC 63.1: ONE rule for every way back to the screen after a write (a 409, a cut line, the write of another person): the file looked at again has nothing to write (no student to add, no new teacher or group), no row asks for an answer
   * (the rows the server took the answer off are asked again: `taken.waiting`), and the person gave no answer of his own after the write was met - then it is «всё уже записано» with «Закрыть»: no «Подтвердить», no notice of rows
   * (a row that is not on the screen as a question is not named).  The context: a write was met, or the server took an answer off (the centre changed under the window).  Returns whether the state was set.
   */
  const concludeWritten = (res: { ok: boolean; counts: ImportCounts; import_running?: boolean }, taken: { waiting: boolean; dropped: boolean }, words: string): boolean => {
    if (!(writeSeen.current || taken.dropped)) return false;
    if (!res.ok || res.import_running === true || taken.waiting || sinceWrite.current.touched || !nothingToAdd(res.counts)) return false;
    // SPEC 70.2.2: «всё уже записано» only when no row was skipped; else one sentence with the same number as the counter
    setCommitLine(nothingToWrite(res.counts) ? { kind: "lost-done", text: words } : { kind: "lost-done", text: notAddedWords(res.counts.students_skipped), skipped: res.counts.students_skipped });
    setChangedLine(null);
    return true;
  };
  const check = useImportCheck((res, snapshot) => {
    const taken = adopt(res, "preview", snapshot.answers);
    if (taken.changed) setChangedLine((line) => line ?? changedWords(taken.noticed));
    if (res.import_running) setCommitLine(null);       // 55.1: «идёт запись» is the main word: the preview's own line takes the place of any line of a cut write
    // a write that got no answer or another person's write: the file counted again - when the count finds nothing left, everything is written (63.1); else the answers the server took off are counted again without them
    const written = concludeWritten(res, taken, commitLineKind.current === "lost-checked" ? WRITE_LOST_DONE : WRITE_DONE_AFTER_WAIT);
    if (taken.dropped && !written) recount(0, { planToken: tokenNow.current, answers: taken.kept });
  });
  const closing = useRef(false);
  /** SPEC 80.2: the footer's main button as the last settled count made it (true = «Закрыть»). */
  const closeWay = useRef(false);
  // On a phone the step takes the whole screen: a new error is scrolled into view so the footer never hides it (R3 #8)
  useEffect(() => { if (error) errorRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [error]);

  useEffect(() => {
    if (!open) return undefined;
    let current = true;
    void orgApi.getImportMaxRows().then((rows) => { if (current) setMaxRows(rows); });
    return () => { current = false; };
  }, [open]);

  useEffect(() => {
    if (open) {
      check.stop();
      setStep("upload"); setFile(null); setBusy(false); setError(null);
      setPreview(null); setResult(null); setDragging(false); setRecheck(false);
      setAnswers({}); setEditing(new Set()); setCounted({}); setHoldOpen(false); setApplied(null); setChangedLine(null); setCommitLine(null); setJump(null);
      tokenNow.current = undefined; sinceWrite.current = { touched: false, reopened: new Set() }; writeSeen.current = false;
      fileBytes.current = null; pickTicket.current += 1; ownWrite.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the window resets when it opens
  }, [open]);

  answersNow.current = answers;
  commitLineKind.current = commitLine?.kind ?? null;
  const errorCount = preview ? fileIssues(preview.issues).filter((i) => i.level === "error").length : 0;
  const stale = staleRows(preview?.review, answers, counted);
  const unanswered = preview?.ok ? leftRows(preview.review, stale).length : 0;
  const hasAnswers = Object.keys(answers).length > 0;
  /** SPEC 63.6: only an answer the person SEES is lost by closing: the answer of a row that stopped being a question stays in the memory just to go to the server. */
  const seesAnswers = seenAnswers(preview?.review, answers, counted).length > 0;
  /** Why «Подтвердить импорт» waits besides the answers: after a 409 until the file is looked at again (46.4); the file looked at again has nothing left to write (45.2). */
  // 51.2: the preview itself says a write of the centre is on - the same notice and the same wait as after a 409
  const runningLine: CommitLine | null = preview?.import_running ? { kind: "busy", text: WRITE_BUSY } : null;
  /** 62.5: while a write of the centre is on, the list is read-only: nothing of the answers can change. */
  const readOnly = busy || preview?.import_running === true;
  // 55.1: «идёт запись» (the server says so) is the main word over every line of a write that got no clear answer
  const shownLine = runningLine ?? commitLine;
  const commitReason = shownLine?.kind === "busy" ? COMMIT_WAITS_RECHECK : null;
  /**
   * 48.3 / 80.2: the file has nothing left to write (said after a write, or counted so) - the way out is «Закрыть», there is nothing to confirm.  While the server counts (or an answer waits to be counted) the button stays the one that
   * was, off: it does not flash between the two (`closeWay`).
   */
  const lostDone = commitLine?.kind === "lost-done";
  const settled = !busy && stale.size === 0;
  const closeNow = closeIsTheWay({ lostDone, ok: preview?.ok === true, counting: check.counting, error: check.error !== null, unanswered, waiting: commitReason !== null, counts: preview?.counts });
  if (step !== "review") closeWay.current = false;
  else if (lostDone || (settled && !check.counting)) closeWay.current = closeNow;
  const allWritten = closeWay.current;
  // S-Z 1: «Закрыть» is the main button - the sentence of the server asking to confirm again would contradict it
  const shownChanged = allWritten && changedLine && refusalMessage.current && changedLine.startsWith(refusalMessage.current) ? `${CHANGED_NOTHING_TO_ADD}${changedLine.slice(refusalMessage.current.length)}` : changedLine;
  const closeReady = lostDone || (settled && !check.counting);
  // S-Z2: the same rule for the two lines about a WRITE (the pool's «ничего не записано», the cut line with the file looked at again): with «Закрыть» as the main button there is no write to repeat
  const shownCommitLine = allWritten && (shownLine?.kind === "overload" || shownLine?.kind === "lost-checked") ? null : shownLine;

  /** Crosses, the backdrop, Esc and the buttons all come here: answers that are not written are not lost silently (SPEC 22.2). */
  const requestClose = async () => {
    if (closing.current) return;
    if (step !== "done" && seesAnswers) {
      closing.current = true;
      const leave = await askConfirm(CLOSE_WITH_ANSWERS).finally(() => { closing.current = false; });
      if (!leave) return;
    }
    onClose();
  };

  const handleDownloadTemplate = async () => {
    try {
      const { blob, filename } = await orgApi.downloadImportTemplate();
      saveBlobAs(blob, filename);          // the name of the server: it is in the language of the person (UZ-С4)
    } catch (e: any) {
      setError(e.message || "Не удалось скачать шаблон");
    }
  };

  /** Another file is another plan: its answers and the plan of the old file go. */
  const resetAnswers = () => {
    check.stop();
    setPreview(null); setAnswers({}); setEditing(new Set()); setCounted({}); setHoldOpen(false); setApplied(null); setChangedLine(null); setCommitLine(null); setJump(null);
    tokenNow.current = undefined; sinceWrite.current = { touched: false, reopened: new Set() }; writeSeen.current = false; ownWrite.current = false;
  };

  /**
   * SPEC 70.2.1: the field forgets its value after EVERY choice (the same path chosen again fires `change`); the file is READ into memory at the choice and only the read bytes are sent (a file changed on the disk after the choice
   * is not «нет связи»); a file that can not be read is said so and nothing else changes (the file chosen before and the answers stay).  A second choice compares the CONTENT: the same bytes - the answers stay, other bytes - another plan, the answers begin again.
   */
  const pickFile = async (f: File | null) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".xlsx")) {
      setError("Нужен файл .xlsx (Excel). Скачайте наш шаблон.");
      return;
    }
    const ticket = ++pickTicket.current;
    let bytes: ArrayBuffer;
    try {
      bytes = await f.arrayBuffer();
    } catch {
      // S-Y (73, screen): a choice that can not be read changes NOTHING - the file chosen before and the answers of the person stay, only the error is said
      if (ticket !== pickTicket.current) return;
      setError(FILE_UNREADABLE);
      return;
    }
    if (ticket !== pickTicket.current) return;
    setError(null);
    if (!file || !sameBytes(fileBytes.current, bytes)) resetAnswers();
    fileBytes.current = bytes;
    setFile(new File([bytes], f.name, { type: f.type, lastModified: f.lastModified }));
  };

  const clearFile = () => {
    if (inputRef.current) inputRef.current.value = "";
    pickTicket.current += 1;
    fileBytes.current = null;
    resetAnswers();
    setFile(null);
    setError(null);
  };

  /**
   * A new state of the server (a count, a look at the file again, or a refused write): its list, its groups, the counters and the lists replace the old ones.  A count is taken WHOLE (its warnings too: they depend on the answers); the refusal
   * of a write carries no lists of its own, so the warnings of the plan stand until the count that follows.
   * SPEC 62.5: the screen does NOT compare keys: it takes off the answers of exactly the rows the server names (`dropped_rows` of a count, `changed_rows` of the refusal) and `setApplied(null)` (what a ready action put is forgotten).
   * `noticed` = the named rows that STAY in the list AND are on the screen as a question (they wait for an answer: the notice with their numbers; SPEC 63.1 - a row that is no question is not named: the person looks for it in vain).
   * A change of the token of the plan with no act of the person (not `own`) is a notice too.  While a write of the centre is on (`import_running`) the list is READ-ONLY: the plan is shown, but the answers, the token and what the server names are not touched.
   */
  const adopt = (res: ImportPreviewResult | ImportCommitResult, from: "preview" | "commit", countedFor: ImportAnswers, own = false) => {
    // only a refusal of a WRITE carries `QUESTIONS_*` (SPEC 70.2.4): a count names the stale answers in `dropped_rows`
    const refusal = from === "commit" ? questionsRefusal(res.issues) : null;
    if ((res as { import_running?: boolean }).import_running === true) {
      writeSeen.current = true;
      setPreview(res as ImportPreviewResult);
      setCounted(countedFor);
      return { refusal: null, changed: false, dropped: false, waiting: false, noticed: [] as number[], kept: answersNow.current };
    }
    const named = from === "commit" ? (res as ImportCommitResult).changed_rows : (res as ImportPreviewResult).dropped_rows;
    const { answers: kept, removed } = removeRows(answersNow.current, named);
    const listed = res.review ?? preview?.review ?? [];
    const rowOf = new Map(listed.map((row) => [row.row, row] as const));
    const stays = removed.map(Number).filter((row) => rowOf.has(row));
    const waiting = stays.filter((row) => rowOf.get(row)?.required);
    // the plan that moved after the write of THIS window is its own doing, not news (SPEC 70.2.3)
    const tokenMoved = !own && !ownWrite.current && tokenNow.current !== undefined && res.plan_token !== undefined && res.plan_token !== tokenNow.current;
    const changed = waiting.length > 0 || tokenMoved;
    for (const row of removed) sinceWrite.current.reopened.add(row);
    if (res.plan_token !== undefined) tokenNow.current = res.plan_token;
    ownWrite.current = false;
    if (removed.length > 0) { answersNow.current = kept; setAnswers(kept); setApplied(null); setEditing(new Set()); }
    if (changed) { setApplied(null); setEditing(new Set()); setHoldOpen(true); }
    setCounted(countedFor);
    if (!refusal) {
      // the answers are the person's: what the server shows as chosen never overwrites them
      setPreview(res as ImportPreviewResult);
    } else {
      // the refusal of the answers is not a defect of the file
      setPreview((p) => (p ? {
        ...p,
        ok: !fileIssues(res.issues).some((issue) => issue.level === "error"),
        counts: res.counts, skipped: res.skipped ?? p.skipped,
        review: res.review, situations: res.situations, plan_token: res.plan_token,
      } : p));
    }
    return { refusal, changed, dropped: removed.length > 0, waiting: waiting.length > 0, noticed: waiting, kept };
  };

  /** The count for the state that the person has just made (passed in: a redraw has not happened yet). */
  const recount = (delay: number, next: { planToken?: string; answers?: ImportAnswers } = {}) => {
    if (!file || !preview) return;
    check.start({ file, planToken: next.planToken ?? tokenNow.current ?? preview.plan_token, answers: next.answers ?? answers }, delay);
  };

  /** An answer of the person to a row: it replaces the old one, the rest of the list waits for the count of the server. */
  const answerRow = (row: number, part: { who?: string | null; second_group?: string | null }, keepKey = false) => {
    // 62.5: the key of the answer is the key the row has on the list the person looks at
    const next = putAnswer(answers, row, part, preview?.review?.find((one) => one.row === row)?.row_key ?? "", keepKey);
    touch([String(row)]);
    setAnswers(next);
    setEditing((e) => { const n = new Set(e); n.delete(row); return n; });
    setApplied(null);
    setChangedLine(null);
    recount(COUNT_DELAY_MS, { answers: next });
  };
  const answerWho = (row: number, key: string) => answerRow(row, { who: key, second_group: null });
  const answerSecond = (row: ImportReviewRow, key: string) => answerRow(row.row, { second_group: key }, true);
  const edit = (row: number) => setEditing((e) => new Set(e).add(row));

  /** «Для всех N»: the ready map of the server goes in as it is; the former answers of those rows wait behind «Отменить». */
  const applyGroupAction = (group: ImportGroup, action: ImportSituationAction) => {
    const done = applyAction(answers, action, stale);
    touch(Object.keys(done.former));
    setAnswers(done.answers);
    setApplied({ situation: group.key, label: action.label, former: done.former, resultText: action.result_text || undefined });
    setChangedLine(null);
    recount(COUNT_DELAY_MS, { answers: done.answers });
  };
  const undoGroupAction = () => {
    if (!applied) return;
    const back = undoAction(answers, applied.former);
    touch(Object.keys(applied.former));
    setAnswers(back);
    setApplied(null);
    recount(COUNT_DELAY_MS, { answers: back });
  };
  /** «К следующему»: the first row still waiting for an answer comes into view and its first control has the focus. */
  const goToNext = (review: ImportReviewRow[] | undefined = preview?.review, rowsChecked: ReadonlySet<number> = stale) => {
    const row = leftRows(review, rowsChecked)[0];
    if (row) setJump({ row: row.row });
  };

  /**
   * `own`: the look at the file after the person's own write that got no answer - the plan moved by that write is no news, and its rows are said inside the line of that write (63.2), not in a second notice.
   * Returns the plan with what the screen took off: `noticed` (the rows that ask again), and `written` (63.1: nothing is left - the state «уже записано» is already set).
   */
  const runPreview = async (own = false): Promise<(ImportPreviewResult & { dropped: boolean; waiting: boolean; noticed: number[]; written: boolean }) | null> => {
    if (!file) return null;
    check.stop();
    setBusy(true); setError(null);
    setEditing(new Set()); setApplied(null); setChangedLine(null);
    try {
      // «Назад» → «Далее» with the same file: the answers given go in this first preview (another file has none: `resetAnswers`)
      const again = preview && hasAnswers ? buildDecisions(tokenNow.current ?? preview.plan_token, answers) : undefined;
      const pv = await orgApi.importPreview(file, again);
      const taken = adopt(pv, "preview", again ? answers : {}, own);
      if (!preview) setPreview(pv);
      setRecheck(false);
      setStep("review");
      // 62.5: the file looked at again (after a cut line, or «Назад» → «Далее») - the server names the answers it did not count: they go, with the notice of their rows, and the count follows without them
      if (taken.changed && !own) setChangedLine((line) => line ?? changedWords(taken.noticed));
      const written = concludeWritten(pv, taken, own ? WRITE_LOST_DONE : WRITE_DONE_AFTER_WAIT);
      if (taken.dropped && !written) recount(0, { planToken: tokenNow.current, answers: taken.kept });
      return { ...pv, dropped: taken.dropped, waiting: taken.waiting, noticed: taken.noticed, written };
    } catch (e: any) {
      setError(importErrorText(e, "Ошибка проверки файла"));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const runCommit = async () => {
    if (!file || !preview) return;
    check.stop();
    setBusy(true); setWriting(true); setError(null); setHoldOpen(false); setCommitLine(null);
    sinceWrite.current = { touched: false, reopened: new Set() };
    try {
      const res = await orgApi.importCommit(file, buildDecisions(tokenNow.current ?? preview.plan_token, answers));
      if (res.ok) {
        // the server has written: always «Готово» (SPEC 22.1)
        setResult(res);
        setStep("done");
        onImported?.();
      } else if (questionsRefusal(res.issues)) {
        // QUESTIONS_PENDING / QUESTIONS_CHANGED / QUESTIONS_INVALID: nothing was written; the person stays here with the list of the server and answers again (the count starts from what the server just said)
        // SPEC 39.1: the list of the refusal is counted for NO answer of ours: the rows with a kept answer are «being checked» until the count that goes out at once comes; the list stays open until the next press
        // 62.5: the answers of the rows the server names (`changed_rows`) are dropped (adopt) and said with their numbers; the rest wait for the count that goes out at once
        const taken = adopt(res, "commit", {});
        refusalMessage.current = taken.refusal?.message ?? null;
        setChangedLine(taken.refusal ? (taken.noticed.length > 0 ? `${taken.refusal.message} ${removedWords(taken.noticed)}` : taken.refusal.message) : null);
        setApplied(null);
        setHoldOpen(true);
        recount(0, { planToken: tokenNow.current, answers: taken.kept });
        if (taken.refusal?.code === QUESTIONS_PENDING) goToNext(res.review, staleRows(res.review, taken.kept, {}));
      } else {
        // Data changed between preview and commit — show the fresh issues.
        setResult(res);
        setPreview((p) => (p ? { ...p, ok: false, issues: res.issues, counts: res.counts, skipped: res.skipped ?? p.skipped } : p));
        setRecheck(true);
      }
    } catch (e: any) {
      const status = (e as { status?: unknown })?.status;
      if (opsErrorCode(e) === "IMPORT_IN_PROGRESS" || status === 409) {
        writeSeen.current = true;
        // SPEC 44.2: another write of the centre is on its way: the server's words as they are, and the way on - to look at the file again
        setCommitLine({ kind: "busy", text: (e instanceof Error && e.message.trim()) || WRITE_BUSY });
      } else if (isNothingWrittenRefusal(e)) {
        // SPEC 55.8: the fuse of the server refused the write before it began: nothing is written - no look at the file, no «запись могла пройти»; the button works at once
        setCommitLine({ kind: "overload", text: WRITE_OVERLOAD });
      } else if (typeof status === "number" && (status === 0 || status === 408 || status >= 500)) {
        // SPEC 44.2: no answer to the write (a cut line, a time-out, a 5xx): it may have gone through - the file is looked at again at once (it shows «уже в группе» for what was written)
        writeSeen.current = true;
        ownWrite.current = true;
        setCommitLine({ kind: "lost", text: WRITE_LOST });
        setWriting(false);
        setBusy(false);
        const again = await runPreview(true);
        // SPEC 45.2: the second state of the line - the file is looked at again; nothing left to add = everything is written (the counts are the server's)
        // 51.1 / 51.2: «всё уже записано» only when nothing waits for an answer and no answer of ours was dropped (then the count that follows tells)
        if (again?.ok && again.import_running) {
          // 55.1: the write of the centre is still on (the cut was the proxy's): «Запись ещё идёт…» with «Проверить» is the whole word; the plan moved by our own write is no news
          setCommitLine(null); setChangedLine(null);
        } else if (again?.ok) {
          // 63.1: nothing is left - the state «всё уже записано» is set by the look itself (one rule for every way back); else what is left: ONE line (63.2) - the cut, the new look, the rows that ask again
          if (!again.written) setCommitLine({ kind: "lost-checked", text: again.noticed.length > 0 ? `${WRITE_LOST_CHECKED} ${removedWords(again.noticed)}` : WRITE_LOST_CHECKED });
        }
        else setCommitLine(null);
        return;
      } else {
        setError(importErrorText(e, "Ошибка импорта"));
      }
    } finally {
      setWriting(false);
      setBusy(false);
    }
  };

  /** «Проверить» after a 409 / «запись ещё идёт»: the file is looked at again; the write has ended and nothing is left = the same «всё уже записано» as after a cut line (55.7, 63.1: the look itself sets it). */
  const recheckAfterWait = async () => {
    setCommitLine(null);
    const again = await runPreview();
    if (again?.import_running) setChangedLine(null);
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
      bodyClassName="px-4 py-3 sm:px-6 overflow-y-auto overscroll-contain min-h-0"
      footerClassName="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6 pt-4"
      footer={
        <>
          <div className="text-xs text-slate-600">
            {step === "review" && preview && errorCount > 0 && (
              <span data-testid="import-error-count">{errorCount} {pluralRu(errorCount, ["ошибка", "ошибки", "ошибок"])}</span>
            )}
            {step === "review" && check.counting && (
              <span data-testid="import-counting" role="status" className="block">{COUNTING_REASON}</span>
            )}
            {step === "review" && commitReason && (
              <span data-testid="import-commit-reason" role="status" className="block">{commitReason}</span>
            )}
            {step === "review" && unanswered > 0 && (
              <div data-testid="import-left" className="flex flex-wrap items-center gap-x-1">
                <span role="status">{MATCHES_LEFT}: {unanswered}</span>
                <Button type="button" variant="ghost" size="md" className="-ml-3 min-h-11 max-md:min-h-11 text-primary-700" onClick={() => goToNext()}>{MATCHES_NEXT}</Button>
              </div>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
            {step === "upload" && (
              <>
                <Button onClick={requestClose} variant="ghost" size="md">Отмена</Button>
                <Button
                  onClick={() => runPreview()}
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
                <Button onClick={() => { check.stop(); setStep("upload"); setError(null); }} disabled={busy} variant="ghost" size="md">
                  <ArrowLeft className="w-4 h-4" /> Назад
                </Button>
                {allWritten ? (
                  <Button onClick={() => { onImported?.(); onClose(); }} disabled={!closeReady} variant="primary" size="md" aria-label={lostDone && !commitLine?.skipped ? `${WRITE_CLOSE} — файл записан` : undefined}>{WRITE_CLOSE}</Button>
                ) : (
                  <Button
                    onClick={runCommit}
                    disabled={!preview?.ok || busy || check.counting || check.error !== null || unanswered > 0 || commitReason !== null}
                    variant="primary" size="md"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    {/* 47.1: the write is «Записываем…», the second look at the file after a cut line is «Проверяем…» */}
                    {busy ? (writing ? WRITING : CHECKING) : "Подтвердить импорт"}
                  </Button>
                )}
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
              maxRows={maxRows}
            />
          )}
          {step === "review" && preview && (
            <ReviewStep
              preview={preview}
              recheck={recheck}
              ui={{ answers, editing, stale, holdOpen, applied, jump, counting: check.counting, countError: check.error, countRetryable: check.retryable, changedLine: shownChanged, locked: busy, readOnly, onWho: answerWho, onSecond: answerSecond, onEdit: edit, onAction: applyGroupAction, onUndo: undoGroupAction, onRetry: check.retry, commitLine: shownCommitLine, onRecheck: recheckAfterWait }}
            />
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
function UploadStep({ file, dragging, setDragging, inputRef, pickFile, clearFile, onDownloadTemplate, maxRows }: {
  maxRows: number | null;
  file: File | null; dragging: boolean; setDragging: (v: boolean) => void;
  inputRef: React.RefObject<HTMLInputElement>; pickFile: (f: File | null) => void | Promise<void>; clearFile: () => void;
  onDownloadTemplate: () => void;
}) {
  return (
    <div className="space-y-4">
      {/* Download template card */}
      {/* SPEC 63.4: on a phone the button goes UNDER the text, the whole width (beside it the heading broke into three lines); from `sm` as it was: the button to the right */}
      <div className="flex flex-col gap-3 p-4 rounded-2xl bg-primary-50/60 border border-primary-100 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Download className="w-5 h-5 text-primary-600 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-slate-800">Шаг 1 — скачайте шаблон</p>
            <p className="text-xs text-slate-500 mt-0.5">Две вкладки: Группы и Ученики. Заполните и загрузите обратно.</p>
            <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{IMPORT_OPENING_COLUMNS_HINT}</p>
          </div>
        </div>
        <Button onClick={onDownloadTemplate} variant="secondary" size="md" className="w-full sm:w-auto sm:shrink-0">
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
                <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} КБ</p>
                <p data-testid="import-file-hint" className="text-xs text-slate-500">{FILE_FIXED_HINT}</p>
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
              <p data-testid="import-limits" className="text-xs text-slate-500">{maxRows !== null ? `Только .xlsx, до 5 МБ, ${rowsLimitWords(maxRows)}` : "Только .xlsx, до 5 МБ"}</p>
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
        <li key={item.label} data-testid={item.testId} className={`py-3 sm:px-3 ${four ? `px-1 ${FOUR_CELL_LOOK[index]}` : "px-0"}`}>
          <b className="block text-2xl font-bold leading-8 tabular-nums text-slate-900">{item.value}</b>
          <span className={`block text-xs font-medium leading-4 text-slate-600 ${four ? "" : "max-sm:tracking-tight"}`}>{item.label}</span>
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
const NO_ROWS: ReadonlySet<number> = new Set();
/** The fourth counter while rows wait for an answer: its number is `leftRows` (the rows of the shown plan that need an answer, without the rows being checked). */
const PENDING_COUNTER = "Нужен ответ";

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
        {shown.map((line, index) => (
          <li key={index} className="[overflow-wrap:anywhere]">
            {importWarningText(line)}
            {line.names && <Disclosure label="Группы" testId="import-warning-groups"><ul className="space-y-0.5">{line.names.map((name) => <li key={name} className="[overflow-wrap:anywhere]">{name}</li>)}</ul></Disclosure>}
          </li>
        ))}
      </ul>
      {rest > 0 && (
        <Button type="button" variant="ghost" size="sm" className="-ml-3 mt-1" aria-expanded={false} onClick={() => setAll(true)}>ещё {rest}</Button>
      )}
    </Notice>
  );
}

/** What the step «Проверка» needs besides the answer of the server: the answers given and the handlers (absent: no list is drawn). */
export interface ReviewUi {
  answers: ImportAnswers;
  editing: ReadonlySet<number>;
  /** SPEC 39.2: the rows whose answer is not the one the shown plan was counted for. */
  stale: ReadonlySet<number>;
  /** SPEC 39.1: the list stays open after a refusal of the write. */
  holdOpen: boolean;
  applied: AppliedAction | null;
  jump: { row: number } | null;
  counting: boolean;
  countError: string | null;
  /** Spec 85: a repeat can help (a cut line, 5xx); false - a refusal for a reason, its words stand and there is no «Повторить». */
  countRetryable?: boolean;
  changedLine: string | null;
  /** SPEC 45.2 / 46.4: the write that got no clear answer; its notice stands over the list, where «данные изменились» stands. */
  commitLine?: CommitLine | null;
  onRecheck?: () => void;
  /** The write is on its way: the answers cannot change any more (an answer given after the press would stay unaccounted); the button «Проверить» waits too. */
  locked: boolean;
  /** 62.5: nothing of the answers can change - the write of this window is on its way, or a write of the centre is (`import_running`): the list is read-only. */
  readOnly?: boolean;
  onWho: (row: number, key: string) => void;
  onSecond: (row: ImportReviewRow, key: string) => void;
  onEdit: (row: number) => void;
  onAction: (group: ImportGroup, action: ImportSituationAction) => void;
  onUndo: () => void;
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
  const review = preview.review ?? [];
  // SPEC 39.2 / 39.9: ONE number for «Нужен ответ», «Осталось ответить», the write and the fold of the warnings: the rows that wait (the server's `required` of the shown plan without the rows being checked)
  const left = leftRows(review, ui?.stale ?? NO_ROWS).length;
  const waiting = left > 0;
  const warningLines = importWarningLines(warnings).length;
  return (
    <div className="space-y-4">
      <div aria-busy={ui?.counting || undefined} className={ui?.counting ? "opacity-70 transition-opacity" : "transition-opacity"}>
        <Counters items={[
          { value: c.students_enrolled, label: "Будет добавлено" },
          { value: c.students_unchanged, label: "Уже в группах" },
          { value: c.students_skipped, label: "Будет пропущено" },
          ...(left > 0 ? [{ value: left, label: PENDING_COUNTER, testId: "import-pending" }] : []),
        ]} />
      </div>
      {openings && <p data-testid="import-openings" className="text-xs leading-5 text-slate-600">{openings}</p>}
      {ui?.countError && (
        <Notice variant="error" compact testId="import-recalc-error" action={ui.countRetryable === false ? undefined : <Button type="button" variant="secondary" size="md" className="min-h-11 max-md:min-h-11" onClick={ui.onRetry}>{COUNT_RETRY}</Button>}>
          {ui.countRetryable === false ? ui.countError : COUNT_FAILED}
        </Notice>
      )}
      {ui?.commitLine && (
        <Notice
          variant="info"
          compact
          testId={ui.commitLine.kind === "busy" ? "import-commit-busy" : ui.commitLine.kind === "overload" ? "import-commit-overload" : "import-commit-lost"}
          role="status"
          action={ui.commitLine.kind === "busy" ? <Button type="button" variant="secondary" size="md" className="min-h-11 max-md:min-h-11" disabled={ui.locked} onClick={ui.onRecheck}>{WRITE_RECHECK}</Button> : undefined}
        >
          {ui.commitLine.text}
        </Notice>
      )}
      {ui?.changedLine && <Notice variant="info" compact testId="import-changed">{ui.changedLine}</Notice>}
      {ui && (
        // while the write is on its way nothing of the answers can change (SPEC 22.3)
        <fieldset disabled={ui.readOnly ?? ui.locked} className="m-0 min-w-0 space-y-4 border-0 p-0">
          <MatchesSection
            review={review}
            situations={preview.situations}
            answers={ui.answers}
            editing={ui.editing}
            stale={ui.stale}
            counting={ui.counting}
            holdOpen={ui.holdOpen}
            applied={ui.applied}
            jump={ui.jump}
            onWho={ui.onWho}
            onSecond={ui.onSecond}
            onEdit={ui.onEdit}
            onAction={ui.onAction}
            onUndo={ui.onUndo}
          />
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
