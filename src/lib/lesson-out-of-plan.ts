/**
 * LESSON-TAILS-2 Э2Ф5: the two words of «this lesson is not in the plan» - a lesson moved away and a lesson cancelled.  A module of its own with no import of `schedule-plan` or `teacher-agenda`, so that
 * those two read it and not each other (they used to import each other); the old import paths stay (`schedule-plan` re-exports both).
 */
import type { SubstitutionOutcome } from "./substitution-types";

/** The original of a move: the server's outcome says it («rescheduled»); the status of such an original is «cancelled», but the outcome is the proof. */
export function isMovedAway(outcome: Pick<SubstitutionOutcome, "kind"> | null | undefined): boolean {
  return outcome?.kind === "rescheduled";
}

export type OutOfPlan = "moved" | "cancelled" | null;

/** Why a lesson is not in the plan: moved away / cancelled; null for a lesson of the plan. */
export function outOfPlan(input: { status?: string | null; outcome?: Pick<SubstitutionOutcome, "kind"> | null }): OutOfPlan {
  if (isMovedAway(input.outcome)) return "moved";
  if (input.status === "cancelled" || input.outcome?.kind === "cancelled") return "cancelled";
  return null;
}
