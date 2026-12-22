import { debtCell, ISSUED_UNREADABLE_TEXT, MONEY_BARE_TEXT, splitIssuedTitle, type IssuedBlock, type IssuedLine } from "@/lib/issued-debt";
import { formatDayMonthRu, holdDateRanges } from "@/lib/business-time";
import { Notice } from "@/components/ui/notice";
import { MONEY_DENIED_HINT, MONEY_DENIED_TITLE } from "@/lib/payments";
import { Disclosure } from "@/components/ui/disclosure";

const reasonOf = (line: IssuedLine): string => {
  if (line.reasonText) return line.reasonText;
  const day = formatDayMonthRu(line.date) || line.date;
  return line.fromGroup ? `${line.kindText} из «${line.fromGroup}» ${day}` : `${line.kindText} ${day}`;
};

/** S-Y2: the title of the server already names the money that went out («…: деньги уже возвращены (возврат 12.11)») - the reason line under it would say the same again. */
const titleNamesMoney = (title: string, line: IssuedLine): boolean => {
  const day = formatDayMonthRu(line.date);
  const squash = (text: string) => text.replace(/\s+/g, " ").toLowerCase();
  return Boolean(day && line.kindText) && squash(title).includes(squash(`${line.kindText} ${day}`));
};

/**
 * «Появится долг N сум» (LEDGER-FREEZE Э3; the block of DAYOFF-2А is the same component): the title (with the sum) and the reason of every row are the words of the server.
 * One student: the title and the reason under it (no name).  SEVERAL students (кадр B1 + the rule of the owner for lists): the title, the reason ONCE under it when it is the same for all (else the reason stands in the rows), and the
 * names with their sums folded in «Ученики ˅» - a name on the left (it wraps by words, never cut), «долг N сум» on the right in ONE line (it never moves under the name).  A refreshed list (a 409 «список изменился») says it in
 * `changedMessage` - the server's sentence, an amber strip INSIDE the block.  Old answers without `reasonText` keep the old row: the kind and the date of the money that was handed out («возврат 26.11»).
 */
export function IssuedDebtBlock({ block, changedMessage, studentKnown = false }: { block: IssuedBlock; changedMessage?: string | null; /** S-Z 2: the header of the window already names the (only) student - the block does not say the name again.  Default: it does (a window of a group, a lesson, the centre). */ studentKnown?: boolean }) {
  const several = block.students > 1;
  const single = !several && block.lines.length <= 1;
  const reasons = Array.from(new Set(block.lines.map(reasonOf)));
  const sharedReason = several && reasons.length === 1 ? reasons[0] : null;
  const reasonSaid = single && block.lines.length === 1 && titleNamesMoney(block.title, block.lines[0]);
  const title = splitIssuedTitle(block.title);
  const rows = (
    <ul className="space-y-2" data-testid="issued-debt-rows">
      {block.lines.map((line) => (
        <li key={line.outflowId || `${line.membershipId}|${line.kind}|${line.date}|${line.amount}`} data-testid="issued-debt-row">
          {(several || !single) && (
            <div className="flex items-baseline justify-between gap-x-3 text-sm tabular-nums">
              {several && <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" data-testid="issued-debt-name">{line.name}</span>}
              <span className="ml-auto shrink-0 whitespace-nowrap text-right font-semibold" data-testid="issued-debt-sum">{debtCell(line.debt)}</span>
            </div>
          )}
          {line.periodText && <p className="mt-0.5 text-xs text-warning-800 [overflow-wrap:anywhere]" data-testid="issued-debt-period">{holdDateRanges(line.periodText)}</p>}
          {sharedReason === null && !reasonSaid && <p className={`${several || !single ? "mt-0.5 border-l-2 border-warning-300 pl-2 " : ""}text-xs text-warning-800 [overflow-wrap:anywhere]`} data-testid="issued-debt-kind">{holdDateRanges(reasonOf(line))}</p>}
        </li>
      ))}
    </ul>
  );
  return (
    <section data-testid="issued-debt" aria-label={block.title} className="space-y-2.5 rounded-xl border border-warning-200 bg-warning-50 px-3.5 py-3 text-warning-900">
      {changedMessage && <p role="status" data-testid="issued-debt-changed" className="rounded-lg bg-warning-100 px-2.5 py-1.5 text-xs font-medium text-warning-900 [overflow-wrap:anywhere]">{changedMessage}</p>}
      <h3 className="text-sm font-semibold" data-testid="issued-debt-title">{holdDateRanges(title.head)}</h3>
      {!several && !studentKnown && block.lines.length > 0 && <p className="text-sm font-medium [overflow-wrap:anywhere]" data-testid="issued-debt-student">{block.lines[0].name}</p>}
      {title.rest && <p className="text-xs text-warning-800 [overflow-wrap:anywhere]" data-testid="issued-debt-title-rest">{holdDateRanges(title.rest)}</p>}
      {sharedReason !== null && <p className="text-xs text-warning-800 [overflow-wrap:anywhere]" data-testid="issued-debt-kind">{holdDateRanges(sharedReason)}</p>}
      {several ? <Disclosure label="Ученики" size="md" testId="issued-debt-students">{rows}</Disclosure> : rows}
    </section>
  );
}

/** The block, and (after a 409 «список изменился») the sentence of the server INSIDE it: the window shows the FRESH list and nothing is closed. */
export function IssuedDebtSection({ block, changedMessage, unreadable = false, studentKnown = false }: { block: IssuedBlock | null; changedMessage?: string | null; /** S-Z 2: see `IssuedDebtBlock`. */ studentKnown?: boolean; /** S-Y1: `issued` came in a shape that cannot be read - the words stand instead of the block (the window turns its button off). */ unreadable?: boolean }) {
  if (!block && unreadable) return <div data-testid="issued-debt-section"><Notice variant="warning" compact testId="issued-debt-unreadable">{ISSUED_UNREADABLE_TEXT}</Notice></div>;
  if (!block) return null;
  return (
    <div data-testid="issued-debt-section">
      <IssuedDebtBlock block={block} changedMessage={changedMessage} studentKnown={studentKnown} />
    </div>
  );
}

/** The refusal of a role without the money right: the sentence the server gave, amber, no sums; the action of the window stays off (the window decides that). */
export function IssuedRefusal({ message, verbatim = false }: { message: string; /** The window prints the words of the server as they came (the pause window: the refusal is about THIS action, the screen does not replace it with the words of the card). */ verbatim?: boolean }) {
  // the bare 403 (the code `MONEY_ACCESS_DENIED`; `refusalWords` hands it over as OUR constant, UZ-С4) does not say who decides: it is replaced by the words of the card «Оплаты вам недоступны» (`MoneyAccessDenied`: what is closed and who opens it); a sentence of the server with a code of its own stays
  const bare = !verbatim && message === MONEY_BARE_TEXT;
  return <Notice variant="warning" compact testId="issued-refusal">{bare ? `${MONEY_DENIED_TITLE} ${MONEY_DENIED_HINT}` : message}</Notice>;
}
