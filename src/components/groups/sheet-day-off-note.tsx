"use client";

import Link from "next/link";
import { DAY_OFF_LINK_LABEL, DAY_OFF_RETURN_HOW, daysOffPathFor } from "@/lib/payf";
import { useAuthStore } from "@/lib/store";

/**
 * DAYOFF-2А Э3 (К21): the sheet of a lesson cancelled by a LIVE day off.  The first line names the day off (the server's `cancellationDayOffs`); a lesson to come also says how it comes back («отмените выходной») with the link to the days off -
 * both only for the money right (a role without it reads the first line alone); a lesson that has begun has «Вернуть на отметку» among the actions of the sheet instead.
 */
export function SheetDayOffNote({ name, started, moneyRight }: { name: string | null; started: boolean; moneyRight: boolean }) {
  const user = useAuthStore((state) => state.user);
  const how = !started && moneyRight;
  return (
    <div data-testid="sheet-day-off" className="space-y-3">
      <div className="space-y-0.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 [overflow-wrap:anywhere]">
        <p data-testid="sheet-day-off-line">{name ? `Отменён выходным «${name}»` : "Отменён выходным"}</p>
        {how && <p data-testid="sheet-day-off-how">{DAY_OFF_RETURN_HOW}</p>}
      </div>
      {how && <Link href={daysOffPathFor(user)} data-testid="sheet-day-off-link" className="inline-block rounded-sm text-sm font-semibold text-primary-700 hover:underline">{DAY_OFF_LINK_LABEL}</Link>}
    </div>
  );
}
