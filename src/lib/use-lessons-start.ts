"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { orgApi } from "./api";
import type { LessonsStart } from "./lessons-start";
import { createRequestSequence } from "./request-sequence";

/**
 * ALGO-95: the start of the lessons of a group, read APART from the schedule (a slow or failing read never holds the week).  `state` is `null` until it is here and whenever it cannot be shown:
 * no schedule, a server without the route, a first read that failed (the screen says nothing then).  `reload()` asks again; a FAILED reload keeps the state that stands (no vanishing line, no closing window).  It is asked after the schedule was changed and returns what it read (`null` for a failed read) - the caller
 * can open the window of the question at once; an older answer never replaces a newer one.
 */
export function useLessonsStart(groupId: string): { state: LessonsStart | null; reload: () => Promise<LessonsStart | null> } {
  const [state, setState] = useState<LessonsStart | null>(null);
  const sequence = useRef(createRequestSequence());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; sequence.current.next(); }; }, []);

  const reload = useCallback(async (): Promise<LessonsStart | null> => {
    if (!groupId) return null;
    const token = sequence.current.next();
    let read: LessonsStart | null;
    try {
      read = await orgApi.lessonsStart(groupId);
    } catch {
      // a read that FAILED says nothing new: what stands on the screen (the line, the open window) stays as it was - it neither vanishes nor pops up by itself; the caller gets `null` (nothing to open)
      return null;
    }
    if (alive.current && sequence.current.isCurrent(token)) setState(read);
    return read;
  }, [groupId]);

  useEffect(() => { setState(null); void reload(); }, [reload]);
  return { state, reload };
}
