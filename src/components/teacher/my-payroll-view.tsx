"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, Banknote } from "lucide-react";
import { orgApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { formatMoney } from "@/lib/payments";
import {
  MY_PAYROLL_EMPTY_HINT, MY_PAYROLL_EMPTY_TITLE, MY_PAYROLL_LOAD_FAILED, MY_PAYROLL_PAST, MY_PAYROLL_TITLE, NOT_CONFIGURED_TEXT, PRELIMINARY_NOW,
  isEmptyList, listLine, listState, myMonthParam, type MyMonth,
} from "@/lib/my-payroll";
import { profileChip } from "@/lib/my-payroll-profile";
import { isBasisRequired } from "@/lib/payroll-basis";
import { StatusChip } from "@/components/ui/chip";
import { DataLoadError, getDataLoadErrorMessage } from "@/components/ui/data-load-error";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonRows } from "@/components/ui/skeleton";
import { MyPayrollProfileScreen } from "./my-payroll-profile";

/**
 * «Моя зарплата» of a teacher (TEACHER-PAYROLL step 1).  No `?month=` - the list: the card of the current month (the whole card opens it) and the past months; with `?month=` - the profile of that month
 * (the lessons, the groups, what did not get into the sum).  Light flat cards, sums on the right; no prices, no debts of students.
 */
export function MyPayrollView() {
  return (
    <Suspense fallback={<SkeletonRows count={3} label="Загружаем зарплату…" />}>
      <MyPayrollContent />
    </Suspense>
  );
}

function MyPayrollContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const today = useMemo(() => formatBusinessDate(), []);
  const requested = myMonthParam(searchParams?.get("month"), today);
  const [month, setMonth] = useState<string | null>(requested);
  useEffect(() => { setMonth(requested); }, [requested]);

  const open = (next: string | null) => {
    setMonth(next);
    router.push(next ? `?month=${next}` : "?", { scroll: false });
    if (typeof window !== "undefined") window.scrollTo?.({ top: 0 });
  };

  return (
    <div className="mx-auto w-full max-w-[720px]" data-testid="my-payroll">
      {month ? <MyPayrollProfileScreen key={month} month={month} onBack={() => open(null)} /> : <MonthList current={today.slice(0, 7)} onOpen={open} />}
    </div>
  );
}

/** `notConfigured`: the centre has not chosen what it pays for (409 `PAYROLL_BASIS_REQUIRED`) - the server's own words, for the teacher (frame N3): it is not a failure of the screen. */
type Loaded = { months: MyMonth[] } | { failed: string } | { notConfigured: string } | null;

function MonthList({ current, onOpen }: { current: string; onOpen: (month: string) => void }) {
  const [loaded, setLoaded] = useState<Loaded>(null);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    const mine = ++sequence.current;
    setLoaded(null);
    try {
      const months = await orgApi.getMyPayrollMonths();
      if (mine === sequence.current) setLoaded(months ? { months } : { failed: MY_PAYROLL_LOAD_FAILED });
    } catch (cause) {
      if (mine !== sequence.current) return;
      setLoaded(isBasisRequired(cause as { code?: string }) ? { notConfigured: (cause as Error).message || NOT_CONFIGURED_TEXT } : { failed: getDataLoadErrorMessage(cause) });
    }
  }, []);
  useEffect(() => { void load(); return () => { sequence.current += 1; }; }, [load]);

  const months = loaded && "months" in loaded ? loaded.months : [];
  const now = months.find((item) => item.month === current) ?? null;
  const past = months.filter((item) => item.month !== current);
  return (
    <div className="space-y-5">
      <h1 className="text-xl font-bold text-slate-900 md:text-2xl">{MY_PAYROLL_TITLE}</h1>
      {loaded === null ? (
        <SkeletonRows count={3} label="Загружаем зарплату…" testId="my-payroll-loading" />
      ) : "notConfigured" in loaded ? (
        <EmptyState icon={Banknote} title={loaded.notConfigured} testId="my-payroll-not-configured" />
      ) : "failed" in loaded ? (
        <DataLoadError title={MY_PAYROLL_LOAD_FAILED} message={loaded.failed} onRetry={() => void load()} />
      ) : isEmptyList(loaded.months) ? (
        <EmptyState icon={Banknote} title={MY_PAYROLL_EMPTY_TITLE} hint={MY_PAYROLL_EMPTY_HINT} testId="my-payroll-empty" />
      ) : (
        <>
          {now && <CurrentCard month={now} onOpen={() => onOpen(now.month)} />}
          {past.length > 0 && (
            <section aria-label={MY_PAYROLL_PAST} className="space-y-2">
              <h2 className="text-sm font-semibold text-slate-700">{MY_PAYROLL_PAST}</h2>
              <ul className="overflow-hidden rounded-card border border-slate-200 bg-white">
                {past.map((item) => <PastRow key={item.month} month={item} onOpen={() => onOpen(item.month)} />)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** A line of the card: the name on the left, the number on the right (a sum is one piece, never broken). */
function Line({ label, value, testId, strong = false }: { label: string; value: string; testId: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5" data-testid={testId}>
      <dt className="min-w-0 text-sm text-slate-600">{label}</dt>
      <dd className={`shrink-0 whitespace-nowrap text-right text-sm tabular-nums ${strong ? "font-semibold text-slate-900" : "text-slate-800"}`}>{value}</dd>
    </div>
  );
}

/** The card of the month that goes on: ONE button that opens its profile (the chevron says so); the sum «на сегодня» and the lessons in it - or the server's words when there is no sum. */
function CurrentCard({ month, onOpen }: { month: MyMonth; onOpen: () => void }) {
  const chip = profileChip(month);
  return (
    <button type="button" onClick={onOpen} data-testid="my-month-card" data-state={month.state} aria-label={`${month.title}: ${listLine(month)}`} className="block min-h-[56px] w-full rounded-card border border-slate-200 bg-white p-4 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none md:p-5">
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 text-base font-semibold text-slate-900" data-testid="my-month-title">{month.title}</span>
        <span className="flex shrink-0 items-center gap-2">
          {chip && <StatusChip tone={chip.tone} testId="my-month-chip">{chip.label}</StatusChip>}
          <ChevronRight className="h-4 w-4 text-slate-500" aria-hidden="true" />
        </span>
      </span>
      {month.total !== null ? (
        <dl className="mt-2 divide-y divide-slate-100">
          <Line label={month.preliminary ? `Начислено ${PRELIMINARY_NOW}` : "Начислено"} value={formatMoney(month.total)} testId="my-month-total" strong />
          <Line label="Уроков в зарплате" value={String(month.lessonsInPay ?? 0)} testId="my-month-lessons" />
        </dl>
      ) : (
        month.text && <span className="mt-3 block text-sm leading-5 text-slate-600" data-testid="my-month-text">{month.text}</span>
      )}
    </button>
  );
}

function PastRow({ month, onOpen }: { month: MyMonth; onOpen: () => void }) {
  const state = listState(month);
  return (
    <li className="border-b border-slate-100 last:border-b-0">
      <button type="button" onClick={onOpen} data-testid="my-month-row" aria-label={`${month.title}: ${listLine(month)}${state ? `, ${state}` : ""}`} className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-slate-900">{month.title}</span>
          <span className="block text-xs leading-5 text-slate-600">{listLine(month)}</span>
          {state && <span className="block text-xs leading-5 text-slate-600">{state}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
      </button>
    </li>
  );
}
