"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/lib/button-style";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { useTouchDensity } from "@/components/ui/touch-density";
import { PublicBackground } from "@/components/ui/public-background";
import { TestHeader } from "@/components/ui/test-header";
import { QuestionCard } from "@/components/ui/question-card";
import { OptionGrid } from "@/components/ui/option-grid";
import { TextInputAnswer } from "@/components/ui/text-input-answer";
import {
  Brain,
  Clock,
  ArrowRight,
  CheckCircle,
  Target,
  TrendingUp,
  AlertTriangle,
  Home,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import {
  NO_STREAK,
  SKIP_ANSWER,
  SKIP_BUTTON_LABEL,
  SKIP_HINT,
  addNotChecked,
  canSkipQuestion,
  isAnswerNotChecked,
  notCheckedMessage,
  type NotCheckedStreak,
} from "@/lib/diagnostic-not-checked";
import { ApiError, diagnosticApi, diagnosticInviteApi, timeoutSignal, type DiagTaskOut, type DiagAnswerResult } from "@/lib/api";
import { ENTRY_RETRY, GiveUp, retryWithin } from "@/lib/busy-retry";
import { withRequestLimit } from "@/lib/entry-request-limit";
import { INVITE_CANCELLED_CENTER_HINT, INVITE_CANCELLED_MESSAGE, inviteEndsCancelled, isInviteCancelledError } from "@/lib/diagnostic-invite";
import { useDiagnosticStore, useAuthStore } from "@/lib/store";
import { useRouter } from "next/navigation";
import { MathRenderer } from "@/components/ui/math-renderer";
import { pickOptionDisplayProjection, pickTaskDisplayProjection } from "@/lib/task-display";
import { TaskFigureDrawer } from "@/components/tasks/TaskFigureDrawer";
import { LanguageSwitch } from "@/components/layout/language-switch";
import { UZ_ENABLED } from "@/lib/lang";

/** How long the first check of the invite may take before the student gets the error screen with «retry» (the repeats of a busy server are inside it). */
const INVITE_CHECK_LIMIT_MS = 30_000;
/** What the student reads while the page asks again by itself (a whole class opens the link at once): calm, not an error. */
const ENTRY_BUSY_MESSAGE = "Много входов одновременно — подождите несколько секунд";
const INVITE_CHECK_TIMEOUT_MESSAGE = "Не удалось открыть диагностику. Проверьте связь и повторите.";

type Phase = "loading" | "confirm" | "welcome" | "resume" | "testing" | "results" | "error";
/** The screens where the language may be changed: before the test (confirm, welcome, resume), after it (results) and the error. */
const LANGUAGE_CHOICE_PHASES: Phase[] = ["confirm", "welcome", "resume", "results", "error"];

/** Format elapsed time */
function formatTime(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export default function DiagnosticPage({ params }: { params: { code: string } }) {
  useTouchDensity();
  const code = params.code;
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const diagStore = useDiagnosticStore();

  // UI phases
  const [phase, setPhase] = useState<Phase>("loading");

  // Invite info (org, class, student)
  const [inviteInfo, setInviteInfo] = useState<any>(null);
  const [confirmError, setConfirmError] = useState("");
  const [confirmLoading, setConfirmLoading] = useState(false);
  // The server refused for a busy moment and the page is waiting to ask again (not an error).
  const [busyWaiting, setBusyWaiting] = useState(false);
  // A consumed or unavailable invite is not recoverable by pressing the
  // generic retry button.  Keeping this separate prevents the UI from
  // offering a second attempt for a one-time diagnostic capability.
  const [canRetry, setCanRetry] = useState(true);
  const [checkVersion, setCheckVersion] = useState(0);
  // The centre switched the invite off (the student is in the archive): not an error to retry, only the centre can help.
  const [inviteCancelled, setInviteCancelled] = useState(false);
  const [submissionNotice, setSubmissionNotice] = useState<string | null>(null);
  // «Ответ не проверен» in a row on one question (the checker is busy/down): after 2 the student may skip it.
  const [notChecked, setNotChecked] = useState<NotCheckedStreak>(NO_STREAK);
  const submitInFlightRef = useRef(false);
  const requestEpochRef = useRef(0);
  const checkedCodeRef = useRef<string | null>(null);

  // Active session for resume flow
  const [activeSession, setActiveSession] = useState<{
    session_id: string;
    items_answered: number;
    current_task: DiagTaskOut;
    total_time_ms?: number;
  } | null>(null);
  const activeItemsMax = Math.max(
    activeSession?.current_task.items_max ?? 0,
    activeSession ? activeSession.items_answered + 1 : 0,
  );

  // Timer refs & elapsed state
  const [elapsedMs, setElapsedMs] = useState(0);
  const initialElapsedMsRef = useRef<number>(0);
  const questionStartRef = useRef<number>(Date.now());
  const sessionStartRef = useRef<number>(Date.now());

  // Confirm — the code itself already uniquely identifies the student
  // (assigned 1:1 at invite creation), so this is just "yes, this is me",
  // not an identity check. No typing required.
  /** One step of the entry: a busy refusal is asked again inside the one rule of lib/busy-retry.ts, with the calm waiting text. */
  const entryStep = async <T,>(run: (attempt: number) => Promise<T>, epoch: number, deadline?: number): Promise<T> => {
    try {
      return await retryWithin(run, ENTRY_RETRY, {
        deadline,
        onWait: () => setBusyWaiting(true),
        shouldStop: () => epoch !== requestEpochRef.current,
      });
    } finally {
      if (epoch === requestEpochRef.current) setBusyWaiting(false);
    }
  };

  const handleConfirm = async () => {
    const epoch = requestEpochRef.current;
    setConfirmLoading(true);
    setConfirmError("");
    // at most ENTRY_RETRY.maxTries requests in all, the checks of the code included
    let requests = 0;
    let lastError: unknown;
    const deadline = Date.now() + ENTRY_RETRY.windowMs;
    const spend = () => {
      if (requests >= ENTRY_RETRY.maxTries) throw new GiveUp(lastError);
      requests += 1;
    };
    try {
      const outcome = await entryStep(async (attempt) => {
        try {
          if (attempt > 1) {
            // Whether the first confirm went through is unknown (the answer was lost): ask the code first, never confirm blind.
            spend();
            const info = await withRequestLimit((signal) => diagnosticInviteApi.getInfo(code, signal), { deadline });
            if (info.status !== "pending") return info.status as string;
          }
          spend();
          await withRequestLimit((signal) => diagnosticInviteApi.confirm(code, signal), { deadline });
          return "confirmed";
        } catch (error) {
          if (!(error instanceof GiveUp)) lastError = error;
          throw error;
        }
      }, epoch, deadline);
      if (epoch !== requestEpochRef.current) return;
      if (outcome === "confirmed") setPhase("welcome");
      // anything else (the attempt is already running, the invite is cancelled): the same way as opening the link again
      else await checkInvite(false);
    } catch (err: any) {
      if (epoch !== requestEpochRef.current) return;
      setConfirmError(err?.message || "Не удалось подтвердить. Попробуйте ещё раз.");
    } finally {
      if (epoch === requestEpochRef.current) setConfirmLoading(false);
    }
  };

  const [answer, setAnswer] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Elapsed time ticker
  useEffect(() => {
    if (phase !== "testing") return;
    setElapsedMs(initialElapsedMsRef.current + (Date.now() - sessionStartRef.current));
    const interval = setInterval(() => {
      setElapsedMs(initialElapsedMsRef.current + (Date.now() - sessionStartRef.current));
    }, 1000);
    return () => clearInterval(interval);
  }, [phase]);

  /** Start diagnostic session via diagnostic-service */
  const handleStartTest = async () => {
    const epoch = requestEpochRef.current;
    try {
      setPhase("loading");
      setErrorMsg(null);

      // student_id is required by diagnostic-service; it comes from the monolith
      // via /auth/diagnostic/{code}. If missing (anonymous flow) we block early.
      const studentId: string | undefined = inviteInfo?.student_id ?? undefined;
      const gradeLevel: number = inviteInfo?.class_level ?? (user as any)?.class_level ?? 9;

      if (!studentId) {
        throw new Error(
          "Не удалось определить ученика. Убедитесь что вы открыли ссылку из QR-кода."
        );
      }

      // a repeat after a lost answer meets «SESSION_ALREADY_STARTED» below and goes on by the invite
      const deadline = Date.now() + ENTRY_RETRY.windowMs;
      const response = await entryStep(() => withRequestLimit((signal) => diagnosticApi.createSession({
        student_id: studentId,
        grade_level: gradeLevel,
        invite_code: code,
      }, signal), { deadline }), epoch, deadline);
      if (epoch !== requestEpochRef.current) return;

      diagStore.startSession(
        String(response.session_id),
        response.first_task,
      );
      setPhase("testing");
      initialElapsedMsRef.current = 0;
      setElapsedMs(0);
      questionStartRef.current = Date.now();
      sessionStartRef.current = Date.now();
    } catch (err: any) {
      if (epoch !== requestEpochRef.current) return;
      if (err instanceof ApiError && err.code === "SESSION_ALREADY_STARTED") {
        await checkInvite(false);
        return;
      }
      setInviteCancelled(isInviteCancelledError(err));
      setCanRetry(!(err instanceof ApiError) || ![403, 410].includes(err.status));
      setErrorMsg(err.message || "Не удалось начать диагностику");
      setPhase("error");
    }
  };

  /** Submit answer to diagnostic-service */
  const handleSubmit = async (answerOverride?: string) => {
    const submitted = (answerOverride ?? answer).trim();
    if (!submitted || !diagStore.currentTask || !diagStore.sessionId) return;
    if (submitInFlightRef.current) return;

    submitInFlightRef.current = true;
    setIsSubmitting(true);
    setSubmissionNotice(null);
    setAnswer(submitted);
    const epoch = requestEpochRef.current;
    const sessionId = diagStore.sessionId;

    const timeMs = Date.now() - questionStartRef.current;

    try {
      const resp: DiagAnswerResult = await diagnosticApi.submitAnswer(
        sessionId,
        {
          task_id: diagStore.currentTask.task_id,
          student_answer: submitted,
          time_ms: timeMs,
        },
        code,
      );
      if (epoch !== requestEpochRef.current) return;

      setAnswer("");
      setNotChecked(NO_STREAK);

      if (resp.session_completed) {
        diagStore.complete();
        // The report is for the teacher (it is built in the background): the student sees only that the answers are saved.
        // The one time of the final screen is the server's sum (the same as after a refresh); the live ticker is not used for it.
        setElapsedMs(resp.total_time_ms ?? 0);
        setPhase("results");
      } else if (resp.next_task) {
        diagStore.setNextTask(resp.next_task, resp.next_task.items_answered + 1);
        questionStartRef.current = Date.now();
      }
    } catch (err: any) {
      if (epoch !== requestEpochRef.current) return;
      if (err instanceof ApiError && isAnswerNotChecked(err)) {
        // The server did NOT save the answer and did not count it as wrong; the question is the same.  Show its
        // own text, keep what was typed, count the streak (2 in a row -> «Пропустить вопрос»).
        setNotChecked((streak) => addNotChecked(streak, diagStore.currentTask?.task_id ?? ""));
        setSubmissionNotice(notCheckedMessage(err));
      } else if (!(err instanceof ApiError) || err.status !== 403) {
        // A timeout says nothing about whether the server committed. Resolve
        // this same attempt before asking the student to send anything again.
        await checkInvite(false, true);
      } else {
        setCanRetry(false);
        setErrorMsg(err.message);
        setPhase("error");
      }
    } finally {
      if (epoch === requestEpochRef.current) {
        submitInFlightRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  /** Invitation controls new starts; diagnostic-service owns the attempt. */
  const checkInvite = async (offerResume = true, recoveringAnswer = false) => {
    const epoch = requestEpochRef.current;
    let inviteStatus: string | undefined;
    // A request that never answers (a dead socket on a phone) must not keep the spinner for good: one limit for the whole check.
    const limit = timeoutSignal(INVITE_CHECK_LIMIT_MS);
    const deadline = Date.now() + INVITE_CHECK_LIMIT_MS;
    try {
      const info = await entryStep(() => diagnosticInviteApi.getInfo(code, limit.signal), epoch, deadline);
      if (epoch !== requestEpochRef.current) return;
      inviteStatus = info.status;
      setInviteInfo(info);
      // A «cancelled» invite (200) is not closed here: a session that started BEFORE the cancellation may finish, and
      // only diagnostic-service knows it.  So it goes through the same resolve / resume path below.  Never a new
      // session: «pending» is the only status that confirms, and only «confirmed» (not «cancelled») may start one.
      if (info.status === "pending") {
        setPhase("confirm");
        return;
      }
      try {
        const resolved = await entryStep(() => withRequestLimit((signal) => diagnosticApi.resolveSession(code, signal), { deadline, outer: limit.signal }), epoch, deadline);
        if (epoch !== requestEpochRef.current) return;
        if (resolved.status === "completed") {
          diagStore.restoreCompleted(resolved.session_id);
          setElapsedMs(resolved.total_time_ms);
          setAnswer("");
          setPhase("results");
          return;
        }
        if (!resolved.current_task) throw new Error("Не удалось восстановить текущий вопрос.");
        const previousTaskId = useDiagnosticStore.getState().currentTask?.task_id;
        const active = { ...resolved, current_task: resolved.current_task };
        setActiveSession(active);
        initialElapsedMsRef.current = active.total_time_ms;
        sessionStartRef.current = Date.now();
        setElapsedMs(active.total_time_ms);
        diagStore.startSession(active.session_id, active.current_task, active.items_answered + 1);
        if (previousTaskId !== active.current_task.task_id) {
          setAnswer("");
          questionStartRef.current = Date.now();
        }
        if (recoveringAnswer) {
          setSubmissionNotice(previousTaskId === active.current_task.task_id
            ? "Отправка ответа не подтверждена. Текущий вопрос восстановлен — попробуйте отправить ответ ещё раз."
            : "Ответ сохранён. Продолжайте диагностику с текущего вопроса.");
        }
        setCanRetry(true);
        setPhase(offerResume ? "resume" : "testing");
      } catch (err) {
        // Only an explicit absence of an attempt allows a fresh start.
        if (!recoveringAnswer && info.status === "confirmed" && err instanceof ApiError && err.status === 404 && err.code === "SESSION_NOT_FOUND") {
          diagStore.reset();
          setPhase("welcome");
          return;
        }
        throw err;
      }
    } catch (err: any) {
      if (epoch !== requestEpochRef.current) return;
      if (limit.signal?.aborted) {
        setInviteCancelled(false);
        setCanRetry(true);
        setErrorMsg(INVITE_CHECK_TIMEOUT_MESSAGE);
        setPhase("error");
        return;
      }
      // Nothing to resume of a cancelled invite (410 INVITE_CANCELLED, or no session of it) ends on «Приглашение отменено».
      setInviteCancelled(inviteEndsCancelled(inviteStatus, err));
      setCanRetry(!(err instanceof ApiError) || ![403, 404, 410].includes(err.status));
      setErrorMsg(err?.message || "Не удалось проверить состояние диагностики. Проверьте подключение и повторите проверку.");
      setPhase("error");
    } finally {
      limit.done();
    }
  };

  useEffect(() => {
    if (checkedCodeRef.current !== code) {
      checkedCodeRef.current = code;
      diagStore.reset();
      setAnswer("");
      setActiveSession(null);
      setInviteInfo(null);
      setSubmissionNotice(null);
    }
    setPhase("loading");
    setErrorMsg(null);
    setInviteCancelled(false);
    setIsSubmitting(false);
    setConfirmLoading(false);
    void checkInvite();
    return () => {
      requestEpochRef.current += 1;
      submitInFlightRef.current = false;
    };
  }, [code, checkVersion]);

  /** Handle Enter key for answer submission */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !isSubmitting && answer.trim()) {
      handleSubmit();
    }
  };

  const currentTask = diagStore.currentTask as DiagTaskOut | null;
  const taskDisplay = useMemo(
    () => pickTaskDisplayProjection({
      task_id: currentTask?.task_id,
      question_text: currentTask?.question_text || "",
      question_latex: currentTask?.question_latex,
      attested_fields: currentTask?.attested_fields,
      content_quality: currentTask?.content_quality,
    }),
    [currentTask],
  );

  const isWideTask = useMemo(() => {
    if (!currentTask) return false;
    const opts = currentTask.answer_options || [];
    const optsL = currentTask.answer_options_latex || [];
    const maxOptLen = Math.max(
      0,
      ...opts.map((option, index) =>
        pickOptionDisplayProjection(option || "", optsL[index]).text.length,
      ),
    );
    const qLen = taskDisplay.text.length;
    return maxOptLen > 25 || qLen > 80;
  }, [currentTask, taskDisplay]);

  return (
    <div className="min-h-screen w-full relative bg-background-light text-slate-800 font-sans flex flex-col pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <PublicBackground />
      {/* the language is chosen before the test and after it - never while the tasks are solved (the reload would lose the page); there are no typed fields on these screens */}
      {LANGUAGE_CHOICE_PHASES.includes(phase) && <LanguageSwitch variant="page" testId="diagnostic-language-switch" />}

      <main className={`relative z-10 w-full flex-1 flex flex-col${UZ_ENABLED && LANGUAGE_CHOICE_PHASES.includes(phase) ? " pt-14" : ""}`}>

        {/* ══════════════════════ LOADING ══════════════════════ */}
        {phase === "loading" && (
          <div
            key="loading"
            className="animate-fade-in flex-1 flex items-center justify-center min-h-[calc(100vh-80px)] p-4"
          >
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary-600" />
              {busyWaiting && <p role="status" data-testid="entry-busy-wait" className="text-sm text-slate-500 text-center max-w-xs">{ENTRY_BUSY_MESSAGE}</p>}
            </div>
          </div>
        )}

        {/* ══════════════════════ CONFIRM NAME ══════════════════════ */}
        {phase === "confirm" && (
          <div
            key="confirm"
            className="animate-slide-up flex-1 flex items-center justify-center min-h-[calc(100vh-80px)] p-4"
          >
            <div className="w-full max-w-sm">
              {/* Header */}
              <div className="text-center mb-8 animate-slide-down">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center text-white shadow-lg shadow-primary-500/30 mx-auto mb-3">
                  <Brain className="w-8 h-8" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900">Диагностика ALGO</h1>
                <p className="text-slate-500 text-sm mt-1">Математическое тестирование</p>
              </div>

              <GlassCard variant="elevated" className="p-8">
                <div className="text-center mb-6">
                  <p className="text-2xl font-bold text-slate-900">
                    {inviteInfo?.student_first_name} {inviteInfo?.student_last_name}
                  </p>
                  <p className="text-sm text-primary-600 mt-1">
                    {inviteInfo?.class_level} класс
                    {inviteInfo?.org_name ? ` · ${inviteInfo.org_name}` : ""}
                  </p>
                </div>

                {confirmError && (
                  <div className="flex items-center gap-2 p-3 mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{confirmError}</span>
                  </div>
                )}

                {busyWaiting && (
                  <p role="status" data-testid="entry-busy-wait" className="mb-4 text-center text-sm text-slate-500">{ENTRY_BUSY_MESSAGE}</p>
                )}

                <Button
                  onClick={handleConfirm}
                  loading={confirmLoading}
                  className="w-full"
                  size="lg"
                  icon={<ArrowRight className="w-4 h-4" />}
                >
                  Да, это я
                </Button>
              </GlassCard>
            </div>
          </div>
        )}

        {/* ══════════════════════ RESUME ══════════════════════ */}
        {phase === "resume" && activeSession && (
          <div
            key="resume"
            className="animate-slide-up flex-1 flex items-center justify-center min-h-[calc(100vh-80px)] p-4"
          >
            <div className="w-full max-w-sm">
              <GlassCard variant="panel" className="p-8 md:p-10 relative overflow-hidden" glow>
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-amber-500 to-transparent opacity-40" />

                <div className="text-center mb-6">
                  <div
                    className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-lg shadow-amber-500/30"
                  >
                    <Clock className="w-8 h-8 text-white" />
                  </div>
                  <h1 className="text-xl font-bold text-slate-900 mb-1.5">Незавершённая диагностика</h1>
                  <p className="text-slate-500 text-sm">
                    Вы остановились на вопросе{" "}
                    <span className="font-bold text-slate-900">{activeSession.items_answered + 1}</span>
                    {" "}из{" "}
                    <span className="font-bold text-slate-900">{activeItemsMax}</span>
                  </p>
                  {(activeSession.total_time_ms ?? 0) > 0 && (
                    <p className="text-slate-500 text-xs mt-1.5">
                      Время: <span className="font-semibold text-slate-700">{formatTime(activeSession.total_time_ms!)}</span>
                    </p>
                  )}
                </div>

                {/* Progress bar */}
                <div className="mb-6">
                  <div className="flex justify-between text-xs text-slate-500 mb-1.5">
                    <span>Прогресс</span>
                    <span>{Math.round((activeSession.items_answered / activeItemsMax) * 100)}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      style={{ width: `${Math.round((activeSession.items_answered / activeItemsMax) * 100)}%` }}
                      className="h-full bg-gradient-to-r from-amber-400 to-amber-600 rounded-full transition-[width] duration-500"
                    />
                  </div>
                </div>

                <Button
                  onClick={() => {
                    if (activeSession) {
                      initialElapsedMsRef.current = activeSession.total_time_ms || 0;
                      setElapsedMs(activeSession.total_time_ms || 0);
                      sessionStartRef.current = Date.now();
                      questionStartRef.current = Date.now();
                      diagStore.startSession(
                        String(activeSession.session_id),
                        activeSession.current_task,
                        (activeSession.items_answered ?? 0) + 1,
                      );
                    }
                    setPhase("testing");
                  }}
                  size="lg"
                  className="w-full"
                  icon={<ArrowRight className="w-5 h-5" />}
                >
                  Продолжить с вопроса {activeSession.items_answered + 1}
                </Button>

                <p className="text-xs text-center text-slate-500 mt-4">
                  Код: <span className="font-mono font-medium">{code}</span>
                </p>
              </GlassCard>
            </div>
          </div>
        )}

        {/* ══════════════════════ WELCOME ══════════════════════ */}
        {phase === "welcome" && (
          <div
            key="welcome"
            className="animate-slide-up flex-1 flex items-center justify-center min-h-[calc(100vh-80px)] p-4"
          >
            <div className="w-full max-w-sm">
              <GlassCard variant="panel" className="p-8 md:p-10 relative overflow-hidden" glow>
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-primary-500 to-transparent opacity-40" />

                <div className="text-center mb-6">
                  <div
                    className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-primary-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-primary-500/30"
                  >
                    <Sparkles className="w-8 h-8 text-white" />
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900 mb-1">
                    {inviteInfo?.student_first_name ? `Привет, ${inviteInfo.student_first_name}!` : "Диагностика"}
                  </h1>
                  <p className="text-slate-500 text-sm">
                    {inviteInfo?.class_level ? `${inviteInfo.class_level} класс` : "Тестирование"}
                    {inviteInfo?.org_name ? ` · ${inviteInfo.org_name}` : ""}
                  </p>
                </div>

                <div className="space-y-3 mb-6">
                  <div className="flex items-start gap-3 p-3 glass-option rounded-xl !cursor-default !transform-none">
                    <Clock className="w-5 h-5 text-primary-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-medium text-slate-900 text-sm">Время не ограничено</p>
                      <p className="text-xs text-slate-500">Решай спокойно: можно сделать паузу и продолжить по той же ссылке</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3 glass-option rounded-xl !cursor-default !transform-none">
                    <Target className="w-5 h-5 text-primary-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-medium text-slate-900 text-sm">Адаптивный тест</p>
                      <p className="text-xs text-slate-500">Задания подбираются под твои ответы: чем точнее мы понимаем уровень, тем раньше тест завершится</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3 p-3 glass-option rounded-xl !cursor-default !transform-none">
                    <TrendingUp className="w-5 h-5 text-primary-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="font-medium text-slate-900 text-sm">Это не школьная оценка</p>
                      <p className="text-xs text-slate-500">Результат нужен, чтобы составить твой план занятий</p>
                    </div>
                  </div>
                </div>

                <Button onClick={handleStartTest} size="lg" className="w-full" icon={<ArrowRight className="w-5 h-5" />}>
                  Начать диагностику
                </Button>

                <p className="text-xs text-center text-slate-500 mt-4">
                  Код: <span className="font-mono font-medium">{code}</span>
                </p>
              </GlassCard>
            </div>
          </div>
        )}

        {/* ══════════════════════ TESTING ══════════════════════ */}
        {phase === "testing" && currentTask && (
          <div
            key="testing"
            className="animate-fade-in flex-1 flex flex-col w-full"
          >
            <div className="sticky top-[env(safe-area-inset-top)] z-30 bg-white/70 backdrop-blur-xl border-b border-slate-200/60 shadow-card">
              <TestHeader
                mode="diagnostic"
                timer={formatTime(elapsedMs)}
              />
            </div>

            <div className="w-full flex-1 flex flex-col justify-center min-h-[calc(100vh-5rem)] p-4 md:p-6">
              <div
                className={cn(
                  "w-full mx-auto py-4 md:py-6 flex flex-col gap-6 md:gap-8 transition-all duration-300",
                  isWideTask
                    ? "max-w-7xl 2xl:max-w-[1440px] px-2 md:px-4"
                    : "max-w-4xl",
                )}
              >
                {/* Question card — clean, no phase/difficulty badges */}
                <QuestionCard
                  questionKey={currentTask.task_id}
                  topic={`Вопрос ${diagStore.itemNumber}`}
                >
                  <MathRenderer
                    text={taskDisplay.text}
                    renderMode={taskDisplay.renderMode}
                    block
                  />
                  {currentTask.question_image_url && (
                    <div className="mt-4 sm:mt-6 flex justify-center">
                      <TaskFigureDrawer
                        imageUrl={currentTask.question_image_url}
                        inlinePreview={true}
                      />
                    </div>
                  )}
                </QuestionCard>

                {submissionNotice && (
                  <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                    <p>{submissionNotice}</p>
                    {canSkipQuestion(notChecked, currentTask.task_id) && (
                      <>
                        <p className="mt-2">{SKIP_HINT}</p>
                        <Button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => void handleSubmit(SKIP_ANSWER)}
                          variant="secondary" size="sm" className="mt-2"
                        >
                          {SKIP_BUTTON_LABEL}
                        </Button>
                      </>
                    )}
                  </div>
                )}

                {/* Answer area — MC or text */}
                {currentTask.answer_options && currentTask.answer_options.length > 0 ? (
                  <OptionGrid
                    questionKey={currentTask.task_id}
                    options={currentTask.answer_options.map((opt: string, idx: number) => ({
                      id: `${currentTask.task_id}-${idx}`,
                      key: opt,
                      label: String.fromCharCode(65 + idx),
                      content: opt,
                      contentLatex: currentTask.answer_options_latex?.[idx] ?? null,
                    }))}
                    selected={answer}
                    disabled={isSubmitting}
                    onSelect={(key) => {
                      setAnswer(key);
                      void handleSubmit(key);
                    }}
                  />
                ) : (
                  <TextInputAnswer
                    value={answer}
                    onChange={setAnswer}
                    onSubmit={handleSubmit}
                    answerType={currentTask.answer_type}
                    disabled={isSubmitting}
                  />
                )}
              </div>
            </div>
          </div>
        )}

        {/* ══════════════════════ LOADING (no task yet) ══════════════════════ */}
        {phase === "testing" && !currentTask && (
          <div
            key="loading"
            className="animate-fade-in flex-1 flex items-center justify-center"
          >
            <GlassCard variant="panel" className="p-12 text-center">
              <div className="relative w-16 h-16 mx-auto mb-4">
                <div className="absolute inset-0 rounded-full border-4 border-slate-200" />
                <div className="absolute inset-0 rounded-full border-4 border-t-blue-600 animate-spin" />
              </div>
              <p className="text-slate-600">Загрузка задания...</p>
            </GlassCard>
          </div>
        )}

        {/* ══════════════════════ RESULTS — the test is over, nothing of the result is shown ══════════════════════ */}
        {phase === "results" && (
          <div
            key="results"
            className="animate-slide-up flex-1 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md">
              <GlassCard variant="panel" className="p-8 md:p-10 relative overflow-hidden" glow>
                <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-emerald-500 to-transparent opacity-40" />

                {/* Success icon */}
                <div className="text-center mb-6">
                  <div
                    className="w-20 h-20 mx-auto mb-4 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-500/30"
                  >
                    <CheckCircle className="w-10 h-10 text-white" />
                  </div>

                  <h2
                    className="text-2xl font-bold text-slate-900 mb-2"
                  >
                    Тест завершён
                  </h2>

                  <p
                    className="text-slate-500"
                  >
                    Ответы сохранены — результаты увидит преподаватель.
                  </p>
                </div>

                {/* The test took this long (the server's sum); no number, no card */}
                {elapsedMs > 0 && (
                  <div
                    className="mb-6"
                  >
                    <div className="p-4 glass-option rounded-xl text-center !cursor-default !transform-none">
                      <p className="text-2xl font-bold text-slate-900">{formatTime(elapsedMs)}</p>
                      <p className="text-xs text-slate-500">Затраченное время</p>
                    </div>
                  </div>
                )}

                {/* CTA */}
                <div
                >
                  <Link href="/login" onClick={() => diagStore.reset()} className={cn(buttonClass({ variant: "primary", size: "lg" }), "w-full")} data-variant="primary" data-size="lg">
                    <Home className="w-4 h-4" aria-hidden="true" />
                    На главную
                  </Link>
                </div>

                <p className="text-xs text-center text-slate-500 mt-4">
                  Код диагностики: <span className="font-mono">{code}</span>
                </p>
              </GlassCard>
            </div>
          </div>
        )}

        {/* ══════════════════════ ERROR ══════════════════════ */}
        {phase === "error" && (
          <div
            key="error"
            className="animate-slide-up flex-1 flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md">
              <GlassCard variant="panel" className="p-8 md:p-10 text-center">
                <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-red-100 flex items-center justify-center">
                  <AlertTriangle className="w-8 h-8 text-red-600" />
                </div>

                <h1 className="text-xl font-bold text-slate-900 mb-2">
                  {inviteCancelled ? INVITE_CANCELLED_MESSAGE : "Не удалось продолжить"}
                </h1>
                <p className="text-slate-500 mb-6">
                  {inviteCancelled ? INVITE_CANCELLED_CENTER_HINT : errorMsg || "Произошла непредвиденная ошибка"}
                </p>

                <div className="space-y-3">
                  {canRetry && (
                    <Button
                      onClick={() => {
                        setErrorMsg(null);
                        setCheckVersion((value) => value + 1);
                      }}
                      size="lg"
                      className="w-full"
                    >
                      Повторить проверку состояния
                    </Button>
                  )}
                  <Link href="/login" className={cn(buttonClass({ variant: "ghost", size: "lg" }), "w-full")} data-variant="ghost" data-size="lg">
                    <Home className="w-4 h-4" aria-hidden="true" />
                    На главную
                  </Link>
                </div>
              </GlassCard>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
