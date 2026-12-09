"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { orgApi } from "@/lib/api";
import { basesOfPayments, studentHref } from "@/lib/ia-links";
import {
  DECISION_KINDS, DEBT_ROW_KINDS, LEDGER_FREEZE_KINDS, DECISIONS_EMPTY_TEXT, DECISIONS_FILTERED_EMPTY_TEXT, DECISIONS_PAGE_SIZE, decisionAmountText, decisionDebtText, decisionKindLabel, decisionsSinceText, decisionSummary, decisionPaidOn, decisionCarriedPayFrom, decisionRestoredText, decisionTone, decisionWhen,
  type DecisionRow, type DecisionsPage,
} from "@/lib/payments-decisions";
import { incomeErrorText, type JournalAuthor, type Period } from "@/lib/payments-income-v2";
import { createRequestSequence } from "@/lib/request-sequence";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/chip";
import { EmptyState } from "@/components/ui/empty-state";
import { DataCell, DataRow, DataTable, type DataColumn } from "@/components/ui/data-table";
import { Words } from "@/components/ui/words";
import { tidyMoneyText } from "@/lib/money-format";
import { Select } from "@/components/ui/select";
import { SkeletonRows } from "@/components/ui/skeleton";
import { IncomeError } from "./income-parts";

/** The columns: when, what, whom - text (left); the sum and the debt - money (RIGHT, ONE width for the whole column = the longest value of the page, not less than 7 / 8 rem: the free width goes to the text column;  the gap between columns is at least 24 px; an empty cell stays EMPTY - no dash in this table); who decided - text; the arrow shows that the row opens. */
const DECISION_COLUMNS: DataColumn[] = [
  { key: "when", header: "Когда", width: "max-content" },
  { key: "kind", header: "Что", width: "max-content" },
  { key: "who", header: "Ученик · группа", width: "minmax(10rem,1fr)" },
  { key: "amount", header: "Сумма", align: "end", width: "minmax(7rem,max-content)", cardLabel: "Сумма" },
  { key: "debt", header: "Долг", align: "end", width: "minmax(8rem,max-content)", cardLabel: "Долг" },
  { key: "actor", header: "Кто", width: "max-content", cardLabel: "Кто", priority: "low" },
  { key: "open", header: "", align: "end", width: "max-content" },
];

/**
 * «Решения» of «Поступлений» (Money-1 V2): who cancelled or corrected a payment, forgave a debt or gave an advance back - one line each: when · what · whom · the sum · the debt before → after · who.
 * The reason and the receipt are INSIDE the row (it opens); nothing is cut silently - the full text is in the opened row.  The period is the page's; the filters are «Вид» and «Кто».
 */
