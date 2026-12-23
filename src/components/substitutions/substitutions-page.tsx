"use client";

import { canLead } from "@/lib/staff-lifecycle";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { queryWith, workspaceBases } from "@/lib/ia-links";
import { journalHref } from "@/lib/open-lessons";
import { formatBusinessDate } from "@/lib/business-time";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, Search, X } from "lucide-react";
import { orgApi, substitutionsApi } from "@/lib/api";
import { PHONE_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { createQueueGuard, afterDecision, readFailureOutcome, STALE_LIST_TEXT, STALE_LIST_TOAST_GAP_MS, createOncePer } from "@/lib/queue-guard";
import { useSubstitutionBadge } from "@/lib/substitution-badge";
import {
  DECIDED_EMPTY_HINT,
  EMPTY_TEXT,
  PAGE_HINT,
  LOAD_ERROR_TEXT,
  PAGE_SIZE,
  applyFreshItem,
  batchSiblings,
  assignmentNotes,
  bulkToast,
  decisionToast,
  EXPIRING_SHOW,
  EXPIRING_SHOW_ALL,
  expiringDateTo,
  expiringText,
  itemLessonLine,
  moreLessonsText,
  tabLabel,
} from "@/lib/substitutions";
import type { AuditEntryItem, DecideBulkOut, DecideOut, SubstitutionDetailOut, SubstitutionItem, SubstitutionListRow, WaitingCancellationItem } from "@/lib/substitution-types";
import { BACKDATED_EMPTY_TEXT, BACKDATED_FILTER_LABEL, HISTORY_LOAD_ERROR_TEXT, splitRows, waitingDecidedToast } from "@/lib/lesson-rules";
import { isAuditRow, isWaitingRow, rowSource } from "@/lib/list-rows";
import { AuditPanel, AuditTableRow } from "@/components/substitutions/history-rows";
import { toastWithEffects } from "@/lib/money-effects";
import { returnDoneText, returnLessonSubtitle } from "@/lib/lesson-return";
import { LessonReturnDialog, type ReturnLessonTarget } from "@/components/groups/lesson-return-dialogs";
import { Notice } from "@/components/ui/notice";
import { WaitingTableRow } from "@/components/substitutions/waiting-rows";
import { WaitingCancelDialog } from "@/components/substitutions/waiting-cancel-dialog";
import { DeadlineBadge, DetailsButton, KindChangeLine, LessonCell, OutcomeChip, PeopleCell, ReasonCell, WhenCell, hasReason } from "@/components/substitutions/journal-cells";
import { SubstitutionPanel } from "@/components/substitutions/substitution-panel";
import { filterLabel } from "@/lib/cascading-filter";
import { staffDisplayName } from "@/lib/staff-name";
import { EmptyState, TableHeader, type CellAlign } from "@/components/attendance/table-chrome";
import { CascadingFilter } from "@/components/ui/cascading-filter";
import { useToast } from "@/components/ui/toast";
import { DecisionDialog } from "@/components/substitutions/decision-dialog";
import { OneOffDecisionsBlock, useOneOffDecisions } from "@/components/substitutions/one-off-decisions";
import { DecidedOneOffsBlock } from "@/components/substitutions/decided-one-offs";
import { useWithdrawCancellation } from "@/lib/use-withdraw-cancellation";
import { canDecideMoney, decisionMatches, moneyRightLostFor } from "@/lib/one-off";
import { useAuthStore } from "@/lib/store";
import { BulkDialog, type BulkKind } from "@/components/substitutions/bulk-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";

type Tab = "pending" | "decided";

/** Columns of the wide layout (cards below `xl`, as the other tables of the admin screens). */
const COLS_PENDING = "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_220px_104px_40px]";
/** LESSON-RULES: the reason column of the history holds the words of the teacher («Отключили свет»), not only a chip: it takes a share of the width, the chips still fit. */
const COLS_DECIDED = "xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.1fr)_104px_40px]";
/** UX pack №16: no column «Причина» when no row has one (an empty column is noise). */
const COLS_PENDING_NO_REASON = "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_220px_104px_40px]";
const COLS_DECIDED_NO_REASON = "xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_104px_40px]";

/** #157: everything is aligned to the left (the lesson, who -> whom, the reason, the result, when); «Решить» and «›» right (see table-chrome). */
/** #159 U1: the header «Срок» and its values are centred (the rule of table-chrome: a deadline is short data). */
const PENDING_ALIGNS: CellAlign[] = ["left", "left", "left", "center", "right", "right"];
const PENDING_ALIGNS_NO_REASON: CellAlign[] = ["left", "left", "center", "right", "right"];
const DECIDED_ALIGNS_NO_REASON: CellAlign[] = ["left", "left", "left", "left", "right"];
const DECIDED_ALIGNS: CellAlign[] = ["left", "left", "left", "left", "left", "right"];

/**
 * M2 (LOGIC-B2): «Замены» - the requests of teachers who cannot hold a lesson.  Waiting ones first (the lesson that already started, then the
 * nearest), each with «Решить»; a tick and the bulk panel decide several at once.  Decided ones keep who decided and what.  The menu counter
 * is re-read after every action.
 */
function SubstitutionsContent({ role }: { role: "owner" | "admin" }) {
  const phone = useMediaQuery(PHONE_QUERY);
  const compact = useMediaQuery("(max-width: 1535px)");      // the search shares the one row with the tabs, the filter and the tick: the long hint would be cut (the name for a screen reader is the label)
  const bases = workspaceBases(role);
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedId = searchParams?.get("request") ?? null;
  const { showToast, toastNode } = useToast();
  const { user } = useAuthStore();           // #159: the buttons «Оплатить / Не оплачивать» are for who may decide the money (the profile says it)

  // IA audit F34: «Решённые» is `?status=decided` (a link, a reload and «Назад» keep it)
  const [tab, setTab] = useState<Tab>(searchParams?.get("status") === "decided" ? "decided" : "pending");
  const [filter, setFilter] = useState({ teacherId: "", groupId: "" });
  const [urgentOnly, setUrgentOnly] = useState(false);
  /** LESSON-RULES Э3: the tick of the history «Только задним числом» (the server filters the same list). */
  const [backdatedOnly, setBackdatedOnly] = useState(false);
  const [auditPanel, setAuditPanel] = useState<AuditEntryItem | null>(null);
  const [returnTarget, setReturnTarget] = useState<ReturnLessonTarget | null>(null);
  /** #159 U3: «Показать» in the line of the requests that close on the 1st narrows the list to them (the server filters by the date of the lesson). */
  const [expiringOnly, setExpiringOnly] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  /** The words of the search the page was last reset for: compared outside the updater (an updater must stay pure; strict mode runs it twice). */
  const searchRef = useRef("");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<SubstitutionListRow[]>([]);
  /** LESSON-RULES: the cancellations that wait for the owner (the number of the server; the rows are in `items`). */
  const [unconfirmedTotal, setUnconfirmedTotal] = useState(0);
  /** C10: the number of the tab «Ждут решения» and of the menu badge is the SERVER's (`waitingTotal`: only what the viewer can decide; the rows «решает владелец» of an administrator without the right are not in it); null until the list is read (or an older answer without it). */
  const [serverWaiting, setServerWaiting] = useState<number | null>(null);
  const [waitingDialog, setWaitingDialog] = useState<WaitingCancellationItem | null>(null);
  const [total, setTotal] = useState(0);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [expiringTotal, setExpiringTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** FIX4-B4: the page of the list that is ON SCREEN (the key of the filters it was read with and its number) - a failed turn of the page keeps it and says so at the pager, never wipes the list. */
  const shownRef = useRef<{ key: string; page: number } | null>(null);
  const keepShownPage = useRef(false);
  const [pageBusy, setPageBusy] = useState(false);
  /** the number of the page whose list is on screen: the counter of the pager says it, not the requested one */
  const [shownPage, setShownPage] = useState(0);
  /** the number of the page that did not load (null: all good): «Повторить» asks it again */
  const [pageFailed, setPageFailed] = useState<number | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [dialogItem, setDialogItem] = useState<SubstitutionItem | null>(null);
  /** #157: the panel «Подробнее» (one for the page): the row it was opened from and a counter that makes it read the detail again after a decision. */
  const [panel, setPanel] = useState<{ id: string; seed: SubstitutionItem | null; detail?: SubstitutionDetailOut } | null>(null);
  const [panelRefresh, setPanelRefresh] = useState(0);
  const [bulkKind, setBulkKind] = useState<BulkKind | null>(null);
  const [teachers, setTeachers] = useState<Array<{ id: string; first_name: string; last_name: string; full_name?: string }>>([]);
  const [groups, setGroups] = useState<Array<{ id: string; name: string; teacher_id: string }>>([]);

  // #154: the additional lessons that wait for «Оплатить / Не оплачивать» (their own list, their own counter)
  const decisions = useOneOffDecisions(true);
  const decisionsTotalRef = useRef(0);
  decisionsTotalRef.current = decisions.total;
  // «нет права» that the server answered for THIS reading of the profile (#159 M2 tail): the buttons and the block read this one mark; the numbers of the tab and of the badge are the server's - no new request
  const [moneyLostFor, setMoneyLostFor] = useState<{ profile: unknown } | null>(null);
  const moneyRightLost = moneyRightLostFor(moneyLostFor, user);
  // the number of the tab and of the badge of the menu is the SERVER's `waitingTotal` (only what the viewer can decide) - the screen has no count of its own
  const waitingCount = serverWaiting ?? 0;

  const live = useRef({ items, total, pendingTotal, tab, page });
  live.current = { items, total, pendingTotal, tab, page };
  const staleToastGate = useRef(createOncePer(STALE_LIST_TOAST_GAP_MS));
  const loadRef = useRef<(silent?: boolean) => Promise<void>>(async () => {});
  const guardRef = useRef<ReturnType<typeof createQueueGuard> | null>(null);
  if (!guardRef.current) guardRef.current = createQueueGuard({ reload: () => { void loadRef.current(true); } });
  const guard = guardRef.current;

  const refreshBadge = () => { void useSubstitutionBadge.getState().refresh(true); };
  // LESSON-RULES: an administrator without the money right takes back the cancellation he made himself (the line «решает владелец» has «Отозвать» only where the server says canWithdraw)
  // М4: the one road and the one set of words of «Отозвать отмену» (success is a toast here too); the list and the badge are read again whatever the answer was
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const waitingWithdrawal = useWithdrawCancellation({
    say: (text, tone) => showToast(text, tone),
    reload: () => { void loadRef.current(true); refreshBadge(); },
  });
  const withdrawWaiting = async (entry: WaitingCancellationItem) => {
    setWithdrawingId(entry.id);
    try { await waitingWithdrawal.withdraw({ groupId: entry.group.id, lessonId: entry.lesson.lessonId, lessonDate: entry.lesson.date }); }
    finally { setWithdrawingId(null); }
  };

  // search: a pause after the last key
  useEffect(() => {
    // the page goes back to the first only when the words of the search really changed (the first run of the effect, 300 ms after opening, must not undo a turn of the page)
    const timer = window.setTimeout(() => { const next = searchInput.trim(); if (searchRef.current !== next) { searchRef.current = next; setPage(0); } setSearch(next); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // the directory for the filter (teachers -> their groups)
  useEffect(() => {
    let cancelled = false;
    Promise.all([orgApi.listMembers(), orgApi.listGroups()])
      .then(([members, groupList]) => {
        if (cancelled) return;
        setTeachers((Array.isArray(members) ? members : [])
          .filter((member: any) => canLead(member.org_role))
          .map((member: any) => ({ id: member.user_id || member.id, first_name: member.first_name ?? "", last_name: member.last_name ?? "", full_name: member.full_name })));
        const list: any[] = Array.isArray(groupList) ? groupList : (groupList as any)?.items || [];
        setGroups(list.map((group) => ({ id: group.id, name: group.name, teacher_id: group.teacher_id })));
      })
      .catch(() => { /* the filter stays empty; the list still works */ });
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async (silent = false) => {
    const token = guard.begin();
    const readKey = JSON.stringify([tab, filter.groupId, filter.teacherId, urgentOnly, backdatedOnly, expiringOnly, search]);
    // only the number of the page changed and a list is on screen: the list stays while the next page is read
    const turn = shownRef.current?.key === readKey && shownRef.current.page !== page && live.current.items.length > 0;
    if (turn) { setPageBusy(true); setPageFailed(null); }
    else if (!silent) { setLoading(true); setLoadError(null); setPageFailed(null); }
    try {
      const data = await substitutionsApi.list({
        status: tab,
        groupId: filter.groupId || undefined,
        teacherId: filter.groupId ? undefined : filter.teacherId || undefined,
        urgent: tab === "pending" && urgentOnly,
        backdatedOnly: tab === "decided" && backdatedOnly,
        dateTo: tab === "pending" && expiringOnly ? expiringDateTo(formatBusinessDate()) ?? undefined : undefined,
        search,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      });
      if (!guard.accepts(token)) return;
      if ((data.items ?? []).length === 0 && page > 0) {
        setPage(Math.min(page - 1, Math.max(0, Math.ceil((data.total ?? 0) / PAGE_SIZE) - 1)));
        return;
      }
      setLoadError(null);
      setPageFailed(null);
      shownRef.current = { key: readKey, page };
      setShownPage(page);
      setItems(data.items ?? []);
      setTotal(data.total ?? 0);
      setPendingTotal(data.pendingTotal ?? 0);
      setExpiringTotal(data.expiringTotal ?? 0);
      setUnconfirmedTotal(data.unconfirmedTotal ?? 0);
      setServerWaiting(typeof data.waitingTotal === "number" ? data.waitingTotal : null);
      // a tick on a row that is gone from the list goes with it
      const ids = new Set((data.items ?? []).map((item) => item.id));
      setSelected((previous) => new Set(Array.from(previous).filter((id) => ids.has(id))));
      useSubstitutionBadge.getState().setSummary({ pendingTotal: data.pendingTotal, oneOffDecisionsTotal: decisionsTotalRef.current, waitingTotal: data.waitingTotal, urgentTotal: data.urgentTotal, overdueTotal: useSubstitutionBadge.getState().overdue, expiringTotal: data.expiringTotal });
    } catch (failure) {
      if (!guard.accepts(token)) return;
      if (turn && shownRef.current) {
        // the failed page: the list of the shown page stays, the pager says it and offers «Повторить»
        setPageFailed(page);
        keepShownPage.current = true;
        setPage(shownRef.current.page);
        return;
      }
      if (readFailureOutcome({ silent, rows: live.current.items.length }) === "keep-list") {
        if (staleToastGate.current()) showToast(STALE_LIST_TEXT, "warning");
        return;
      }
      setLoadError(LOAD_ERROR_TEXT);
    } finally {
      if (guard.accepts(token)) { setLoading(false); setPageBusy(false); }
    }
  }, [tab, filter.groupId, filter.teacherId, urgentOnly, backdatedOnly, expiringOnly, search, page, guard, showToast]);

  loadRef.current = load;
  useEffect(() => {
    // the page that was put back after a failed turn is on screen already: no second reading
    if (keepShownPage.current) { keepShownPage.current = false; return; }
    void load();
  }, [load]);

  // back to the window: others may have decided meanwhile
  useEffect(() => {
    const onFocus = () => { guard.woke(); void decisions.reload(true); };
    const onVisible = () => { if (document.visibilityState === "visible") { guard.woke(); void decisions.reload(true); } };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      guard.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guard, decisions.reload]);

  /** `?request=<id>` is the address of the panel (the link of a lesson, a reload, «Назад»); closing it keeps `?status=`. */
  const openedFor = useRef<string | null>(null);
  const setRequestParam = useCallback((id: string | null) => {
    router.replace(queryWith(searchParams?.toString(), { request: id }), { scroll: false });
  }, [router, searchParams]);

  const openPanel = (id: string, seed: SubstitutionItem | null) => {
    openedFor.current = id;
    setPanel({ id, seed });
    setRequestParam(id);
  };
  const closePanel = () => {
    openedFor.current = null;
    setPanel(null);
    setRequestParam(null);
  };

  // a link from a lesson («Ждёт замены») opens the request itself: a waiting one in the window of the decision, a decided one in the panel
  // (the answer is handed to the panel: one read; an answer that comes after the address changed again is dropped)
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  const wantedId = useRef<string | null>(null);
  wantedId.current = requestedId;      // the address NOW: an answer for another one is dropped
  useEffect(() => {
    if (!requestedId || openedFor.current === requestedId) return;
    openedFor.current = requestedId;
    substitutionsApi.detail(requestedId)
      .then((out) => {
        if (wantedId.current !== requestedId) return;
        if (out.item.status === "pending") setDialogItem(out.item);
        else { setTab("decided"); setPanel({ id: out.item.id, seed: out.item, detail: out }); }
      })
      .catch(() => { if (wantedId.current === requestedId) toastRef.current("Запрос не найден", "error"); });
  }, [requestedId]);

  const switchTab = (next: Tab) => {
    setTab(next);
    router.replace(queryWith(searchParams?.toString(), { status: next === "decided" ? "decided" : null }), { scroll: false });
    setPage(0);
    setSelected(new Set());
    if (next === "decided") setUrgentOnly(false);
  };

  /** The answer of a decision carries the fresh item: the row is patched in place (it leaves the waiting tab), the rest heals by a silent read. */
  const patchItem = (fresh: SubstitutionItem) => {
    guard.patched();
    setLoading(false);
    const next = applyFreshItem({ items: live.current.items, total: live.current.total, pendingTotal: live.current.pendingTotal }, fresh, live.current.tab);
    live.current = { ...live.current, ...next };
    setItems(next.items);
    setTotal(next.total);
    setPendingTotal(next.pendingTotal);
    setSelected((previous) => { const copy = new Set(previous); copy.delete(fresh.id); return copy; });
  };

  const decided = (out: DecideOut) => {
    // non-blocking notes of a move (the room is busy at that time) are shown, not hidden
    const notes = assignmentNotes(out.result ?? {});
    showToast(decisionToast(out), notes.length > 0 ? "warning" : "success", notes.length > 0 ? notes : undefined);
    setDialogItem(null);
    // the panel, if it is open, reads the row again and stays (the focus stays in it)
    setPanelRefresh((value) => value + 1);
    void afterDecision(() => patchItem(out.item), refreshBadge);
  };

  const stale = (fresh: SubstitutionItem) => { setPanelRefresh((value) => value + 1); void afterDecision(() => patchItem(fresh), refreshBadge); };

  const bulkDone = (out: DecideBulkOut) => {
    const toast = bulkToast(out, requests);
    showToast(toast.text, toast.type, toast.details.length ? toast.details : undefined);
    setBulkKind(null);
    setSelected(new Set());
    void afterDecision(() => { for (const fresh of out.items) patchItem(fresh); }, refreshBadge);
    void load(true);
  };

  // the menu badge counts the requests and the lessons of money: it is set again when the lessons of money have been read (they arrive on their own)
  useEffect(() => {
    if (loading || loadError || decisions.loading || decisions.error) return;
    useSubstitutionBadge.getState().setWaiting(waitingCount);
  }, [loading, loadError, decisions.loading, decisions.error, waitingCount]);

  // the last of the requests that close on the 1st was decided while the list was narrowed to them: the narrowing goes with the line
  useEffect(() => { if (expiringOnly && !loading && expiringTotal === 0) setExpiringOnly(false); }, [expiringOnly, loading, expiringTotal]);

  const pendingTab = tab === "pending";
  const split = splitRows(items);
  const requests = split.requests;
  // a cancellation that waits is a row of the table for who may decide it, a line of the block «Решает владелец» for who may not (LESSON-RULES)
  const tableWaiting = pendingTab && !moneyRightLost ? split.waiting.filter((row) => row.canDecide) : [];
  const blockWaiting = pendingTab ? split.waiting.filter((row) => !tableWaiting.includes(row)) : [];
  const tableRows = items.filter((row) => {
    const source = rowSource(row);
    return pendingTab ? source === "request" || tableWaiting.includes(row as WaitingCancellationItem) : source !== "unconfirmed";
  });
  const showReason = requests.some(hasReason) || tableWaiting.length > 0 || split.audit.some((entry) => entry.kind === "corrected" && Boolean(entry.reason));
  const cols = pendingTab ? (showReason ? COLS_PENDING : COLS_PENDING_NO_REASON) : (showReason ? COLS_DECIDED : COLS_DECIDED_NO_REASON);
  const selectedItems = requests.filter((item) => selected.has(item.id));
  const allSelected = pendingTab && requests.length > 0 && selectedItems.length === requests.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const tabs: Array<{ key: Tab; label: string }> = [
    { key: "pending", label: tabLabel("pending", waitingCount) },
    { key: "decided", label: tabLabel("decided", waitingCount) },
  ];
  const toggle = (id: string, on: boolean) => setSelected((previous) => { const copy = new Set(previous); if (on) copy.add(id); else copy.delete(id); return copy; });
  const toggleExpanded = (id: string) => setExpanded((previous) => { const copy = new Set(previous); if (copy.has(id)) copy.delete(id); else copy.add(id); return copy; });

  const filterText = filterLabel(
    filter,
    groups,
    (teacherId) => { const teacher = teachers.find((entry) => entry.id === teacherId); return teacher ? staffDisplayName(teacher, "Фильтр") : null; },
    "Фильтр",
    "",
  );
  const filterOn = Boolean(filter.teacherId || filter.groupId);
  // the filter and the search narrow the rows of money as well; «Только срочные» hides them (a decision of money is never urgent)
  const visibleDecisions = pendingTab && !urgentOnly && !expiringOnly ? decisions.items.filter((row) => decisionMatches(row, { groupId: filter.groupId, teacherId: filter.teacherId, search })) : [];
  const decisionsOnly = visibleDecisions.length > 0;
  const expiringBanner = expiringText(expiringTotal, formatBusinessDate());
  const selectAll = (on: boolean) => setSelected(on ? new Set(requests.map((item) => item.id)) : new Set());

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5">
      <div className="min-w-0">
        <h1 className="text-xl font-bold text-slate-900 md:text-2xl">Замены</h1>
        <p className="text-sm text-slate-500">{PAGE_HINT}</p>
      </div>

      {pendingTab && expiringBanner && (
        <div role="status" data-testid="expiring-note" className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <Info className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
          <span className="min-w-0 flex-1 font-medium">{expiringBanner}</span>
          <button type="button" data-testid="expiring-show" onClick={() => { setExpiringOnly((value) => !value); setPage(0); }} className="inline-flex min-h-10 shrink-0 items-center text-xs font-semibold text-amber-900 underline underline-offset-2 hover:text-amber-950">
            {expiringOnly ? EXPIRING_SHOW_ALL : EXPIRING_SHOW}
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex min-w-0 gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 lg:w-fit" role="tablist">
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => switchTab(key)}
              className={`max-sm:min-h-10 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-all ${tab === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {/* a phone: the search and the filter icon in one row, under them the toggle «Срочные» and the chip of the filter that is on */}
        {/* a wide screen (1280): ONE row for every role - the search takes the place that is left, the tick «Только срочные» is pushed to the right edge */}
        <div className="flex flex-wrap items-center gap-2 xl:min-w-0 xl:flex-1 xl:flex-nowrap">
          <div className="flex w-full items-center gap-2 sm:w-auto xl:min-w-0 xl:flex-1">
            <label className="relative block min-w-0 flex-1 sm:flex-none xl:max-w-[18rem]">
              <span className="sr-only">Группа или преподаватель</span>
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              {/* 16 px on a phone: a smaller font makes iOS Safari zoom the page at the focus and not zoom back */}
              <input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder={phone || compact ? "Поиск" : "Группа или преподаватель"}
                aria-label="Группа или преподаватель"
                className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10 sm:w-64 sm:text-sm xl:w-full"
              />
            </label>
            <CascadingFilter iconOnPhone allLabel="Все группы и преподаватели" teachers={teachers} groups={groups} value={filter} onChange={(value) => { setFilter(value); setPage(0); }} />
          </div>
          {pendingTab ? (
            <label className="inline-flex h-10 shrink-0 cursor-pointer xl:ml-auto items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Checkbox checked={urgentOnly} onChange={(event) => { setUrgentOnly(event.target.checked); setPage(0); }} />
              <span className="sm:hidden">Срочные</span><span className="hidden sm:inline">Только срочные</span>
            </label>
          ) : (
            <label data-testid="backdated-only" className="inline-flex h-10 shrink-0 cursor-pointer xl:ml-auto items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <Checkbox checked={backdatedOnly} onChange={(event) => { setBackdatedOnly(event.target.checked); setPage(0); }} />
              <span>{BACKDATED_FILTER_LABEL}</span>
            </label>
          )}
          {filterOn && (
            <Button
              type="button"
              data-testid="filter-chip"
              onClick={() => { setFilter({ teacherId: "", groupId: "" }); setPage(0); }}
              aria-label={`Сбросить фильтр: ${filterText}`}
              variant="secondary" size="md" className="max-w-full sm:hidden"
            >
              <span className="truncate">{filterText}</span>
              <X className="h-4 w-4 shrink-0" aria-hidden />
            </Button>
          )}
        </div>
      </div>

      {pendingTab && selectedItems.length > 0 && (
        <div role="region" aria-label="Массовые действия" className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-200 bg-primary-50/60 px-3.5 py-2.5">
          <span className="mr-auto text-sm font-semibold text-primary-900">Выбрано: {selectedItems.length}</span>
          <Button type="button" onClick={() => setBulkKind("substitute")} variant="primary" size="md">Назначить замену</Button>
          <Button type="button" onClick={() => setBulkKind("cancel")} variant="secondary" size="sm" className="border-danger-200 text-danger-700 hover:bg-danger-50">Отменить уроки</Button>
          <Button type="button" onClick={() => setBulkKind("reject")} variant="secondary" size="md">Отклонить</Button>
          <button type="button" onClick={() => setSelected(new Set())} className="h-10 rounded-lg sm:h-8 px-2.5 text-xs font-semibold text-slate-600 hover:bg-white">Снять выбор</button>
        </div>
      )}

      {/* UX pack №16: the decisions about the additional lessons stand OVER the table of the requests - they are the owner's own task, the table is the teachers' requests */}
      {pendingTab && (
        <OneOffDecisionsBlock
          items={visibleDecisions}
          waiting={blockWaiting}
          waitingTotal={unconfirmedTotal}
          onWithdrawWaiting={(entry) => void withdrawWaiting(entry)}
          withdrawingId={withdrawingId}
          canDecide={canDecideMoney(user)}
          rightLost={moneyRightLost}
          onRightLost={() => { setMoneyLostFor({ profile: user }); void load(true); refreshBadge(); }}
          onRefreshProfile={() => { void useAuthStore.getState().refreshProfile().finally(() => { void decisions.reload(true); void load(true); refreshBadge(); }); }}
          loading={decisions.loading}
          error={decisions.error}
          onRetry={() => void decisions.reload()}
          onDecided={() => { void decisions.reload(true); void load(true); refreshBadge(); }}
          showToast={showToast}
        />
      )}

      <section className={!loading && !loadError && tableRows.length > 0 ? "xl:overflow-hidden xl:rounded-2xl xl:border xl:border-slate-200 xl:bg-white" : ""}>
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 text-sm text-slate-500">
            <Loader2 className="h-7 w-7 animate-spin text-primary-600" />
            Загрузка…
          </div>
        ) : loadError ? (
          <Notice variant="error" testId="list-error" action={<Button type="button" onClick={() => void load()} variant="secondary" size="md">Повторить</Button>}>
            <span className="font-semibold">{pendingTab ? loadError : HISTORY_LOAD_ERROR_TEXT}</span>
          </Notice>
        ) : tableRows.length === 0 ? (
          decisionsOnly || blockWaiting.length > 0 ? null : !pendingTab && backdatedOnly ? <EmptyState icon={CheckCircle2} title={BACKDATED_EMPTY_TEXT} /> : <EmptyState icon={CheckCircle2} title={EMPTY_TEXT} hint={pendingTab ? "Когда преподаватель попросит замену, запрос появится здесь." : DECIDED_EMPTY_HINT} />
        ) : (
          <>
            <TableHeader
              show="xl"
              gridClass={cols}
              labels={(pendingTab ? ["Урок", "Преподаватель", "Причина", "Срок", "", ""] : ["Урок", "Кто → кто", "Причина", "Итог", "Когда", ""]).filter((label) => showReason || label !== "Причина")}
              aligns={pendingTab ? (showReason ? PENDING_ALIGNS : PENDING_ALIGNS_NO_REASON) : (showReason ? DECIDED_ALIGNS : DECIDED_ALIGNS_NO_REASON)}
            />
            {/* «Выбрать все · N» is the first row of the list (a phone and the wide table alike) */}
            {pendingTab && requests.length > 0 && (
              <label data-testid="select-all" className="flex cursor-pointer items-center gap-2 px-1 py-1 text-sm font-medium text-slate-600 xl:border-b xl:border-slate-100 xl:px-4 xl:py-2 xl:text-xs xl:text-slate-500">
                <Checkbox checked={allSelected} onChange={(event) => selectAll(event.target.checked)} />
                Выбрать все · {requests.length}
              </label>
            )}
            <ul className="mt-2 space-y-2.5 xl:mt-0 xl:space-y-0 xl:divide-y xl:divide-slate-100">
              {tableRows.map((row) => {
                if (isWaitingRow(row)) {
                  const entry = row;
                  return (
                    <WaitingTableRow
                      key={`waiting-${entry.id}`}
                      item={entry}
                      cols={cols}
                      showReason={showReason}
                      tickSpace={requests.length > 0}
                      lessonHref={entry.lesson.lessonId ? journalHref(bases.groups, { groupId: entry.group.id, lessonDate: entry.lesson.date, lessonId: entry.lesson.lessonId }) : null}
                      onDecide={setWaitingDialog}
                    />
                  );
                }
                if (isAuditRow(row)) {
                  const entry = row;
                  return (
                    <AuditTableRow
                      key={`audit-${entry.id}`}
                      entry={entry}
                      cols={cols}
                      showReason={showReason}
                      lessonHref={entry.lesson.lessonId ? journalHref(bases.groups, { groupId: entry.group.id, lessonDate: entry.lesson.date, lessonId: entry.lesson.lessonId }) : null}
                      onOpen={setAuditPanel}
                    />
                  );
                }
                const item = row as SubstitutionItem;
                const siblings = batchSiblings(item, requests);
                const open = expanded.has(item.id);
                const lessonHref = item.lesson.lessonId ? journalHref(bases.groups, { groupId: item.group.id, lessonDate: item.lesson.date, lessonId: item.lesson.lessonId }) : null;
                return (
                  <li key={item.id} data-testid="substitution-row" className={`relative flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5 pr-12 xl:grid xl:items-start xl:gap-x-3 xl:gap-y-0 xl:rounded-none xl:border-0 xl:bg-transparent xl:px-4 xl:py-3 xl:pr-4 ${cols}`}>
                    {/* Урок: one link to the lesson */}
                    <div className="flex min-w-0 items-start gap-3">
                      {pendingTab && (
                        <Checkbox
                          aria-label={`Выбрать: ${item.group.name}, ${item.teacher.name}`}
                          className="mt-0.5"
                          checked={selected.has(item.id)}
                          onChange={(event) => toggle(item.id, event.target.checked)}
                        />
                      )}
                      <div className="min-w-0">
                        <LessonCell item={item} href={lessonHref} />
                        {siblings.length > 0 && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {moreLessonsText(siblings.length)}{" "}
                            <button type="button" onClick={() => toggleExpanded(item.id)} aria-expanded={open} className="inline-flex min-h-10 items-center font-semibold text-primary-700 hover:underline">{open ? "Скрыть" : "Показать"}</button>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Кто → кто (the links to the group and to the teacher are in the panel) */}
                    <PeopleCell item={item} withOrigin={!pendingTab} />

                    {/* Причина / Срок / Итог / Когда */}
                    {pendingTab ? (
                      <>
                        {/* a phone: the reason and the deadline in one row (the deadline never breaks); the wide table: two cells */}
                        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 xl:contents">
                          {showReason && <div className="min-w-0"><ReasonCell item={item} withComment /></div>}
                          <div className="flex min-w-0 justify-start xl:justify-center"><DeadlineBadge item={item} /></div>
                        </div>
                        <div className="flex items-center justify-end xl:-my-1.5">
                          <Button
                            type="button"
                            onClick={() => setDialogItem(item)}
                            aria-label={`Решить: ${item.group.name}, ${item.teacher.name}`}
                            variant="primary" size="md" className="w-full xl:w-auto"
                          >
                            Решить
                          </Button>
                        </div>
                      </>
                    ) : (
                      /* a phone: ONE row «[итог] [Причина] когда» (the chip first); the wide table: the cells in their columns */
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 xl:contents">
                        {showReason && <div className="min-w-0 max-xl:order-2"><ReasonCell item={item} /></div>}
                        <div className="min-w-0 max-xl:order-1 max-xl:flex max-xl:flex-wrap max-xl:items-center max-xl:gap-x-2"><OutcomeChip item={item} /><KindChangeLine item={item} /></div>
                        <div className="min-w-0 max-xl:order-3 max-xl:ml-auto"><WhenCell item={item} /></div>
                      </div>
                    )}

                    {/* «›» Подробнее: top right of a card, the last cell of the wide table */}
                    <div className="absolute right-1 top-1 xl:static xl:-my-1 xl:flex xl:justify-end">
                      <DetailsButton item={item} onOpen={(row) => openPanel(row.id, row)} />
                    </div>

                    {open && siblings.length > 0 && (
                      <ul className="mt-1 space-y-1 rounded-lg bg-slate-50 px-3 py-2 xl:col-span-full">
                        {siblings.map((sibling) => (
                          <li key={sibling.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                            <span>{itemLessonLine(sibling)}</span>
                            {sibling.status === "pending" && <button type="button" onClick={() => setDialogItem(sibling)} className="inline-flex min-h-10 items-center font-semibold text-primary-700 hover:underline">Решить</button>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {!loading && !loadError && total > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>Всего: {total}</span>
          {pageFailed !== null && (
            <div data-testid="page-error" role="alert" className="flex min-w-0 items-center gap-2 text-danger-700">
              <span className="min-w-0 break-words">Не удалось открыть страницу {pageFailed + 1}. Показана страница {shownPage + 1}.</span>
              <Button type="button" data-testid="page-retry" variant="secondary" size="sm" onClick={() => setPage(pageFailed)}>Повторить</Button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Button type="button" disabled={page === 0 || pageBusy} onClick={() => setPage((current) => Math.max(0, current - 1))} aria-label="Предыдущая страница" variant="secondary" size="icon"><ChevronLeft className="h-4 w-4" /></Button>
            <span data-testid="page-counter">{shownPage + 1} из {pageCount}</span>
            <Button type="button" disabled={page + 1 >= pageCount || pageBusy} onClick={() => setPage((current) => current + 1)} aria-label="Следующая страница" variant="secondary" size="icon"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      )}

      {/* R3 #28: the additional lessons that were decided (the money right only) - and the way to take a decision back */}
      {!pendingTab && canDecideMoney(user) && !moneyRightLost && (
        <DecidedOneOffsBlock showToast={showToast} onChanged={() => { void decisions.reload(true); refreshBadge(); }} />
      )}

      <SubstitutionPanel
        requestId={panel?.id ?? null}
        seed={panel?.seed ?? null}
        initial={panel?.detail ?? null}
        audience="manager"
        workspace={role}
        refreshKey={panelRefresh}
        onClose={closePanel}
        onDecide={(row) => setDialogItem(row)}
        onOpenRequest={(id) => openPanel(id, null)}
      />
      <DecisionDialog
        item={dialogItem}
        role={role}
        onClose={() => { setDialogItem(null); if (requestedId && !panel) { openedFor.current = null; setRequestParam(null); } }}
        onDecided={decided}
        onStale={stale}
      />
      <AuditPanel
        entry={auditPanel}
        workspace={role}
        canSeeMoney={canDecideMoney(user) && !moneyRightLost}
        onClose={() => setAuditPanel(null)}
        onReturn={(entry) => setReturnTarget({ groupId: entry.group.id, lessonId: entry.lesson.lessonId, lessonDate: entry.lesson.date, subtitle: returnLessonSubtitle(entry.group.name, entry.lesson.date, entry.lesson.startTime, entry.lesson.endTime, false) })}
      />
      <LessonReturnDialog
        target={returnTarget}
        aboveLessonPanel
        onClose={() => setReturnTarget(null)}
        onDone={(result, target) => {
          setReturnTarget(null); setAuditPanel(null);
          const money = toastWithEffects(result);
          showToast(returnDoneText(target.lessonDate, result.changed), money.tone, money.details);
          void load(true); refreshBadge();
        }}
        onStale={() => { void load(true); }}
      />
      <WaitingCancelDialog
        item={waitingDialog}
        onClose={() => setWaitingDialog(null)}
        onDecided={(outcome) => { showToast(waitingDecidedToast(outcome), "success"); void load(true); refreshBadge(); }}
        onAlreadyDecided={() => { void load(true); refreshBadge(); }}
      />
      <BulkDialog kind={bulkKind} items={selectedItems} role={role} onClose={() => setBulkKind(null)} onDone={bulkDone} />
      {toastNode}
    </div>
  );
}

/** "Замены" for the owner and the administrator. */
export function SubstitutionsPage({ role }: { role: "owner" | "admin" }) {
  return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary-500" /></div>}>
      <SubstitutionsContent role={role} />
    </Suspense>
  );
}
