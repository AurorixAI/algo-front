import type { IssuedBlock } from "./issued-debt";
/**
 * WB-P5 (F-A20): the platform's own «are you sure?» - a promise-returning question that replaces the browser's `confirm()`
 * (a native box is blocked in iOS home-screen apps and in in-app browsers, where it either never asks or silently
 * answers «no»).  `askConfirm()` can be called from anywhere (a click handler, the leave-page guard); the single
 * `<ConfirmHost/>` mounted in the root layout draws the question in the platform's modal style.
 * Pure (no React, no window), so node:test drives it.  Questions asked while another is open wait their turn.
 */

/** A row of the list of a question: «12.10 · 7-А Алгебра · урок не завершён» - the date on the left, the name, a quiet tail (re-audit С10). */
export interface ConfirmItem {
  label?: string;
  text: string;
  note?: string;
}

export interface ConfirmRequest {
  title: string;
  /** A line under the title: WHAT is asked about («7-А Алгебра · вт, 3 ноября · 16:00–17:00»), so the person sees which lesson it is. */
  subtitle?: string;
  /** One or two sentences: what will happen. */
  message?: string;
  /** A list under the sentence (the lessons the question is about): rows, not lines of a paragraph. */
  items?: ConfirmItem[];
  /** The last line, after the list and the link («После сохранения месяц закроется.»). */
  footnote?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** LEDGER-FREEZE Б1: the debt the action leaves where money was handed out - the host draws the common block `IssuedDebtBlock` under the sentence. */
  issued?: IssuedBlock | null;
  /** `danger` (red button) for something that cannot be undone; default `primary`. */
  tone?: "primary" | "danger";
  /** A way to the place where the thing is fixed (UX pack №18: «Открыть журнал»); the question is answered «no» when it is followed. */
  link?: { label: string; href: string };
}

export interface PendingConfirm extends ConfirmRequest {
  id: number;
}

let nextId = 1;
const queue: Array<{ request: PendingConfirm; resolve: (answer: boolean) => void }> = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of Array.from(listeners)) listener();
}

/** Asks the question; resolves `true` on the confirming button, `false` on «Отмена», Escape, the cross or the backdrop. */
export function askConfirm(request: ConfirmRequest): Promise<boolean> {
  // The same question asked again while it is still unanswered (a fast double click before the window is drawn) is NOT a second
  // question: the second asker is answered «no» at once, so the action behind it runs once - on the answer of the first (R3 #6).
  if (queue.some((entry) => entry.request.title === request.title && entry.request.message === request.message)) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    queue.push({ request: { ...request, id: nextId++ }, resolve });
    notify();
  });
}

/** The question on screen now (the oldest unanswered one), or null. */
export function currentConfirm(): PendingConfirm | null {
  return queue.length ? queue[0].request : null;
}

/** The host answers the question on screen. */
export function answerConfirm(answer: boolean): void {
  const entry = queue.shift();
  if (!entry) return;
  entry.resolve(answer);
  notify();
}

export function subscribeConfirm(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