export function IncomeDecisions({ period, authors, paymentsBase, studentProfileBasePath }: { period: Period; authors: JournalAuthor[]; paymentsBase: string; studentProfileBasePath: string }) {
  const [kind, setKind] = useState("");
  const [actor, setActor] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DecisionsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ text: string; denied: boolean } | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const requests = useRef(createRequestSequence());

  // another period is another set: the narrowing and the page start again
  useEffect(() => { setPage(1); setOpened(null); }, [period.from, period.to]);

  const load = useCallback(async () => {
    const token = requests.current.next();
    setLoading(true);
    setError(null);
    try {
      const answer = await orgApi.getPaymentDecisions({ from: period.from, to: period.to, kind, actor, page, size: DECISIONS_PAGE_SIZE });
      if (!requests.current.isCurrent(token)) return;
      setData(answer);
    } catch (cause) {
      if (!requests.current.isCurrent(token)) return;
      setData(null);
      setError(incomeErrorText(cause));
    } finally {
      if (requests.current.isCurrent(token)) setLoading(false);
    }
  }, [period.from, period.to, kind, actor, page]);

  useEffect(() => {
    void load();
    return () => { requests.current.next(); };
  }, [load]);

  const narrowed = kind !== "" || actor !== "";
  const since = decisionsSinceText(data?.since);
  const bases = basesOfPayments(paymentsBase);

  return (
    <section aria-label="Денежные решения" className="space-y-3" data-testid="income-decisions">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <Select
          ariaLabel="Вид решения"
          testId="decisions-kind"
          value={kind}
          onChange={(event) => { setKind(event.target.value); setPage(1); }}
          options={DECISION_KINDS}
          className="w-full sm:w-auto sm:min-w-[14rem]"
          buttonClassName="h-10 bg-white px-3.5 py-0 font-medium text-slate-700 shadow-none hover:bg-slate-50"
        />
        {authors.length > 1 && (
          <Select
            ariaLabel="Кто принял решение"
            testId="decisions-actor"
            value={actor}
            onChange={(event) => { setActor(event.target.value); setPage(1); }}
            options={[{ value: "", label: "Кто: все" }, ...authors.map((author) => ({ value: author.user_id, label: author.name || "Без имени" }))]}
            className="w-full sm:w-auto sm:min-w-[14rem]"
            buttonClassName="h-10 bg-white px-3.5 py-0 font-medium text-slate-700 shadow-none hover:bg-slate-50"
          />
        )}
        {since && <p className="text-sm text-slate-600 sm:ml-auto" data-testid="decisions-since">{since}</p>}
      </div>

      <div className={`transition-opacity ${loading && data ? "opacity-60" : ""}`} aria-busy={loading}>
        {error ? (
          <IncomeError message={error.text} denied={error.denied} onRetry={error.denied ? undefined : () => void load()} />
        ) : !data ? (
          <SkeletonRows count={5} label="Загружаем решения…" testId="decisions-skeleton" />
        ) : data.rows.length === 0 ? (
          <EmptyState
            testId="decisions-empty"
            variant={narrowed ? "filtered" : "card"}
            title={narrowed ? DECISIONS_FILTERED_EMPTY_TEXT : DECISIONS_EMPTY_TEXT}
            action={narrowed ? <Button variant="secondary" size="sm" onClick={() => { setKind(""); setActor(""); setPage(1); }}>Сбросить</Button> : undefined}
          />
        ) : (
          <DataTable columns={DECISION_COLUMNS} minWidth={880} lowBelow={1100} testId="decisions-list">
            {data.rows.map((row) => (
              <DecisionLine key={row.id} row={row} open={opened === row.id} onToggle={() => setOpened(opened === row.id ? null : row.id)} studentLink={row.student_id ? studentHref(bases.students || studentProfileBasePath, row.student_id, "payments") : null} />
            ))}
          </DataTable>
        )}
      </div>

      {data && data.rows.length > 0 && (
        <nav aria-label="Страницы решений" className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500" data-testid="decisions-paging">
          <span>Решений: {data.total}</span>
          {data.pages > 1 && (
            <span className="inline-flex items-center gap-1">
              <Button type="button" onClick={() => setPage(page - 1)} disabled={page <= 1 || loading} aria-label="Предыдущая страница" variant="secondary" size="icon"><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
              <span className="min-w-[5.5rem] text-center tabular-nums">{data.page} из {data.pages}</span>
              <Button type="button" onClick={() => setPage(page + 1)} disabled={page >= data.pages || loading} aria-label="Следующая страница" variant="secondary" size="icon"><ChevronRight className="h-4 w-4" aria-hidden /></Button>
            </span>
          )}
        </nav>
      )}
    </section>
  );
}

