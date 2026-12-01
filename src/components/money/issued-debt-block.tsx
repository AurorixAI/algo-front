import { debtCell, type IssuedBlock } from "@/lib/issued-debt";
import { formatDayMonthRu } from "@/lib/business-time";

/**
 * DAYOFF-2А Э2 (maket К19, К20, К25): «Из этого перерасчёта уже выдано — возникнет долг».  The title and the words of every row are the server's; a row is the name of the student (it wraps by words, never cut),
 * under it, quiet, the kind and the date of the money that was handed out («возврат 26.11», «перевод в «Г2» 26.11»), on the right «долг N сум» on ONE line (on a phone, when the name needs the width, the sum goes under it at the right).  Amber: a decision is needed (the button names the outcome).
 */
export function IssuedDebtBlock({ block }: { block: IssuedBlock }) {
  return (
    <section data-testid="issued-debt" aria-label={block.title} className="space-y-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-warning-900">
      <h3 className="text-xs font-semibold" data-testid="issued-debt-title">{block.title}</h3>
      <ul className="space-y-2" data-testid="issued-debt-rows">
        {block.lines.map((line) => (
          <li key={line.outflowId || `${line.membershipId}|${line.kind}|${line.date}|${line.amount}`} data-testid="issued-debt-row">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm tabular-nums">
              <span className="min-w-0 flex-1 basis-[11rem] [overflow-wrap:anywhere]" data-testid="issued-debt-name">{line.name}</span>
              <span className="ml-auto shrink-0 whitespace-nowrap text-right font-semibold" data-testid="issued-debt-sum">{debtCell(line.debt)}</span>
            </div>
            <p className="mt-0.5 border-l-2 border-warning-300 pl-2 text-xs text-warning-800 [overflow-wrap:anywhere]" data-testid="issued-debt-kind">{`${line.kindText}${line.fromGroup ? ` из «${line.fromGroup}»` : ""} ${(formatDayMonthRu(line.date) || line.date)}`}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
