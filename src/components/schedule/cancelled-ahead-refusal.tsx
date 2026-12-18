"use client";

import { Button } from "@/components/ui/button";
import { formatDayMonthRu } from "@/lib/business-time";
import { cancelledAheadOf, type CancelledAhead } from "@/lib/cancelled-ahead";

export { cancelledAheadOf, type CancelledAhead };

/**
 * S-Y4 (MONEY-ISSUED Д-2б 2.10): the refusal `CENTRE_CANCELLED_AHEAD` of a change / a stop of a weekly lesson - the centre cancelled it «по вине центра» on a date from the chosen day and took the pay for it.  The words are the
 * server's, they stand at the field of the date («с какого дня») and the button beside them puts the day of the answer (`allowedFrom`) into the field - it writes nothing; the person then presses the action as usual.
 */
export function CancelledAheadRefusal({ refusal, onPick, testId = "schedule-ahead-refusal" }: { refusal: CancelledAhead; onPick: (day: string) => void; testId?: string }) {
  return (
    <div role="alert" data-testid={testId} className="mt-2 space-y-2 rounded-xl border border-warning-200 bg-warning-50 px-3 py-2.5 text-xs leading-relaxed text-warning-900">
      <p className="[overflow-wrap:anywhere]" data-testid={`${testId}-words`}>{refusal.message}</p>
      {refusal.allowedFrom && (
        <Button type="button" variant="secondary" size="sm" data-testid={`${testId}-pick`} onClick={() => onPick(refusal.allowedFrom as string)}>
          Поставить {formatDayMonthRu(refusal.allowedFrom)}
        </Button>
      )}
    </div>
  );
}
