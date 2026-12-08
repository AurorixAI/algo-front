import Link from "next/link";
import { Notice } from "@/components/ui/notice";

/**
 * LEDGER-FREEZE В: the sheet cannot be saved while a new weekly lesson waits for a decision (409 `SERIES_NOT_DECIDED`).  The sentence of the server («Сначала решите по новым урокам. Ждут решения: N» - the unit is lessons) stands over
 * the table in an amber notice, visible at once (220); the way is «Замены», where the card of the series is decided.
 */
export function SeriesNotDecidedNotice({ message, href = "/owner/substitutions" }: { message: string; href?: string }) {
  return (
    <Notice variant="warning" testId="series-not-decided" action={<Link href={href} data-testid="series-not-decided-link" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-warning-200 bg-white px-3 text-sm font-semibold text-warning-900 hover:bg-warning-50">Решить в «Заменах»</Link>}>{message}</Notice>
  );
}
