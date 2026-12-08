"use client";

import { usePathname, useRouter } from "next/navigation";
import { Notice } from "@/components/ui/notice";
import { workspaceBases, workspaceOfPath } from "@/lib/ia-links";
import { lessonNotMarkedHref, openLessonLabel, type LessonNotMarked } from "@/lib/lesson-not-marked";

/** LEDGER-FREEZE Б3: the refusal in the window - the amber plaque with the server's sentence (nothing is written; the way out is the main button of the window: «Открыть урок чт 12.11»). */
export function LessonNotMarkedNotice({ value }: { value: LessonNotMarked }) {
  return <Notice variant="warning" compact testId="lesson-not-marked">{value.message}</Notice>;
}

/** The way out of the refusal: the main button of the window leads to the lesson (or to the journal of the group); returns the label and the handler (the window closes after it). */
export function useOpenUnmarked(value: LessonNotMarked | null, onClose: () => void): { label: string; go: () => void } {
  const router = useRouter();
  const base = workspaceBases(workspaceOfPath(usePathname())).groups;
  return {
    label: value ? openLessonLabel(value) : "",
    go: () => { if (!value) return; router.push(lessonNotMarkedHref(base, value)); onClose(); },
  };
}
