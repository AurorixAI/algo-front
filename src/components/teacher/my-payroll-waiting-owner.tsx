import { lessonStamp, type WaitingOwner } from "@/lib/my-payroll-profile";

/** «ср, 18.11»: the day of the lesson as the server's date (кадр A7: the row is the date and the group, nothing else - no number of students, no money). */
const dayOf = (date: string): string => lessonStamp(date, null);

/**
 * LEDGER-FREEZE В (A7): «Ждут решения владельца · N» - the lessons of a new weekly lesson whose pay the owner has not decided yet (the unit is LESSONS; a lesson that waits is not in «Не вошли»).  The heading is the server's
 * `text`, the rows are the lessons: the date and, under it, the group (кадр A7; the number of students is not printed); the teacher decides nothing here - it is a quiet list, no sums, no buttons.
 */
export function MyPayrollWaitingOwner({ waiting }: { waiting: WaitingOwner | null }) {
  if (!waiting || waiting.items.length === 0) return null;
  return (
    <section aria-labelledby="my-waiting-owner-title" data-testid="my-waiting-owner" className="space-y-2">
      <h2 id="my-waiting-owner-title" className="text-base font-semibold text-slate-900">{waiting.text}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {waiting.items.map((item, index) => (
          <li key={`${item.date}|${item.group}|${index}`} data-testid="my-waiting-owner-row" className="px-4 py-3 [overflow-wrap:anywhere]">
            <p className="text-sm tabular-nums text-slate-900">{dayOf(item.date)}</p>
            {item.group && <p className="text-xs text-slate-600">{item.group}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
