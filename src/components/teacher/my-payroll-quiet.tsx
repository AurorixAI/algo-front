import type { ReactNode } from "react";

/**
 * «Nothing to count» of a month, ONE look for all of its states (no lessons, no rate, before the accounting, «не сохранена» with no sum): an ordinary card with the phrase in secondary text -
 * not a dashed frame, not bold, not centred.  The words are the server's (or, for «no lessons», the screen's own one line).
 */
export function QuietCard({ testId, children }: { testId: string; children: ReactNode }) {
  return <p className="rounded-card border border-slate-200 bg-white p-4 text-sm leading-5 text-slate-600 md:p-5" data-testid={testId}>{children}</p>;
}
