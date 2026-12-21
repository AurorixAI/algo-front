"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Banknote } from "lucide-react";
import { orgApi } from "@/lib/api";
import { formatBusinessDate, formatDayMonthRu, formatUtcNaiveAsBusinessTime } from "@/lib/business-time";
import { canWriteAbout, placeRemarks, withSentRemark } from "@/lib/lesson-remarks-view";
import { formatMoney } from "@/lib/payments";
import { isBasisRequired } from "@/lib/payroll-basis";
import { monthHeading } from "@/lib/payroll";
import { MY_PAYROLL_LOAD_FAILED, MY_PAYROLL_NO_MONTH, MY_PAYROLL_TITLE, NOT_CONFIGURED_TEXT, PRELIMINARY_NOW } from "@/lib/my-payroll";
import { hasNothing, normalizeProfile, payoutWords, profileChip, summaryLine, type MyPayrollProfile } from "@/lib/my-payroll-profile";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { DataLoadError, getDataLoadErrorMessage } from "@/components/ui/data-load-error";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { SkeletonBlock, SkeletonRows } from "@/components/ui/skeleton";
import { MyPayrollGroups } from "./my-payroll-groups";
import { QuietCard } from "./my-payroll-quiet";
import { MyPayrollNotCounted, NOT_COUNTED_ID } from "./my-payroll-not-counted";
import { MyPayrollWaitingOwner } from "./my-payroll-waiting-owner";
import { MyPayrollRemarks, RemarkDialog, RemarkLink, type RemarkSent } from "./my-payroll-remarks";
import { moneyUnitTail } from "@/lib/money-format";

const ADVANCE_LINE = "Аванс прошлых месяцев";
/** The strip of a failed reload (LESSONS 215, the lead's decision 02.12): everything stays as it was - the sum too - and ONE calm line says since when. */
const refreshFailed = (since: string): string => `Не удалось обновить — показаны данные на ${since}.`;
const NO_PAYOUTS = "Выплат за этот месяц пока нет";

type Load =
  | { kind: "loading" }
  /** `loadedAt`: the minute (the clock of the centre, «12:40») of the last SUCCESSFUL load; `refreshError`: a reload over the data failed. */
  | { kind: "ready"; profile: MyPayrollProfile; refreshError: string | null; loadedAt: string }
  | { kind: "failed"; message: string }
  | { kind: "notConfigured"; message: string }
  | { kind: "noMonth" };

