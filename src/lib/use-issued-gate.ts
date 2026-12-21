"use client";

import { useCallback, useEffect, useState } from "react";
import { confirmDebtsBody, conflictBlockOf, isIssuedNeedsRight, issuedOfAnswer, issuedUnreadableOfAnswer, labelWithDebt, type ConfirmDebt, type IssuedBlock } from "./issued-debt";

/**
 * LEDGER-FREEZE Б1: the ONE bookkeeping of the money handed out for a window that changes the past: the block of the dry run (`issued` of the answer), the FRESH block of a 409 (it replaces the first one; the window stays open),
 * the body part of the save (`confirmDebts`: the list the person saw) and the label of the button («… и подтвердить долг»).  `resetKey` changes -> the 409 block is forgotten.
 */
export function useIssuedGate(resetKey: string | null, answer: unknown, external: { block: IssuedBlock; message: string } | null = null, confirms = false): {
  issued: IssuedBlock | null;
  changedMessage: string | null;
  /** S-Y1: the server sent `issued` in a shape the screen cannot read: the block is not drawn, the words of `ISSUED_UNREADABLE_TEXT` stand in its place and the button of the window is OFF. */
  unreadable: boolean;
  body: { confirmDebts?: ConfirmDebt[] };
  /** a 409 with a block: true when it was one (the window shows the new list), false for any other failure */
  take: (cause: unknown) => boolean;
  label: (plain: string, base?: string, confirms?: boolean) => string;
} {
  const [fresh, setFresh] = useState<{ block: IssuedBlock; message: string } | null>(null);
  useEffect(() => { setFresh(null); }, [resetKey]);
  const shown = external ?? fresh;      // `external`: the window does not send the request itself - its page catches the 409 and hands the fresh block down
  const issued = shown?.block ?? issuedOfAnswer(answer);
  const take = useCallback((cause: unknown) => {
    const changed = conflictBlockOf(cause);
    if (changed) setFresh(changed);
    return changed !== null;
  }, []);
  const unreadable = shown === null && issued === null && issuedUnreadableOfAnswer(answer);
  return { issued, changedMessage: shown?.message || null, unreadable, body: confirmDebtsBody(issued), take, label: (plain, base, own) => labelWithDebt(plain, issued, base, own ?? confirms) };
}

/** «и подтвердить долг»: the label of the main button when the change leaves a debt (the person agrees by pressing it); the plain label otherwise. */
export function confirmDebtLabel(plain: string, issued: IssuedBlock | null): string {
  return labelWithDebt(plain, issued);
}

export { isIssuedNeedsRight };
