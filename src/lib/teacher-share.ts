"use client";

import { useEffect, useRef, useState } from "react";

/**
 * ALGO-64 (Э5): the ONE sentence of the windows of the price - what the pay of the teacher does with this price (`teacher_share.text` of the answers of `PUT …/price-override` and `PUT …/groups/{id}/price`, the dry run included).  The server words it and it has no sums (LESSONS 151); the screen prints it under the field of the sum.  null: the server did not say (an older server, a role with no right).
 */
export function teacherShareTextOf(answer: unknown): string | null {
  const raw = answer as { teacher_share?: { text?: unknown } | null } | null | undefined;
  const text = typeof raw?.teacher_share?.text === "string" ? raw.teacher_share.text : "";
  return text.trim() === "" ? null : text.trim();
}

/**
 * The sentence of the answer that is on screen; while a new answer is awaited (the person changed the day «Действует с», the window asks again) the LAST sentence stays, so the window does not jump - it is replaced the moment the
 * new one comes (or dropped when the new answer has none).  Forgotten when the window closes.  `answer`: the answer of the dry run that belongs to the form as it stands now, null while it is awaited.
 */
export function useKeptTeacherShare(open: boolean, answer: unknown, waiting: boolean): string | null {
  const [kept, setKept] = useState<string | null>(null);
  const latest = useRef(kept);
  latest.current = kept;
  const fresh = teacherShareTextOf(answer);
  useEffect(() => {
    if (!open) { setKept(null); return; }
    if (waiting) return;
    if (answer !== null && answer !== undefined) setKept(fresh);
  }, [open, answer, fresh, waiting]);
  return open ? (waiting || answer === null || answer === undefined ? kept : fresh) : null;
}
