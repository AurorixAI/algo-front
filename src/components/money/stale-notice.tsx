"use client";

import { Notice } from "@/components/ui/notice";
import { STALE_WINDOW_TEXT } from "@/lib/use-transfer-stale";

/** The calm sentence above the numbers of a window of money after a 409 `BALANCE_CHANGED`: the numbers below are the new ones, nothing was written.  `detail`: the sentence of the server («Пока окно было открыто, сумма к оплате изменилась: было …, сейчас … Проверьте и нажмите «Внести» ещё раз.»), as it came - ALGO-82 15.10: with it the notice shows ONLY the server's words (one remark, not two); without it - the general sentence of the other windows. */
export function StaleNotice({ detail }: { detail?: string | null }) {
  return (
    <Notice variant="info" compact testId="balance-stale">
      {detail ? <span className="block font-medium" data-testid="balance-stale-detail">{detail}</span> : STALE_WINDOW_TEXT}
    </Notice>
  );
}