/** «Моя зарплата» of a teacher, ONE month: the sum, the lessons by groups, what did not get into the sum and why, the payouts.  Everything the screen says about money is the server's. */
export function MyPayrollProfileScreen({ month, onBack }: { month: string; onBack: () => void }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [retrying, setRetrying] = useState(false);
  /** The calm line after the window of a remark closed with no remark to show («Замечание отправлено», «по этому уроку уже отправлено»). */
  const [sentNote, setSentNote] = useState<string | null>(null);
  const sequence = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  /** `keep`: a reload over data on the screen - a failure leaves the data and adds the strip (LESSONS 215), it never replaces them with an error page. */
  const run = useCallback(async (keep: boolean) => {
    const mine = ++sequence.current;
    if (!keep) { setLoad({ kind: "loading" }); setSentNote(null); }
    const fail = (message: string) => setLoad((now) => (now.kind === "ready" ? { ...now, refreshError: message } : { kind: "failed", message }));
    try {
      const profile = normalizeProfile(await orgApi.getMyPayrollProfile(month));
      if (mine !== sequence.current) return;
      if (profile) setLoad({ kind: "ready", profile, refreshError: null, loadedAt: formatUtcNaiveAsBusinessTime(new Date().toISOString()) });
      else fail(MY_PAYROLL_LOAD_FAILED);
    } catch (cause) {
      if (mine !== sequence.current) return;
      if (isBasisRequired(cause as { code?: string })) setLoad({ kind: "notConfigured", message: (cause as Error).message || NOT_CONFIGURED_TEXT });
      else if ((cause as { status?: number })?.status === 422) setLoad({ kind: "noMonth" });
      else fail(getDataLoadErrorMessage(cause));
    } finally {
      if (mine === sequence.current) setRetrying(false);
    }
  }, [month]);

  useEffect(() => { void run(false); return () => { sequence.current += 1; }; }, [run]);
  // the teacher comes back to the tab after the centre decided something: the month is read again, quietly
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible" && loadRef.current.kind === "ready") void run(true); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [run]);

  /** The server took the remark: it stands on the screen AT ONCE (the strip of a failed reread must not hide a success, LESSONS 215), then the profile is read again, quietly. */
  const remarkSent = useCallback(({ remark, note }: RemarkSent) => {
    setSentNote(note);
    if (remark) setLoad((now) => (now.kind === "ready" ? { ...now, profile: withSentRemark(now.profile, remark) } : now));
    void run(true);
  }, [run]);

  const profile = load.kind === "ready" ? load.profile : null;
  const chip = profile && !hasNothing(profile) ? profileChip(profile) : null;   // a month with no lesson has no label
  const title = profile?.title ?? monthHeading(month);
  return (
    <div className="space-y-5" data-testid="my-profile" data-month={month}>
      <Button type="button" variant="ghost" size="md" icon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />} onClick={onBack} data-testid="my-profile-back" className="-ml-2">{MY_PAYROLL_TITLE}</Button>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-bold text-slate-900 md:text-2xl" data-testid="my-profile-title">{title}</h1>
        {chip && <StatusChip tone={chip.tone} testId="my-profile-chip">{chip.label}</StatusChip>}
      </div>
      {load.kind === "loading" ? (
        <div className="space-y-4" data-testid="my-profile-loading">
          <SkeletonBlock className="h-24 w-full" />
          <SkeletonRows count={3} label="Загружаем зарплату…" />
        </div>
      ) : load.kind === "notConfigured" ? (
        <EmptyState icon={Banknote} title={load.message} testId="my-payroll-not-configured" />
      ) : load.kind === "noMonth" ? (
        <DataLoadError compact title={MY_PAYROLL_NO_MONTH} message={null} />
      ) : load.kind === "failed" ? (
        <DataLoadError compact title={MY_PAYROLL_LOAD_FAILED} message={load.message} onRetry={() => void run(false)} />
      ) : (
        <>
          {load.refreshError !== null && (
            <Notice variant="info" compact testId="my-profile-refresh-error">
              <span className="flex flex-wrap items-center gap-x-3">
                <span>{refreshFailed(load.loadedAt)}</span>
                <button type="button" disabled={retrying} onClick={() => { setRetrying(true); void run(true); }} className="inline-flex min-h-10 items-center rounded-lg font-semibold text-info-900 underline underline-offset-2 hover:text-info-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:text-slate-500 disabled:no-underline md:min-h-0">{retrying ? "Обновляем…" : "Повторить"}</button>
              </span>
            </Notice>
          )}
          {sentNote !== null && <Notice variant="info" compact testId="my-remark-sent-note">{sentNote}</Notice>}
          <ProfileBody profile={load.profile} onRemarkSent={remarkSent} />
        </>
      )}
    </div>
  );
}

