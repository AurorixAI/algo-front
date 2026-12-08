import { lessonStamp, type WaitingOwner } from "@/lib/my-payroll-profile";
import { pluralRu } from "@/lib/plural";

/** «ср 18.11 · 5А · 2 ученика»: the row of the server as it came; while it sends none, the date, the group and the number of students (no money anywhere). */
function rowText(item: WaitingOwner["items"][number]): string {
  if (item.text) return item.text;
  const stamp = lessonStamp(item.date, null).replace(/^(\S+), /, "$1 ");
  const students = item.students > 0 ? ` · ${item.students} ${pluralRu(item.students, "ученик", "ученика", "учеников")}` : "";
  return `${stamp}${item.group ? ` · ${item.group}` : ""}${students}`;
}

/**
 * LEDGER-FREEZE В (A7): «Ждут решения владельца · N» - the lessons of a new weekly lesson whose pay the owner has not decided yet (the unit is LESSONS; a lesson that waits is not in «Не вошли»).  The heading is the server's
 * `text`, the rows are the lessons with the number of students; the teacher decides nothing here - it is a quiet list, no sums, no buttons.
 */
export function MyPayrollWaitingOwner({ waiting }: { waiting: WaitingOwner | null }) {
  if (!waiting || waiting.items.length === 0) return null;
  return (
    <section aria-labelledby="my-waiting-owner-title" data-testid="my-waiting-owner" className="space-y-2">
      <h2 id="my-waiting-owner-title" className="text-base font-semibold text-slate-900">{waiting.text}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {waiting.items.map((item) => (
          <li key={`${item.date}|${item.group}|${item.students}`} data-testid="my-waiting-owner-row" className="px-4 py-3 text-sm tabular-nums text-slate-900 [overflow-wrap:anywhere]">{rowText(item)}</li>
        ))}
      </ul>
    </section>
  );
}
