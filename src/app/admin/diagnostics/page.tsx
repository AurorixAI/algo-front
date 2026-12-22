"use client";

import { CHIP_TONE_CLASS } from "@/lib/chip-tone";
import { DIAGNOSTIC_ENROLLED, DIAGNOSTIC_STATUS } from "@/lib/status-registry";
import { useEffect, useRef, useState, useCallback } from "react";
import { motion } from "framer-motion";
import { orgApi } from "@/lib/api";
import { useCentreLanguage } from "@/lib/centre-language";
import { diagnosticLink } from "@/lib/student-diagnostic";
import { mergeFirstPage, refreshKind } from "@/lib/diagnostics-list";
import { createRequestSequence } from "@/lib/request-sequence";
import { browserVisiblePollEnv, startVisiblePolling } from "@/lib/visible-polling";
import { useToast } from "@/components/ui/toast";
import { copyText } from "@/lib/use-copy";
import { COPY_FAILED_TEXT } from "@/lib/exam-link";
import {
  Plus, Search, Brain, Copy, Check,
  Clock, UserPlus, ExternalLink,
  Sparkles, Users, User, Calendar, RotateCcw, X, AlertTriangle,
} from "lucide-react";
import Link from "next/link";
import { formatSolved, storedLevelDisplay } from "@/lib/diagnostic-level";
import { matchesBusinessPeriod } from "@/lib/business-period";
import { formatUtcNaiveAsBusinessDayTime } from "@/lib/business-time";
import {
  DIAGNOSTIC_ACTIONS_COLUMN, DiagnosticActionSpacer, DiagnosticStatusBadge, diagnosticActionClass,
} from "@/components/diagnostics/list-chrome";
import { INVITE_CANCELLED_LABEL, inviteCancelHint, inviteUntilText, isInviteAssigned, isInviteRunning, isInviteWaiting } from "@/lib/diagnostic-invite";
import { Button } from "@/components/ui/button";

interface DiagnosticInvite {
  id: string;
  code: string;
  student_id: string | null;
  student_name: string;
  class_level: number;
  diagnostic_type: string;
  status: string;
  created_at: string;
  /** The end of the term of the code (the server's; a waiting invitation says «до 21.11»). */
  expires_at?: string | null;
  started_at: string | null;
  completed_at: string | null;
  /** Only a cancelled invite: when (naive UTC) and why ("student_archived"). */
  cancelled_at?: string | null;
  cancel_reason?: string | null;
  session_id?: string | null;
  student_status?: string | null;
  group_id?: string | null;
  group_name?: string | null;
  is_assigned?: boolean;
  result?: {
    theta?: number | null;
    accuracy?: number | null;
    recommended_level?: string | null;
    level_status?: string | null;
    level_provisional?: boolean | null;
    total_questions?: number | null;
    correct_answers?: number | null;
  } | null;
}

