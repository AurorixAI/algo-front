"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Wallet } from "lucide-react";
import { groupHref } from "@/lib/ia-links";
import { orgApi, type StudentProfile } from "@/lib/api";
import { utcNaiveToBusinessIsoDate } from "@/lib/business-time";
import { type MembershipPaymentRow } from "@/lib/payments";
import { usePaymentsSummary } from "@/lib/payments-summary";
import { createRequestSequence } from "@/lib/request-sequence";
import { MembershipPayments } from "@/components/payments/membership-payments";
import { useAuthStore } from "@/lib/store";
import { useToast } from "@/components/ui/toast";
import { studentArchiveAccess } from "@/lib/student-archive";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

interface StudentPaymentsBlockProps {
  profile: StudentProfile;
  /** `/owner/payments` or `/admin/payments`: where the receipt pages of this workspace live. */
  paymentsBasePath: string;
  /** `/owner/groups` or `/admin/groups`: where the price of a group is set. */
  groupsBasePath: string;
  /** A teacher never sees (and never requests) money. */
  isTeacher: boolean;
  /** Changes when the student joins or leaves a group, so the money is read again. */
  refreshKey: string;
  /** The rows on screen changed (a payment, a write-off...): the header of the card keeps its money chip in step. */
  onRowsChange?: (rows: MembershipPaymentRow[]) => void;
}

/**
 * «Оплаты» tab of the student card: for each group of the student the status with its one main button and the
 * price (of the group, or an individual one); the rest (individual price, histories, receipts, cheques) is in «⋯».  Rendered only for a role that
 * may see money and only while the server says so; nothing is requested otherwise.
 */
export function StudentPaymentsBlock({ profile, paymentsBasePath, groupsBasePath, isTeacher, refreshKey, onRowsChange }: StudentPaymentsBlockProps) {
  const studentId = profile.student.id;
  const studentName = profile.student.full_name;

  const isOwner = useAuthStore((state) => state.user?.org_role === "owner" || state.user?.role === "owner");
  const available = usePaymentsSummary((state) => state.available);
  const periodMode = usePaymentsSummary((state) => state.periodMode);
  const moneyEnabled = !isTeacher && available;
  // An archived student keeps his payment history, read-only: no «Внести оплату», no individual price, no «Исправить»
  // (the server refuses them); «Отменить» stays so that a mistaken payment can be cancelled.
  const access = studentArchiveAccess({ isTeacher, status: profile.student.status });
  const archived = access.showBanner;
  const readOnly = !access.paymentActions;

  const [rows, setRows] = useState<MembershipPaymentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const requests = useRef(createRequestSequence());
  const { showToast, toastNode } = useToast();

  const load = useCallback(() => {
    const token = requests.current.next();
    setError(null);
    orgApi.getStudentMemberships(studentId)
      .then((list) => { if (requests.current.isCurrent(token)) setRows(Array.isArray(list) ? list : []); })
      .catch((cause) => {
        if (requests.current.isCurrent(token)) setError(cause instanceof Error ? cause.message : "Не удалось загрузить оплаты");
      });
  }, [studentId]);

  // Money is requested only for a role that may see it.
  useEffect(() => {
    if (!moneyEnabled) { setRows(null); return; }
    load();
    return () => { requests.current.next(); };
  }, [moneyEnabled, load, refreshKey]);

  useEffect(() => { if (rows) onRowsChange?.(rows); }, [rows, onRowsChange]);

  // ALGO-101: the rows read again after «Оплата с» was changed (or the day changed meanwhile): the fresh row of one membership; the newest read wins
  const reloadRow = (membershipId: string) => async (): Promise<MembershipPaymentRow | null> => {
    const token = requests.current.next();
    const list = await orgApi.getStudentMemberships(studentId);
    const fresh = Array.isArray(list) ? list : [];
    if (requests.current.isCurrent(token)) setRows(fresh);
    return fresh.find((row) => row.membership_id === membershipId) ?? null;
  };

  const replaceRow = (next: MembershipPaymentRow) =>
    setRows((previous) => previous?.map((row) => (row.membership_id === next.membership_id ? next : row)) ?? previous);

  if (!moneyEnabled) return null;

  const active = [...(rows ?? [])].filter((row) => row.is_active && !readOnly).sort((a, b) => Number(b.is_primary) - Number(a.is_primary));
  // Closed memberships keep their payment history (all of them, for an archived student).
  const former = (rows ?? []).filter((row) => !row.is_active || readOnly);

  const card = (row: MembershipPaymentRow, muted: boolean) => (
    <li key={row.membership_id} className={`rounded-2xl border p-4 sm:p-5 ${muted ? "border-slate-100 bg-slate-50/60" : "border-slate-100 bg-slate-50"}`}>
      <MembershipPayments
        row={row}
        heading={(
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              {/* IA audit F29: the name of the group is a link to its page */}
              <Link href={groupHref(groupsBasePath, row.group_id)} data-testid="payments-group-link" className={`break-words font-bold hover:text-primary-700 hover:underline ${muted ? "text-sm text-slate-700" : "text-base text-slate-900"}`}>{row.group_name}</Link>
              {/* No class chip here: `class_level` of the row is the STUDENT's class (it is in the card header), next to a group
                  name it read as the group's class («Геометрия 9 · 8 класс»). */}
              {!muted && row.is_primary && active.length > 1 && (
                <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">основная</span>
              )}
            </div>
            {!muted && (
              <p className="text-sm text-slate-500">
                Преподаватель: <span className="font-medium text-slate-800">{row.teacher_name || "Не назначен"}</span>
              </p>
            )}
          </div>
        )}
        studentName={studentName}
        periodMode={periodMode}
        paymentsBasePath={paymentsBasePath}
        groupsBasePath={groupsBasePath}
        archived={archived}
        joinedAt={utcNaiveToBusinessIsoDate((profile.groups ?? []).find((group) => group.membership_id === row.membership_id)?.joined_at) || null}
        onRowChange={replaceRow}
        reloadRow={reloadRow(row.membership_id)}
        canOpenLink={isOwner}
        onNotify={showToast}
      />
    </li>
  );

  return (
    <div className="space-y-4 rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
      <h2 className="text-base font-semibold text-slate-800">Оплаты по группам</h2>
      {archived && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Ученик в архиве: история оплат и квитанций сохранена. Вносить, продлевать и исправлять оплату нельзя — только отменить ошибочную.
        </p>
      )}

      {error ? (
        <div role="alert" className="flex flex-col items-center gap-2 py-6 text-center">
          <AlertCircle className="h-6 w-6 text-rose-500" />
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <Button type="button" onClick={load} variant="secondary" size="md">Повторить</Button>
        </div>
      ) : rows === null ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
          Загружаем оплаты…
        </div>
      ) : active.length === 0 && former.length === 0 ? (
        <EmptyState variant="inline" icon={Wallet} title={archived ? "Оплат по прежним группам нет" : "Ученик не состоит в группах"} hint={archived ? "Оплаты появятся, если вернуть ученика в группу." : "Оплаты появятся после зачисления в группу."} />
      ) : (
        <>
          {active.length > 0 && <ul className="space-y-3">{active.map((row) => card(row, false))}</ul>}
          {former.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-500">Прежние группы</p>
              <ul className="space-y-3">{former.map((row) => card(row, true))}</ul>
            </div>
          )}
        </>
      )}

      {toastNode}
    </div>
  );
}
