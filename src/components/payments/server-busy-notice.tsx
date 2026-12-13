"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SERVER_BUSY_LINE } from "@/lib/payments-busy";

/**
 * ALGO-79 10.4 / 12.1: the ONE line after the third «server is busy» of a read; the numbers and rows of the screen stay where they are.
 * `text` / `actionLabel`: the screen's words (after its own write: «Оплата внесена. Список пока не обновился — сервер занят» · «Обновить список»); without them the plain line and «Повторить».
 */
export function ServerBusyNotice({ onRetry, className, text = SERVER_BUSY_LINE, actionLabel = "Повторить" }: { onRetry: () => void; className?: string; text?: string; actionLabel?: string }) {
  return (
    <Notice
      variant="warning"
      testId="server-busy"
      className={className}
      action={<Button type="button" variant="secondary" size="md" onClick={onRetry}>{actionLabel}</Button>}
    >
      {text}
    </Notice>
  );
}