function ProfileBody({ profile, onRemarkSent }: { profile: MyPayrollProfile; onRemarkSent: (sent: RemarkSent) => void }) {
  const [tab, setTab] = useState<"lessons" | "payouts">("lessons");
  const [writing, setWriting] = useState(false);
  const notCounted = profile.notCounted ?? [];
  const placement = placeRemarks(profile);
  // step 2: the remarks are written about the current and the previous month; a month with no sum (no rate yet) and a month with no lessons have the link too («Урока нет в списке»)
  const today = formatBusinessDate();
  const tail = (
    <>
      <MyPayrollRemarks items={placement.all} />
      {canWriteAbout(profile.month, today) && <RemarkLink onOpen={() => setWriting(true)} />}
      {writing && <RemarkDialog profile={profile} onClose={() => setWriting(false)} onSent={onRemarkSent} />}
    </>
  );
  if (profile.total === null) {
    return (
      <>
        {profile.text && <QuietCard testId="my-profile-text">{profile.text}</QuietCard>}
        {profile.payouts.length > 0 && <Payouts profile={profile} heading />}
        {tail}
      </>
    );
  }
  if (hasNothing(profile)) return <><QuietCard testId="my-profile-empty">В этом месяце уроков не было</QuietCard>{tail}</>;
  return (
    <>
      <Summary profile={profile} />
      {(profile.groups.length > 0 || profile.payouts.length > 0) && (
        <div role="tablist" aria-label="Уроки и выплаты" className="inline-flex max-w-full gap-1 rounded-xl bg-slate-100 p-1">
          {([["lessons", "Уроки"], ["payouts", profile.payouts.length > 0 ? `Выплаты · ${profile.payouts.length}` : "Выплаты"]] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} data-testid={`my-tab-${key}`} className={`min-h-10 rounded-lg px-3.5 py-2 text-sm font-medium transition-all ${tab === key ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-800"}`}>
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === "payouts" ? (
        <Payouts profile={profile} />
      ) : (
        <>
          {profile.groups.length > 0 && <MyPayrollGroups groups={profile.groups} ruleText={profile.ruleText} remarks={placement.byLesson} />}
          <MyPayrollWaitingOwner waiting={profile.waitingOwner} />
          <MyPayrollNotCounted items={notCounted} remarks={placement.byLesson} />
          {tail}
        </>
      )}
    </>
  );
}

/** One tile of the summary: the name and the number (a sum is one piece, never broken); on a phone name and number stand in one row. */
function Tile({ label, value, testId, children }: { label: string; value: string; testId: string; children?: ReactNode }) {
  return (
    <div data-testid={testId}>
      <div className="flex items-baseline justify-between gap-4 md:block">
        <dt className="text-sm text-slate-600">{label}</dt>
        <dd className="whitespace-nowrap text-right text-sm font-semibold tabular-nums text-slate-900 md:mt-1 md:text-left md:text-2xl md:font-bold">{value}</dd>
      </div>
      {children}
    </div>
  );
}

function toNotCounted() {
  document.getElementById(NOT_COUNTED_ID)?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  document.getElementById("my-not-counted-title")?.focus({ preventScroll: true });
}

function Summary({ profile }: { profile: MyPayrollProfile }) {
  const saved = profile.state === "saved";
  const missed = profile.notCounted?.length ?? 0;
  const line = summaryLine(profile);
  const missedLink = missed > 0 ? (
    <div className="text-right md:text-left">
      <button type="button" onClick={toNotCounted} data-testid="my-profile-notcounted-link" className="inline-flex min-h-6 items-center text-xs text-slate-600 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 max-sm:min-h-10">не вошли {missed} ↓</button>
    </div>
  ) : null;
  const rest = profile.balance === null ? null : profile.balance < 0 ? { label: "Выплачено вперёд", value: -profile.balance } : { label: "Осталось получить", value: profile.balance };
  return (
    <section aria-label="Итого" data-testid="my-profile-summary" className="rounded-card border border-slate-200 bg-white p-4 md:p-5">
      <dl className={`grid gap-3 md:gap-6 ${saved ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <Tile label={profile.state === "going" ? `Начислено ${PRELIMINARY_NOW}` : "Начислено"} value={formatMoney(profile.total)} testId="my-profile-total" />
        {saved ? (
          <>
            {profile.paid !== null && <Tile label="Выплачено" value={formatMoney(profile.paid)} testId="my-profile-paid" />}
            {rest && <Tile label={rest.label} value={formatMoney(rest.value)} testId="my-profile-balance" />}
          </>
        ) : (
          <Tile label="Уроков в зарплате" value={profile.lessonsInPay === null ? "—" : String(profile.lessonsInPay)} testId="my-profile-lessons">{missedLink}</Tile>
        )}
      </dl>
      {saved && profile.advanceTaken !== null && profile.advanceTaken > 0 && (
        <p className="mt-3 flex items-baseline justify-between gap-4 text-sm text-slate-600" data-testid="my-profile-advance"><span>{ADVANCE_LINE}</span><span className="whitespace-nowrap tabular-nums text-slate-800">{`−${formatMoney(profile.advanceTaken)}`}</span></p>
      )}
      {saved && missedLink}
      {line && <p className="mt-4 border-t border-slate-100 pt-3 text-xs leading-5 text-slate-600" data-testid="my-profile-note">{line}</p>}
    </section>
  );
}

function Payouts({ profile, heading = false }: { profile: MyPayrollProfile; heading?: boolean }) {
  if (profile.payouts.length === 0) return <p className="text-sm text-slate-600" data-testid="my-payouts-empty">{NO_PAYOUTS}</p>;
  return (
    <section aria-label="Выплаты" data-testid="my-payouts" className="space-y-2">
      {heading && <h2 className="text-base font-semibold text-slate-900">Выплаты</h2>}
      <div className="overflow-hidden rounded-card border border-slate-200 bg-white">
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-x-3 border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600">
          <span>Дата</span><span>Способ</span><span className="text-right">Сумма, сум</span>
        </div>
        <ul className="divide-y divide-slate-100">
          {profile.payouts.map((payout, index) => (
            <li key={`${payout.date}|${index}`} data-testid="my-payout-row" className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-3 text-sm text-slate-900">
              <span className="tabular-nums">{formatDayMonthRu(payout.date)}</span>
              <span className="min-w-0 break-words">{payoutWords(payout.method)}</span>
              <span className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(payout.amount).replace(moneyUnitTail(" "), "")}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
