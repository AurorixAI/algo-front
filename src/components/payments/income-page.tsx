"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CalendarRange, ChevronLeft, ChevronRight, X } from "lucide-react";
import { orgApi } from "@/lib/api";
import { isServerBusy, readWithBusyRepeats } from "@/lib/payments-busy";
import { ServerBusyNotice } from "./server-busy-notice";
import { formatBusinessDate } from "@/lib/business-time";
import { saveBlobAs } from "@/lib/download";
import {
  canStepForward,
  collectionCaption,
  exportErrorText,
  exportQuery,
  filterNoticeText,
  focusBucket,
  incomeErrorText,
  isCurrentMonth,
  journalIsQuiet,
  journalQuery,
  loadJournalPage,
  journalScrollOptions,
  kindRejected,
  methodChipLabel,
  monthOfPeriod,
  NO_FILTERS,
  overviewQuery,
  periodOf,
  periodTitle,
  rangeChipText,
  stepPeriod,
  toggleKind,
  toggleMethod,
  validatePeriod,
  incomeQueryString,
  parseIncomeQuery,
  type Bar,
  type FlowKind,
  type IncomeCash,
  type IncomeFilters,
  type IncomeOverview,
  type JournalExtras,
  type JournalRange,
  type JournalRow,
  type IncomeTab,
  type Period,
  type PaymentsJournal,
} from "@/lib/payments-income-v2";
import { useMoneyDenied } from "@/lib/payments-summary";
import { createRequestSequence } from "@/lib/request-sequence";
import { useToast } from "@/components/ui/toast";
import { CollectionTable } from "./income-collection";
import { IncomeDecisions } from "./income-decisions";
import { JournalDrawer, JournalSection } from "./income-journal";
import { IncomeError, IncomeOverviewView, IncomeSkeleton } from "./income-parts";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";

const FIELD = "rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10";

type Tab = IncomeTab;

interface Loaded<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  denied: boolean;
  /** The request this answer belongs to: an answer of an older request is never read as the answer of the current one. */
  key?: string;
}

const idle = <T,>(): Loaded<T> => ({ data: null, loading: true, error: null, denied: false });

/**
 * «Поступления» v2: the answer first (four cards), then the details — where the money went, the chart by
 * day, the donut «Чем платили» — and one table at a time below: the journal of payments or the groups' collection.  Every number
 * comes from the server (`/org/payments/income`, `/journal`).  Shared by /owner/payments/income and /admin/payments/income.
 */
export function IncomePage(props: { paymentsHref: string; studentProfileBasePath: string }) {
  // The page reads `?month=` / `?from=` / `?tab=` (IA audit F34), so it needs a Suspense boundary above it.
  return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-b-2 border-primary-600" /></div>}>
      <IncomePageContent {...props} />
    </Suspense>
  );
}