function DecisionLine({ row, open, onToggle, studentLink }: { row: DecisionRow; open: boolean; onToggle: () => void; studentLink: string | null }) {
  const debt = decisionDebtText(row);
  const summary = decisionSummary(row);
  // a phone card shows a cell only when it has a value (no «Сумма —»); the table keeps every column
  const hideEmpty = (empty: boolean) => (empty ? "dt-card-hidden" : undefined);
  const debtRow = DEBT_ROW_KINDS.has(row.kind);
  // the quiet line of a row of the new kinds already says WHO decided / marked («решил: Рустам Каримов»): a second «Кто» (the table column and the line of the phone card) would name another person for the same fact
  const subSaysWho = LEDGER_FREEZE_KINDS.has(row.kind) && Boolean(row.sub);
  const noActor = !row.actor_name || debtRow || subSaysWho;
  const noAmount = debtRow || (row.amount === 0 && row.new_amount === null);
  // кадр B4: the line of a row of the new kinds is ONE line «Ученик · группа — » + the `line` of the server; an older server without `line` keeps the sentence under the name
  const inlineLine = LEDGER_FREEZE_KINDS.has(row.kind) && row.line ? tidyMoneyText(row.line) : null;
  return (
    <DataRow
      testId="decision-row"
      onActivate={onToggle}
      expanded={open}
      detail={open && (
        <div className="dt-detail dec-detail space-y-1 border-t border-slate-100 bg-slate-50 px-4 py-3 text-sm text-slate-700" data-testid="decision-details">
          {summary && <p className="break-words font-medium text-slate-900" data-testid="decision-summary-full">{tidyMoneyText(summary)}</p>}
          {row.text && <p className="break-words font-medium text-slate-900" data-testid="decision-text">{tidyMoneyText(row.text)}</p>}
          {row.group_name && summary === null && <p data-testid="decision-group-full">Группа: <span className="break-words font-medium text-slate-900">{row.group_name}</span></p>}
          {row.actor_name && !subSaysWho && <p className="dec-who" data-testid="decision-actor-detail">Решение принял(а): <span className="font-medium text-slate-900">{row.actor_name}</span></p>}
          <p>Причина: <span className="break-words font-medium text-slate-900">{row.reason ?? "не указана"}</span></p>
          {row.consequence && <p className="break-words" data-testid="decision-consequence">{row.consequence}</p>}
          {decisionRestoredText(row) && <p className="break-words" data-testid="decision-restored">{decisionRestoredText(row)}</p>}
          {decisionCarriedPayFrom(row) && <p className="break-words" data-testid="decision-carried">{decisionCarriedPayFrom(row)}</p>}
          {row.receipt_no !== null && <p>Квитанция № {row.receipt_no}</p>}
          {studentLink && <Link href={studentLink} className="inline-flex min-h-10 items-center font-medium text-primary-700 hover:underline">Оплаты ученика</Link>}
        </div>
      )}
    >
      <DataCell col="when"><span className="text-sm tabular-nums text-slate-500" data-testid="decision-when">{decisionWhen(row.at)}</span>
        {decisionPaidOn(row) && <span className="ml-1.5 whitespace-nowrap text-xs text-slate-500 sm:ml-0 sm:block" data-testid="decision-paid-on">{decisionPaidOn(row)}</span>}</DataCell>
      <DataCell col="kind"><StatusChip tone={decisionTone(row.kind)} bleed className="!whitespace-normal" testId="decision-kind">{decisionKindLabel(row)}</StatusChip></DataCell>
      <DataCell col="who">
        {/* the dot between the student and the group is the START of the second piece: a container that clips (overflow-hidden) with a negative margin hides it when the group has moved to the next line - no dot at the end of a line, none at the start (pack 5 п.3) */}
        <span className="block overflow-hidden text-sm font-medium text-slate-900" data-testid="decision-who">
          <span className="-ml-3 flex flex-wrap items-baseline" data-testid="decision-who-flow">
            {row.student_name ? <span className="min-w-0 pl-3" data-testid="decision-student"><Words text={row.student_name} /></span> : null}
            {row.group_name && summary === null && (
              <span className="relative min-w-0 max-w-full pl-3" data-testid="decision-group-item">
                {row.student_name ? <span aria-hidden className="absolute left-0 top-0 whitespace-pre" data-testid="decision-dot"> · </span> : null}
                <span data-testid="decision-group" className="block truncate" title={row.group_name}><Words text={row.group_name} /></span>
              </span>
            )}
          </span>
        </span>
        {inlineLine && <span className="mt-0.5 block text-sm text-slate-700 [overflow-wrap:anywhere]" data-testid="decision-line">{inlineLine}</span>}
        {/* Money-2 А8: a transfer / a restoration / an undone leaving / a moved pause: ONE short line from the structure of the row; the whole sentence of the server is in the opened row */}
        {/* a debt row without `line` has no tail («Ученик · группа» alone): its `text` is the whole sentence WITH the sum (for the hint and the exports), the sum is in the column «Долг»; the decision of a series has no `line` - its `text` is the line */}
        {row.kind === "series_decided" && row.text && <span className="mt-0.5 block text-sm text-slate-700 [overflow-wrap:anywhere]" data-testid="decision-line">{tidyMoneyText(row.text)}</span>}
        {summary && <span className="mt-0.5 block truncate text-sm text-slate-700" data-testid="decision-line" title={tidyMoneyText(summary)}>{tidyMoneyText(summary)}</span>}
        {/* LEDGER-FREEZE: the quiet line of the row in the server's words («отметка: Рахимова Д. · уход 21.11»); printed as it came */}
        {row.sub && <span className="mt-0.5 block text-xs text-slate-500 [overflow-wrap:anywhere]" data-testid="decision-sub">{tidyMoneyText(row.sub)}</span>}
        {/* PAY-TAILS Б11.21 п.1: a forgiveness used only in part says it quietly, the words are the server's */}
        {row.used_text && <span className="mt-0.5 block text-xs text-slate-500 [overflow-wrap:anywhere]" data-testid="decision-used">{tidyMoneyText(row.used_text)}</span>}
      </DataCell>
      <DataCell col="amount" className={hideEmpty(noAmount)}><span className="whitespace-nowrap text-sm font-medium text-slate-800" data-testid="decision-amount">{noAmount ? null : decisionAmountText(row)}</span></DataCell>
      <DataCell col="debt" className={hideEmpty(debt === "—")}><span className="whitespace-nowrap text-sm text-slate-600" data-testid="decision-debt">{debt === "—" ? null : debt}</span></DataCell>
      <DataCell col="actor" className={hideEmpty(noActor)}><span className="text-sm text-slate-600">{noActor || !row.actor_name ? null : <Words text={row.actor_name} />}</span></DataCell>
      <DataCell col="open"><ChevronDown aria-hidden className={`h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} /></DataCell>
    </DataRow>
  );
}
