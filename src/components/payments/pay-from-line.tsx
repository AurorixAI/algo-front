"use client";

import { useState } from "react";
import { formatIsoDateLabel } from "@/lib/business-time";
import { payFromOf, type PayFromLine as PayFromData } from "@/lib/pay-from-edit";
import type { MembershipPaymentRow } from "@/lib/payments";
import type { StartDaySaved } from "@/components/money/start-day-window";
import { PayFromDialog } from "./pay-from-dialog";

/** «Оплата с 18.01.2027 · Изменить · исправил Валиев Р., 20.01» - the line under the price of a group in the card of a student (ALGO-101).  Nothing is drawn without the field `payFrom` (a role without the right to money, an old server). */
export function MembershipPayFromLine({ row, studentName, canOpenLink, editable, reload, onSaved }: {
  row: MembershipPaymentRow;
  studentName: string;
  canOpenLink: boolean;
  /** The stay is open and the student is not archived: «Изменить» may stand. */
  editable: boolean;
  /** The row of the card read again; the fresh row of this membership, `null` when it could not be read. */
  reload?: () => Promise<MembershipPaymentRow | null>;
  onSaved: (saved: StartDaySaved) => void;
}) {
  const line = payFromOf(row);
  const [open, setOpen] = useState(false);
  if (!line) return null;
  const read = async (): Promise<PayFromData | null> => payFromOf(await (reload?.() ?? Promise.resolve(null)));
  const canChange = line.canEdit && editable && Boolean(reload);
  return (
    <>
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm text-slate-600" data-testid="membership-pay-from">
        <span>
          Оплата с <span className="whitespace-nowrap font-semibold tabular-nums text-slate-900" data-testid="membership-pay-from-date">{formatIsoDateLabel(line.date, { day: "2-digit", month: "2-digit", year: "numeric" })}</span>
        </span>
        {canChange && (
          <button type="button" onClick={() => setOpen(true)} data-testid="membership-pay-from-edit" className="rounded text-xs font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 max-md:flex max-md:min-h-[44px] max-md:items-center">Изменить</button>
        )}
        {line.sourceText && <span className="text-xs text-slate-500 [overflow-wrap:anywhere]" data-testid="membership-pay-from-source">{line.sourceText}</span>}
        {line.setText && <span className="text-xs text-slate-500 [overflow-wrap:anywhere]" data-testid="membership-pay-from-set">{line.setText}</span>}
      </p>
      {canChange && (
        <PayFromDialog
          open={open}
          membershipId={row.membership_id}
          studentName={studentName}
          groupName={row.group_name}
          line={line}
          canOpenLink={canOpenLink}
          readBack={read}
          onClose={() => setOpen(false)}
          onSaved={onSaved}
          onChanged={read}
        />
      )}
    </>
  );
}
