import { tidyRuleText } from "@/lib/payroll-rule";

/** ALGO-64 (P6 / P6i): the quiet line under the field of the sum in the windows of the price - the server's sentence about the pay of the teacher (no sums in it); nothing without it. */
export function TeacherShareNote({ text, id }: { text: string | null; id: string }) {
  if (!text) return null;
  return <p id={id} data-testid="teacher-share-text" className="mt-1 text-xs text-slate-500 [overflow-wrap:anywhere]">{tidyRuleText(text)}</p>;
}
