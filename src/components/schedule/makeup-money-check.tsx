"use client";

import { useEffect, useRef } from "react";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { PROBE_FAILED_TEXT } from "@/lib/money-effects";
import type { useMakeupCheck } from "@/lib/use-makeup-check";

/**
 * S-Y3 (MONEY-ISSUED Д-2б 2.7): what the dry run of a MAKE-UP says, in the window that adds the lesson (the group's «Добавить занятие» and the teacher's schedule): the grey bars while it is counted, the block
 * «Появится долг» (the button then says «Добавить и подтвердить долг»), the sentence of a role without the money right (no sums, the button is off), or «Не удалось проверить расчёт» with «Повторить».  Nothing at all for an
 * additional lesson (no probe) and when the make-up leaves no debt.
 */
export function MakeupMoneyCheck({ check }: { check: ReturnType<typeof useMakeupCheck> }) {
  const box = useRef<HTMLDivElement | null>(null);
  const speaks = check.needsRight !== null || check.failed || check.gate.issued !== null || check.gate.unreadable;
  // the outcome stands where the person looks (LESSONS 220): the form is long, the block comes under its last field - the window scrolls to it the moment it appears (the same as the plaque of an error of this window)
  useEffect(() => { if (speaks) box.current?.scrollIntoView({ block: "nearest" }); }, [speaks, check.gate.issued, check.gate.changedMessage]);
  if (!check.asking) return null;
  return (
    <div ref={box} data-testid="makeup-money-check" className="space-y-2">
      {check.needsRight !== null ? <IssuedRefusal message={check.needsRight} /> : (
        <>
          <MoneyEffectsBlock preview={check.preview} onRetry={check.retry} failedText={PROBE_FAILED_TEXT} bare />
          <IssuedDebtSection block={check.gate.issued} changedMessage={check.gate.changedMessage} unreadable={check.gate.unreadable} />
        </>
      )}
    </div>
  );
}
