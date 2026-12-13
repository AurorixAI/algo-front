"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SERVER_BUSY_LINE } from "@/lib/payments-busy";

/** ALGO-79 10.4: the ONE line after the second «server is busy» of a read; the numbers and rows of the screen stay where they are. */
export function ServerBusyNotice({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <Notice
      variant="warning"
      testId="server-busy"
      className={className}
      action={<Button type="button" variant="secondary" size="md" onClick={onRetry}>Повторить</Button>}
    >
      {SERVER_BUSY_LINE}
    </Notice>
  );
}
