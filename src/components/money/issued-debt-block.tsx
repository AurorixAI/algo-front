import { debtCell, type IssuedBlock } from "@/lib/issued-debt";
import { formatDayMonthRu } from "@/lib/business-time";
import { Notice } from "@/components/ui/notice";

/**
 * «Появится долг N сум» (LEDGER-FREEZE Э3; the block of DAYOFF-2А is the same component): the title (with the sum) and the reason of every row are the words of the server.  A row is the reason, quiet; the NAME of the student only when
 * there are several students (it wraps by words, never cut), «долг N сум» on the right only when there is more than one row to tell apart (on a phone, when the name needs the width, the sum goes under it at the right).
 * Old answers without `reasonText` keep the old row: the kind and the date of the money that was handed out («возврат 26.11»).  Amber: a decision is needed (the button names the outcome).
 */
export function IssuedDebtBlock({ block }: { block: IssuedBlock }) {
  const several = block.students > 1;
  const single = !several && block.lines.length <= 1;
  return (
    <section data-testid="issued-debt" aria-label={block.title} className="space-y-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-warning-900">
      <h3 className="text-sm font-semibold" data-testid="issued-debt-title">{block.title}</h3>
      <ul className="space-y-2" data-testid="issued-debt-rows">
        {block.lines.map((line) => {
          const reason = line.reasonText || `${line.kindText}${line.fromGroup ? ` из «${line.fromGroup}»` : ""} ${(formatDayMonthRu(line.date) || line.date)}`;
          return (
            <li key={line.outflowId || `${line.membershipId}|${line.kind}|${line.date}|${line.amount}`} data-testid="issued-debt-row">
              {(several || !single) && (
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm tabular-nums">
                  {several && <span className="min-w-0 flex-1 basis-[11rem] [overflow-wrap:anywhere]" data-testid="issued-debt-name">{line.name}</span>}
                  <span className="ml-auto shrink-0 whitespace-nowrap text-right font-semibold" data-testid="issued-debt-sum">{debtCell(line.debt)}</span>
                </div>
              )}
              <p className={`${several || !single ? "mt-0.5 border-l-2 border-warning-300 pl-2 " : ""}text-xs text-warning-800 [overflow-wrap:anywhere]`} data-testid="issued-debt-kind">{reason}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The block, and (after a 409 «список изменился») the sentence of the server over it: the window shows the FRESH list and nothing is closed. */
export function IssuedDebtSection({ block, changedMessage }: { block: IssuedBlock | null; changedMessage?: string | null }) {
  if (!block) return null;
  return (
    <div className="space-y-2" data-testid="issued-debt-section">
      {changedMessage && <p role="status" data-testid="issued-debt-changed" className="text-xs font-medium text-warning-900">{changedMessage}</p>}
      <IssuedDebtBlock block={block} />
    </div>
  );
}

/** The refusal of a role without the money right: the sentence the server gave, amber, no sums; the action of the window stays off (the window decides that). */
export function IssuedRefusal({ message }: { message: string }) {
  return <Notice variant="warning" compact testId="issued-refusal">{message}</Notice>;
}
