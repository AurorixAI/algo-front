"use client";

import { useEffect, useRef, useState } from "react";
import { createRequestSequence } from "./request-sequence";
import { probeWeeklyLessons, type WeeklyDraft, type WeeklyProbeResult } from "./weekly-lessons";
import type { WeeklySlot } from "./lesson-slot-form";

type Draft = Omit<WeeklyDraft, "startTime" | "endTime" | "validFrom">;

/**
 * LEDGER-FREEZE В: the probes of ALL the chosen weekdays (`probeWeeklyLessons`: the server writes nothing and answers the block of the new lessons), asked once the form stands still (400 ms) - the one place for the window of the
 * owner / administrator (`AddLessonDialog`) and the window of the teacher.  `key` is the JSON of the slots while the form is ready to be probed, `null` while it is not (no days, a problem in the form, the window closed): nothing is asked and the
 * old answer is dropped.  A newer key makes an older answer void.  `onReady` gets the answer that is still the latest one.  The retry asks again with the same slots.
 */
export function useWeeklyProbe({ key, groupId, slots, draft, onReady }: {
  key: string | null;
  groupId: string;
  slots: readonly WeeklySlot[];
  draft: Draft;
  onReady?: (result: WeeklyProbeResult) => void;
}) {
  const [probe, setProbe] = useState<{ key: string; status: "loading" | "ready"; result: WeeklyProbeResult | null } | null>(null);
  const [nonce, setNonce] = useState(0);
  const sequence = useRef(createRequestSequence());
  const latest = useRef({ slots, draft, onReady });
  latest.current = { slots, draft, onReady };

  useEffect(() => {
    if (key === null) { sequence.current.next(); setProbe(null); return undefined; }
    const token = sequence.current.next();
    setProbe({ key, status: "loading", result: null });
    const timer = setTimeout(() => {
      void probeWeeklyLessons(groupId, latest.current.slots, latest.current.draft).then((result) => {
        if (!sequence.current.isCurrent(token)) return;
        latest.current.onReady?.(result);
        setProbe({ key, status: "ready", result });
      });
    }, 400);
    return () => { clearTimeout(timer); sequence.current.next(); };
  }, [key, nonce, groupId]);

  const current = probe && probe.key === key ? probe : null;
  const result = current?.status === "ready" ? current.result : null;
  const failed = result?.failed ?? [];
  return {
    result,
    failed,
    /** The rows of the block: nothing while a day is refused (one problem at a time). */
    rows: result && failed.length === 0 ? result.probes.flatMap((item) => (item.block ? [{ day: item.day, block: item.block }] : [])) : [],
    pending: key !== null && current !== null && current.status === "loading",
    /** The save must wait: the probe is not answered yet or some day is refused. */
    off: key !== null && (current === null || current.status === "loading" || failed.length > 0),
    retry: () => setNonce((value) => value + 1),
  };
}