function IncomePageContent({ paymentsHref, studentProfileBasePath }: { paymentsHref: string; studentProfileBasePath: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const noRight = useMoneyDenied();
  const paymentsBase = paymentsHref.replace(/\/+$/, "");

  const today = useMemo(() => formatBusinessDate(), []);
  const initial = useMemo(() => parseIncomeQuery(searchParams, formatBusinessDate()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [period, setPeriod] = useState<Period>(initial.period);
  const [filters, setFilters] = useState<IncomeFilters>(NO_FILTERS);
  const periodProblem = validatePeriod(period);
  const { showToast, toastNode } = useToast();

  // ── the overview ──
  const [overview, setOverview] = useState<Loaded<IncomeOverview>>(idle);
  const overviewRequests = useRef(createRequestSequence());
  /** ALGO-79 10.4: the overview was refused twice as «server is busy»: one line with «Повторить»; the numbers already on the screen stay. */
  const [overviewBusy, setOverviewBusy] = useState(false);
  // The overview never takes the method: the donut always shows every method, the method (a click on it) narrows only the journal.
  const loadOverview = useCallback(async () => {
    const token = overviewRequests.current.next();
    setOverviewBusy(false);
    setOverview((state) => ({ ...state, loading: true, error: null }));
    try {
      // a busy 503 is asked once more after the server's time (lib/payments-busy.ts); `api()` does not repeat it a second time inside
      const data = await readWithBusyRepeats(() => orgApi.getIncomeOverview(overviewQuery(period), undefined, true), { shouldStop: () => !overviewRequests.current.isCurrent(token) });
      if (!overviewRequests.current.isCurrent(token)) return;
      setOverviewBusy(false);
      setOverview({ data, loading: false, error: null, denied: false });
    } catch (cause) {
      if (!overviewRequests.current.isCurrent(token)) return;
      if (isServerBusy(cause)) {
        setOverviewBusy(true);
        setOverview((state) => ({ ...state, loading: false, error: null }));
        return;
      }
      const failure = incomeErrorText(cause);
      setOverview({ data: null, loading: false, error: failure.text, denied: failure.denied });
    }
  }, [period]);

  // ── the journal ──
  const [focus, setFocus] = useState<JournalRange | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [createdBy, setCreatedBy] = useState("");
  // INC-16: a part of «Куда ушли деньги» (the server's `kind`), and the toggle that brings back the cancelled payments (the list itself is always status=active; INC-17)
  const [kind, setKind] = useState<FlowKind | "">("");
  const [kindUnsupported, setKindUnsupported] = useState(false);
  const [showVoided, setShowVoided] = useState(false);
  const [withReplaced, setWithReplaced] = useState(false);
  const [page, setPage] = useState(1);
  const [journal, setJournal] = useState<Loaded<PaymentsJournal>>(idle);
  const journalRequests = useRef(createRequestSequence());
  const extras: JournalExtras = useMemo(() => ({ q: debouncedSearch, createdBy, kind, withVoided: showVoided }), [debouncedSearch, createdBy, kind, showVoided]);
  const query = useMemo(() => journalQuery(period, focus, filters, extras, page), [period, focus, filters, extras, page]);
  const loadJournal = useCallback(async () => {
    const token = journalRequests.current.next();
    setJournal((state) => ({ ...state, loading: true, error: null }));
    try {
      const data = await loadJournalPage((request) => orgApi.getPaymentsJournal(request), query);
      if (!journalRequests.current.isCurrent(token)) return;
      setJournal({ data, loading: false, error: null, denied: false, key: JSON.stringify(query) });
    } catch (cause) {
      if (!journalRequests.current.isCurrent(token)) return;
      // An older server refuses the param `kind`: the strip stops being clickable, the journal is asked again without it.
      if (query.kind && kindRejected(cause)) {
        setKindUnsupported(true);
        setKind("");
        return;
      }
      const failure = incomeErrorText(cause);
      setJournal({ data: null, loading: false, error: failure.text, denied: failure.denied });
    }
  }, [query]);

  const blocked = noRight || periodProblem !== null;
  useEffect(() => {
    if (blocked) return undefined;
    void loadOverview();
    return () => { overviewRequests.current.next(); };
  }, [blocked, loadOverview]);
  useEffect(() => {
    if (blocked) return undefined;
    void loadJournal();
    return () => { journalRequests.current.next(); };
  }, [blocked, loadJournal]);

  useEffect(() => {
    const timer = setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Another period or another method is another set of payments: the narrowing of the old one is dropped.
  const resetNarrowing = () => { setFocus(null); setPage(1); setCreatedBy(""); setKind(""); };
  const changePeriod = (next: Period) => { setPeriod(next); setFilters((state) => ({ ...state, method: "" })); resetNarrowing(); };

  // ── tabs, the drawer, the chart ──
  const [requestedTab, setTab] = useState<Tab>(initial.tab);
  const collection = overview.data?.collection ?? null;
  const tab: Tab = requestedTab === "groups" && collection ? "groups" : requestedTab === "decisions" ? "decisions" : "journal";
  // IA audit F34: the period and the tab are written to the address
  const currentQuery = searchParams?.toString() ?? "";
  useEffect(() => {
    const next = incomeQueryString(period, tab, today);
    if (next.replace(/^\?/, "") !== currentQuery.replace(/^\?/, "")) router.replace(`${pathname}${next === "?" ? "" : next}`, { scroll: false });
    // only a change of the page's own state writes; `currentQuery` follows from it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, tab]);
  const [opened, setOpened] = useState<JournalRow | null>(null);
  const journalRef = useRef<HTMLDivElement | null>(null);

  const pickBar = (bar: Bar) => {
    if (!bar.range) return;
    const same = focus?.from === bar.range.from && focus?.to === bar.range.to;
    setFocus(same ? null : bar.range);
    setPage(1);
    setTab("journal");
    if (!same) scrollToListSoon();
  };

  // A click on a segment / a legend line of «Чем платили» narrows the journal to that method; the same one again clears it.
  const pickMethod = (method: string) => {
    const next = toggleMethod(filters.method, method);
    setFilters((state) => ({ ...state, method: next }));
    setPage(1);
    setTab("journal");
    if (next) scrollToListSoon();
  };

  // A click on a part of «Куда ушли деньги» (a segment or a legend line) narrows the journal to that kind; the same one again clears it.
  const pickKind = (clicked: FlowKind) => {
    const next = toggleKind(kind, clicked);
    setKind(next);
    setPage(1);
    setTab("journal");
    if (next) scrollToListSoon();
  };

  // «К списку ↓»: the only thing that moves the page, and it moves it smoothly (at once for a visitor who asked for less motion), leaving the toolbar in view.
  const jumpToList = () => {
    const box = journalRef.current;
    if (!box || typeof window === "undefined") return;
    const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo(journalScrollOptions({ journalTop: box.getBoundingClientRect().top, scrollY: window.scrollY, reducedMotion }));
    box.focus({ preventScroll: true });
  };
  // A click that narrows the journal glides the page down to it by itself (owner 23.10: no notice under the widget — it stretched the chart).
  const scrollToListSoon = () => { if (typeof window !== "undefined") window.setTimeout(jumpToList, 60); };

  // «Сегодня наличными»: one light request for today (period=day: the till is the centre's), only on the current month.
  const cashWanted = !blocked && isCurrentMonth(period, today);
  const [cashToday, setCashToday] = useState<IncomeCash | null>(null);
  useEffect(() => {
    if (!cashWanted) return undefined;
    let live = true;
    orgApi.getIncomeOverview(overviewQuery(periodOf("day", today)))
      .then((data) => { if (live) setCashToday(data.cash ?? null); })
      .catch(() => { if (live) setCashToday(null); });
    return () => { live = false; };
  }, [cashWanted, today]);

  // A link from «Оплаты» ("Долг учеников …") lands on the card of the debt.
  const landed = useRef(false);
  useEffect(() => {
    if (!overview.data || landed.current || typeof window === "undefined") return;
    landed.current = true;
    // «Оплаты» leads here from its two cards: «Долг учеников» (#position) and «Аванс» (#advance)
    const target = window.location.hash === "#position" ? "position" : window.location.hash === "#advance" ? "advance" : null;
    if (target) document.getElementById(target)?.scrollIntoView({ block: "center" });
  }, [overview.data]);

  const [exporting, setExporting] = useState(false);
  const download = async () => {
    setExporting(true);
    try {
      const file = await orgApi.exportPaymentsJournal(exportQuery(query, withReplaced), `Оплаты ${query.from}–${query.to}.xlsx`);
      saveBlobAs(file.blob, file.filename);
    } catch (cause) {
      showToast(exportErrorText(cause), "error");
    } finally {
      setExporting(false);
    }
  };

  const narrowed = debouncedSearch !== "" || createdBy !== "" || filters.method !== "" || kind !== "";
  const message = noRight ? incomeErrorText({ status: 403 }).text : null;
  const showFirstLoad = overview.loading && !overview.data;
  const methodName = filters.method ? methodChipLabel(filters.method, overview.data?.by_method) : null;
  const clearAll = () => { setFocus(null); setFilters((state) => ({ ...state, method: "" })); setKind(""); setPage(1); };
  // No notice under the widgets (owner 23.10): the chips above the journal say what narrows it.
  const notice = null;
  const anyDenied = noRight || overview.denied || journal.denied;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5">
      <div>
        <Link href={paymentsHref} className="inline-flex items-center gap-1.5 rounded-xl px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Оплаты
        </Link>
        <h1 className="mt-1 text-xl font-bold text-slate-900 md:text-2xl">Поступления</h1>
      </div>

      <PeriodBar period={period} today={today} onChange={changePeriod} />
      {periodProblem && <p role="alert" className="text-sm font-medium text-rose-700">{periodProblem}</p>}

      {anyDenied ? (
        <IncomeError message={message ?? overview.error ?? journal.error ?? ""} denied />
      ) : periodProblem ? null : (
        <>
          {overviewBusy && <ServerBusyNotice onRetry={() => { setOverviewBusy(false); void loadOverview(); }} />}
          <div className={`transition-opacity ${overview.loading && overview.data ? "opacity-60" : ""}`} aria-busy={overview.loading}>
            {showFirstLoad ? (
              <IncomeSkeleton />
            ) : overview.error ? (
              <IncomeError message={overview.error} onRetry={() => void loadOverview()} />
            ) : overview.data ? (
              <IncomeOverviewView
                overview={overview.data}
                today={today}
                paymentsBase={paymentsBase}
                activeBucket={focusBucket(focus, overview.data)}
                onPick={pickBar}
                method={filters.method}
                onPickMethod={pickMethod}
                cashToday={cashWanted ? cashToday : null}
                kind={kind}
                onPickKind={kindUnsupported ? undefined : pickKind}
                notice={notice}
              />
            ) : null}
          </div>

          <div ref={journalRef} tabIndex={-1} className="scroll-mt-4 space-y-3 outline-none">
            {(
              <div role="tablist" aria-label="Оплаты, решения и группы" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
                {([["journal", "Оплаты"], ["decisions", "Решения"], ...(collection ? [["groups", "Группы — собираемость"]] : [])] as Array<[Tab, string]>).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    onClick={() => setTab(key)}
                    className={`max-sm:min-h-10 rounded-lg px-3.5 py-2 text-sm font-medium transition-all ${tab === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {tab === "decisions" ? (
              <IncomeDecisions period={period} authors={journal.data?.authors ?? []} paymentsBase={paymentsBase} studentProfileBasePath={studentProfileBasePath} />
            ) : tab === "groups" && collection ? (
              <CollectionTable collection={collection} paymentsBase={paymentsBase} debtToday={overview.data ? overview.data.position.debt_total + overview.data.position.due_total : null} caption={collectionCaption(period, today)} />
            ) : (
              <JournalSection
                journal={journal.data}
                loading={journal.loading}
                error={journal.error}
                onRetry={() => void loadJournal()}
                search={search}
                onSearch={setSearch}
                createdBy={createdBy}
                onCreatedBy={(value) => { setCreatedBy(value); setPage(1); }}
                authors={journal.data?.authors ?? []}
                focusLabel={focus?.label ?? null}
                onClearFocus={() => { setFocus(null); setPage(1); }}
                methodLabel={methodName}
                onClearMethod={() => { setFilters((state) => ({ ...state, method: "" })); setPage(1); }}
                kind={kind}
                onClearKind={() => { setKind(""); setPage(1); }}
                onClearAll={clearAll}
                showVoided={showVoided}
                onToggleVoided={() => { setShowVoided((on) => !on); setPage(1); }}
                withReplaced={withReplaced}
                onToggleReplaced={() => setWithReplaced((on) => !on)}
                empty={{ kind: period.kind, focusLabel: focus?.label ?? null, focusRange: focus ? { from: focus.from, to: focus.to } : null, narrowed, year: today.slice(0, 4) }}
                onResetNarrowing={() => { setSearch(""); setDebouncedSearch(""); setCreatedBy(""); setKind(""); setPage(1); setFilters(NO_FILTERS); }}
                onPage={setPage}
                onExport={() => void download()}
                exporting={exporting}
                activeId={opened?.id ?? null}
                onOpen={setOpened}
              />
            )}
          </div>
        </>
      )}

      <JournalDrawer row={opened} history={journal.data?.history} onClose={() => setOpened(null)} paymentsBase={paymentsBase} studentProfileBasePath={studentProfileBasePath} />
      {toastNode}
    </div>
  );
}

/**
 * The month navigator «‹ Октябрь 2026 г. ›» and one secondary button «Свой период».  A custom range is a chip «12.10 – 18.10 ✕» in place
 * of the month; ✕ returns to the month.  The picker is two dates and «Показать».
 */
export function PeriodBar({ period, today, onChange }: { period: Period; today: string; onChange: (period: Period) => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const custom = period.kind === "custom";
  const draft: Period = { kind: "custom", from, to };
  const problem = open ? validatePeriod(draft) : null;
  const prev = custom ? "Предыдущий период" : "Предыдущий месяц";
  const next = custom ? "Следующий период" : "Следующий месяц";
  const openPicker = () => {
    if (open) { setOpen(false); return; }
    setFrom(period.from);
    setTo(period.to <= today ? period.to : today);
    setOpen(true);
  };
  const apply = () => {
    if (validatePeriod(draft) !== null) return;
    onChange(draft);
    setOpen(false);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="income-period" onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
      <div className="flex items-center gap-1">
        <Button type="button" onClick={() => onChange(stepPeriod(period, -1))} aria-label={prev} title={prev} variant="secondary" size="icon"><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
        {custom ? (
          <span className="inline-flex min-w-[10rem] items-center justify-center gap-0.5 rounded-full bg-primary-50 py-1 pl-3 pr-1 text-sm font-medium tabular-nums text-primary-800" data-testid="period-chip" aria-live="polite">
            {rangeChipText(period, today)}
            <button type="button" onClick={() => onChange(monthOfPeriod(period, today))} aria-label="Вернуться к месяцу" title="Вернуться к месяцу" className="rounded-full p-1 text-primary-600 hover:bg-primary-100"><X className="h-3.5 w-3.5" aria-hidden /></button>
          </span>
        ) : (
          <span className="min-w-[10rem] px-2 text-center text-sm font-semibold text-slate-800" aria-live="polite" data-testid="period-title">{periodTitle(period)}</span>
        )}
        <Button type="button" onClick={() => onChange(stepPeriod(period, 1))} disabled={!canStepForward(period, today)} aria-label={next} title={next} variant="secondary" size="icon"><ChevronRight className="h-4 w-4" aria-hidden /></Button>
      </div>
      <Button type="button" onClick={openPicker} aria-expanded={open} data-testid="period-custom" variant="secondary" size="md">
        <CalendarRange className="h-4 w-4 text-slate-500" aria-hidden />
        Свой период
      </Button>
      {open && (
        <div className="flex w-full flex-wrap items-center gap-1.5" data-testid="period-picker">
          <DateInput wrapperClassName="w-40 shrink-0" aria-label="С какого дня" value={from} max={today} onChange={(next) => setFrom(next)} className={`${FIELD} py-2`} />
          <span className="text-slate-500" aria-hidden>—</span>
          <DateInput wrapperClassName="w-40 shrink-0" aria-label="По какой день" value={to} max={today} onChange={(next) => setTo(next)} className={`${FIELD} py-2`} />
          <Button type="button" onClick={apply} disabled={problem !== null} variant="primary" size="md">Показать</Button>
          {problem && <p role="alert" className="w-full text-sm font-medium text-rose-600">{problem}</p>}
        </div>
      )}
    </div>
  );
}