export default function AdminDiagnosticsPage() {
  const { showToast, toastNode } = useToast();
  const centreLang = useCentreLanguage();      // UZ-C3 fix B: the link for a student carries the language of the centre
  const [invites, setInvites] = useState<DiagnosticInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [timePeriod, setTimePeriod] = useState<string>("all");
  const [assignedOnly, setAssignedOnly] = useState<boolean>(false);
  const [search, setSearch] = useState("");

  // WC-C (PERF-2): the whole list at the opening and at most every 2 minutes; in between the 15 s refresh of a visible tab reads only
  // the first page (the newest invites) and lays it over the list in hand.  One refresh at a time; the latest started wins.
  const loadSequence = useRef(createRequestSequence());
  const lastFullAt = useRef<number | null>(null);
  const inFlight = useRef(false);
  const hasList = useRef(false);
  const loadInvites = useCallback(async (automatic = false) => {
    if (automatic && inFlight.current) return;
    const token = loadSequence.current.next();
    inFlight.current = true;
    if (!automatic) setLoadError(null);
    try {
      if (refreshKind(Date.now(), lastFullAt.current) === "full" || !automatic) {
        const data = await orgApi.listDiagnostics();
        if (!loadSequence.current.isCurrent(token)) return;
        lastFullAt.current = Date.now();
        hasList.current = true;
        setInvites(Array.isArray(data) ? data : []);
      } else {
        const head = await orgApi.listDiagnosticsHead();
        if (!loadSequence.current.isCurrent(token)) return;
        setInvites((held) => mergeFirstPage(held, head.items, head.total, (inv) => String(inv.id)));
      }
      setLoadError(null);
    } catch (err: any) {
      if (!loadSequence.current.isCurrent(token)) return;
      console.error("Failed to load diagnostics:", err);
      // A refresh in the background that failed or ran out of time (8 s per page) keeps the list on screen; the next tick asks again.
      if (automatic && hasList.current) return;
      setLoadError(err?.message || "Не удалось загрузить диагностики. Проверьте подключение и повторите попытку.");
    } finally {
      if (loadSequence.current.isCurrent(token)) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadInvites();
    // only a tab that is looked at asks; the tab coming back asks at once
    return startVisiblePolling(() => { void loadInvites(true); }, 15_000, browserVisiblePollEnv());
  }, [loadInvites]);

  const copyCode = (code: string) => {
    void copyText(code).then((ok) => {
      if (!ok) { showToast(COPY_FAILED_TEXT, "error"); return; }
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    });
  };

  const copyLink = (code: string) => {
    const url = diagnosticLink(window.location.origin, code, centreLang);
    void copyText(url).then((ok) => {
      if (!ok) { showToast(COPY_FAILED_TEXT, "error"); return; }
      setCopiedCode("link-" + code);
      setTimeout(() => setCopiedCode(null), 2000);
    });
  };

  // IA audit F14: the labels, tones and dots come from the one registry of statuses
  const statusConfig: Record<string, { label: string; color: string; dot: string }> = {
    ...Object.fromEntries(Object.entries(DIAGNOSTIC_STATUS).map(([key, view]) => [key, { label: view.label, color: CHIP_TONE_CLASS[view.tone], dot: view.dot }])),
    // History with a reason (the student was archived): grey, never counted as waiting or enrolled.
    cancelled: { label: INVITE_CANCELLED_LABEL, color: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-300" },
  };

  const typeLabels: Record<string, string> = {
    initial: "Первичная",
    recheck: "Повторная",
    pre_exam: "Предэкзаменационная",
  };

  // Day buckets follow the organisation's calendar (Tashkent) and read the naive-UTC server stamps as UTC.
  const matchesTimePeriod = (inv: DiagnosticInvite, period: string) =>
    matchesBusinessPeriod(inv.completed_at || inv.started_at || inv.created_at, period);

  const periodInvites = invites.filter((inv) => matchesTimePeriod(inv, timePeriod));

  const assignedCount = periodInvites.filter(isInviteAssigned).length;

  const filtered = periodInvites.filter((inv) => {
    const isAssigned = isInviteAssigned(inv);
    if (assignedOnly && !isAssigned) return false;
    if (filter === "awaiting_start") {
      if (!isInviteWaiting(inv.status)) return false;
    } else if (filter === "completed") {
      if (inv.status !== "completed" || isAssigned) return false;
    } else if (filter !== "all" && inv.status !== filter) {
      return false;
    }
    if (
      search &&
      !inv.student_name.toLowerCase().includes(search.toLowerCase()) &&
      !inv.code.toLowerCase().includes(search.toLowerCase())
    )
      return false;
    return true;
  });

  const counts = {
    all: periodInvites.length,
    awaiting_start: periodInvites.filter((i) => isInviteWaiting(i.status)).length,
    in_progress: periodInvites.filter((i) => isInviteRunning(i.status)).length,
    completed: periodInvites.filter((i) => i.status === "completed" && !isInviteAssigned(i)).length,
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="max-w-xl mx-auto mt-16 bg-white rounded-2xl border border-rose-100 p-8 text-center shadow-sm">
        <AlertTriangle className="w-10 h-10 mx-auto mb-3 text-rose-500" />
        <h1 className="text-lg font-bold text-slate-900">Диагностики временно недоступны</h1>
        <p className="text-sm text-slate-500 mt-2">{loadError}</p>
        <Button
          type="button"
          onClick={() => { setLoading(true); void loadInvites(); }}
          variant="primary" size="md" className="mt-5"
        >
          <RotateCcw className="w-4 h-4" /> Повторить
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">Диагностика</h1>
          <p className="text-slate-500 text-sm mt-0.5">
            Создавайте диагностики, отслеживайте результаты и зачисляйте учеников
          </p>
        </div>
        <Link
          href="/admin/students/new"
          className="flex items-center gap-2 px-5 py-2.5 bg-primary-600 text-white rounded-xl hover:bg-primary-700 transition-colors font-medium shadow-sm shadow-primary-600/20"
        >
          <Plus className="w-4 h-4" /> Новая диагностика
        </Link>
      </div>


      {/* Stats cards */}
      <div data-testid="diagnostic-kpi-grid" className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
        {[
          { key: "all", label: "Всего", value: counts.all, icon: Brain, color: "text-blue-500", bg: "bg-blue-500/10", glow: "group-hover:shadow-[0_0_30px_-5px_rgba(59,130,246,0.3)]", chartGlow: "bg-blue-500", chart: [40, 70, 45, 90, 65, 85] },
          { key: "awaiting_start", label: "Ожидают старта", value: counts.awaiting_start, icon: Clock, color: "text-amber-500", bg: "bg-amber-500/10", glow: "group-hover:shadow-[0_0_30px_-5px_rgba(245,158,11,0.3)]", chartGlow: "bg-amber-500", chart: [20, 40, 35, 60, 80, 100] },
          { key: "in_progress", label: "Проходят", value: counts.in_progress, icon: Sparkles, color: "text-purple-500", bg: "bg-purple-500/10", glow: "group-hover:shadow-[0_0_30px_-5px_rgba(168,85,247,0.3)]", chartGlow: "bg-purple-500", chart: [60, 50, 40, 30, 20, 10] },
          { key: "completed", label: "Ждут распределения", value: counts.completed, icon: Check, color: "text-emerald-500", bg: "bg-emerald-500/10", glow: "group-hover:shadow-[0_0_30px_-5px_rgba(16,185,129,0.3)]", chartGlow: "bg-emerald-500", chart: [30, 50, 80, 60, 90, 100] },
        ].map((stat) => (
          <button
            key={stat.label}
            onClick={() => {
              setFilter(stat.key);
              setAssignedOnly(false);
            }}
            data-testid="diagnostic-kpi-card"
            className={`relative overflow-hidden text-left p-3 sm:p-5 rounded-2xl sm:rounded-[2rem] transition-all duration-300 ease-out group ${stat.glow} border border-slate-200 sm:border-transparent ${
              filter === stat.key && !assignedOnly
                ? "bg-white ring-1 ring-slate-200/50 shadow-sm"
                : "bg-white shadow-sm sm:bg-white/60 sm:shadow-none sm:hover:bg-white"
            }`}
          >
            {/* Giant watermark icon */}
            <div className="absolute -right-4 -bottom-4 hidden sm:block opacity-[0.03] group-hover:opacity-[0.06] transition-all duration-300 ease-out transform group-hover:scale-110 group-hover:-rotate-6 pointer-events-none">
              <stat.icon className={`w-28 h-28 ${stat.color}`} />
            </div>

            <div className="relative z-10 flex flex-col h-full justify-between gap-1.5 sm:gap-4">
              <div className="flex items-center gap-3">
                <div className={`hidden sm:flex w-10 h-10 rounded-xl items-center justify-center ${stat.bg} group-hover:scale-110 transition-transform duration-300`}>
                  <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <span data-testid="diagnostic-kpi-label" className={`line-clamp-2 text-xs font-semibold leading-tight ${filter === stat.key && !assignedOnly ? "text-primary-700" : "text-slate-500"}`}>
                  {stat.label}
                </span>
              </div>
              
              <div className="flex items-end justify-between">
                <span className="text-2xl font-semibold sm:text-4xl sm:font-bold text-slate-800 tracking-tight tabular-nums">
                  {stat.value}
                </span>
                
                {/* Mini chart visualizer */}
                <div className="hidden sm:flex w-12 h-6 items-end gap-1 opacity-40 group-hover:opacity-80 transition-opacity duration-300">
                  {stat.chart.map((h, j) => (
                    <motion.div 
                      key={j} 
                      initial={{ height: "10%" }}
                      animate={{ height: `${h}%` }}
                      transition={{ duration: 0.4, delay: j * 0.05, ease: "easeOut" }}
                      className={`w-1 rounded-t-sm ${stat.chartGlow}`} 
                    />
                  ))}
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>

      {/* Search & Period Filter Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Поиск по имени или коду..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-9 py-2 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent transition-all shadow-card"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-600 rounded-md"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Right side controls: Time period pills + custom date + Assigned filter */}
        <div className="flex min-w-0 items-center gap-2 flex-wrap">
          {/* Time period segmented control */}
          <div className="flex max-w-full min-w-0 flex-wrap items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/60 text-xs font-medium gap-0.5">
            <Calendar className="w-3.5 h-3.5 text-slate-400 ml-1.5 mr-0.5 shrink-0" />
            {[
              { id: "all", label: "Все" },
              { id: "today", label: "Сегодня" },
              { id: "yesterday", label: "Вчера" },
              { id: "week", label: "7 дней" },
              { id: "month", label: "30 дней" },
            ].map((tp) => (
              <button
                key={tp.id}
                type="button"
                onClick={() => setTimePeriod(tp.id)}
                className={`px-3 py-1.5 rounded-lg transition-all text-xs cursor-pointer ${
                  timePeriod === tp.id
                    ? "bg-white text-slate-900 font-semibold shadow-card"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {tp.label}
              </button>
            ))}
          </div>

          {/* Reset button if active filter */}
          {(timePeriod !== "all" || filter !== "all" || assignedOnly || search) && (
            <button
              type="button"
              onClick={() => {
                setTimePeriod("all");
                setFilter("all");
                setAssignedOnly(false);
                setSearch("");
              }}
              className="p-2 text-slate-500 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors shrink-0"
              title="Сбросить все фильтры"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          {/* Отдельная кнопка-раздел: Зачислены в группу */}
          <button
            type="button"
            onClick={() => {
              setAssignedOnly((prev) => {
                if (!prev) setFilter("all");
                return !prev;
              });
            }}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all shrink-0 cursor-pointer ${
              assignedOnly
                ? "bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/25"
                : "bg-white text-slate-600 border-slate-200 hover:border-emerald-500/50 hover:text-emerald-700 shadow-card"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Зачислены</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-md font-bold ${
                assignedOnly
                  ? "bg-emerald-700/60 text-white"
                  : "bg-emerald-50 text-emerald-700 border border-emerald-200/60"
              }`}
            >
              {assignedCount}
            </span>
          </button>
        </div>
      </div>

      {/* Cards list */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-100 p-12 text-center">
          <Brain className="w-12 h-12 mx-auto mb-3 text-slate-300" />
          <p className="text-slate-600 font-medium">
            {assignedOnly
              ? "Нет зачисленных в группу учеников"
              : timePeriod !== "all" || search
              ? "Нет диагностик по выбранным фильтрам"
              : "Нет диагностик"}
          </p>
          <p className="text-slate-500 text-sm mt-1">
            {assignedOnly
              ? "После завершения диагностики распределите учеников в группы"
              : timePeriod !== "all" || search
              ? "Попробуйте выбрать другой период времени или сбросить фильтры"
              : "Нажмите «Новая диагностика» чтобы начать"}
          </p>
          {(timePeriod !== "all" || search || filter !== "all" || assignedOnly) && (
            <button
              onClick={() => {
                setTimePeriod("all");
                setFilter("all");
                setAssignedOnly(false);
                setSearch("");
              }}
              className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Сбросить фильтры
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inv) => {
            const isCompleted = inv.status === "completed";
            const isAssigned = isInviteAssigned(inv);
            const cancelHint = inviteCancelHint(inv);
            const currentStatus = isAssigned
              ? { label: DIAGNOSTIC_ENROLLED.label, color: CHIP_TONE_CLASS[DIAGNOSTIC_ENROLLED.tone], dot: DIAGNOSTIC_ENROLLED.dot }
              : (statusConfig[inv.status] || statusConfig.pending);

            return (
              <div
                key={inv.id}
                data-testid="diagnostic-card"
                className="bg-white rounded-xl p-4 transition-all hover:shadow-sm"
              >
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  {/* Avatar */}
                  {inv.student_id ? (
                    <Link
                      href={`/admin/students/${inv.student_id}`}
                      className={
                        "w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 hover:opacity-80 transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 " +
                        (isCompleted
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-primary-100 text-primary-700")
                      }
                      title="Открыть профиль ученика"
                      aria-label={`Карточка ученика: ${inv.student_name}`}
                    >
                      {inv.student_name.charAt(0).toUpperCase()}
                    </Link>
                  ) : (
                    <div
                      className={
                        "w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 " +
                        (isCompleted
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-primary-100 text-primary-700")
                      }
                    >
                      {inv.student_name.charAt(0).toUpperCase()}
                    </div>
                  )}

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {inv.student_id ? (
                        <Link
                          href={`/admin/students/${inv.student_id}`}
                          className="max-w-full min-w-0 break-words font-semibold text-slate-900 underline-offset-2 hover:text-primary-600 hover:underline focus-visible:underline focus-visible:outline-none transition-colors"
                          title="Открыть профиль ученика"
                        >
                          {inv.student_name}
                        </Link>
                      ) : (
                        <span className="max-w-full min-w-0 break-words font-semibold text-slate-900">{inv.student_name}</span>
                      )}
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                        {inv.class_level} класс
                      </span>
                      <span className="text-xs text-slate-500">
                        {typeLabels[inv.diagnostic_type] || inv.diagnostic_type}
                      </span>
                      {isAssigned && inv.group_name && (
                        <span className="max-w-full min-w-0 text-xs px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium border border-emerald-200/60 flex items-center gap-1">
                          <Users className="w-3 h-3 shrink-0 text-emerald-600" />
                          <span className="min-w-0 break-words">Группа: «{inv.group_name}»</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 mt-1">
                      <code className="text-xs font-mono text-slate-500 bg-slate-50 px-1.5 py-0.5 rounded">
                        {inv.code}
                      </code>
                      <span className="text-xs text-slate-500">
                        {formatUtcNaiveAsBusinessDayTime(inv.created_at)}
                      </span>
                      {inv.status === "pending" && inviteUntilText(inv.expires_at) && (
                        <span data-testid="diagnostic-until" className="text-xs text-slate-500">{inviteUntilText(inv.expires_at)}</span>
                      )}
                      {cancelHint && (
                        <span data-testid="diagnostic-cancel-hint" className="text-xs text-slate-500">{cancelHint}</span>
                      )}
                      {isCompleted && (() => {
                        const lv = storedLevelDisplay(inv.result);
                        if (!lv) return null;
                        const solved = formatSolved(inv.result?.correct_answers, inv.result?.total_questions);
                        return (
                          <span
                            data-testid="diagnostic-level"
                            className={"inline-flex flex-wrap items-center gap-1.5 text-xs px-2 py-0.5 rounded-md border font-medium " + lv.tone.badge}
                          >
                            {lv.label}
                            {solved && <span className="font-normal opacity-80">· {solved}</span>}
                          </span>
                        );
                      })()}
                    </div>
                  </div>



                  {/* Status + action: one fixed-size badge and one fixed-size button, so rows do not jump */}
                  <div className={DIAGNOSTIC_ACTIONS_COLUMN}>
                    <DiagnosticStatusBadge testId="diagnostic-status" tone={currentStatus.color} dot={currentStatus.dot}>
                      {currentStatus.label}
                    </DiagnosticStatusBadge>

                    {inv.status === "pending" ? (
                      <button
                        type="button"
                        onClick={() => copyLink(inv.code)}
                        className={diagnosticActionClass("primary")}
                        title="Скопировать ссылку для ученика"
                      >
                        {copiedCode === "link-" + inv.code ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Скопировано
                          </>
                        ) : (
                          <>
                            <ExternalLink className="w-3.5 h-3.5" /> Ссылка
                          </>
                        )}
                      </button>
                    ) : isCompleted && !isAssigned ? (
                      <Link href={`/admin/diagnostics/${inv.id}/report`} className={diagnosticActionClass("primary")}>
                        <ExternalLink className="w-3.5 h-3.5" /> Отчёт
                      </Link>
                    ) : isAssigned && inv.student_id ? (
                      <Link href={`/admin/students/${inv.student_id}`} className={diagnosticActionClass("neutral")}>
                        <User className="w-3.5 h-3.5 text-slate-500" /> Профиль
                      </Link>
                    ) : (
                      <DiagnosticActionSpacer />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {toastNode}
    </div>
  );
}
