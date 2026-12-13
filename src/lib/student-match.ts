/**
 * «Новый ученик»: what the page shows about the students of the centre with the typed name (`GET /org/students/matches`, the 409 `STUDENT_NAME_MATCH`).  Pure: no React, no network.
 * The facts (groups, phone, class, date) are the server's; the page only joins them with « · ».  The rule (who is a candidate, who is confirmed by the phone) is the server's too.
 */
import { formatDateRu } from "./business-time";
import { opsErrorCode, opsErrorDetail } from "./ops-errors";
import type { PhoneSharedStudent, StudentMatchCandidate, StudentMatches, StudentNameMatchDetail } from "./ops-b-types";

/** What the block says: nothing (no candidate), «такой ученик уже есть» (name and phone match) or «это он?» (the name matches, the phone does not confirm). */
export type StudentMatchView =
  | { kind: "none"; phoneShared: PhoneSharedStudent[] }
  | { kind: "exact"; candidates: StudentMatchCandidate[]; phoneShared: PhoneSharedStudent[] }
  | { kind: "name"; candidates: StudentMatchCandidate[]; phoneShared: PhoneSharedStudent[] };

export function studentMatchView(matches: StudentMatches): StudentMatchView {
  const phoneShared = matches.phone_shared ?? [];
  if (matches.candidates.length === 0) return { kind: "none", phoneShared };
  const confirmed = matches.candidates.filter((candidate) => candidate.phone_match);
  if (confirmed.length > 0) return { kind: "exact", candidates: confirmed, phoneShared };
  return { kind: "name", candidates: matches.candidates, phoneShared };
}

/** The matches inside the 409 of the creation (`detail.candidates` / `detail.exact`); null for any other refusal. */
export function matchesOfRefusal(error: unknown, phoneShared: PhoneSharedStudent[] = []): StudentMatches | null {
  if (opsErrorCode(error) !== "STUDENT_NAME_MATCH") return null;
  const detail = opsErrorDetail<StudentNameMatchDetail>(error);
  if (!detail || !Array.isArray(detail.candidates)) return null;
  return { candidates: detail.candidates, exact: Boolean(detail.exact), phone_shared: phoneShared };
}

/** «группа «Математика 8»» / «группы «A», «B»» / «в архиве (последняя группа «X»)» / «без группы». */
export function candidateGroups(candidate: StudentMatchCandidate): string {
  const quoted = candidate.groups.map((group) => `«${group}»`);
  if (quoted.length === 1) return `группа ${quoted[0]}`;
  if (quoted.length > 1) return `группы ${quoted.join(", ")}`;
  if (candidate.archived) return candidate.archived_group ? `в архиве (последняя группа «${candidate.archived_group}»)` : "в архиве";
  return candidate.archived_group ? `без группы (была «${candidate.archived_group}»)` : "без группы";
}

/** «Математика 8 · +998 90 123 45 67 · 8 класс · добавлен 12.09.2026» - the phone as the server sent it. */
export function candidateMeta(candidate: StudentMatchCandidate): string {
  const groups = candidate.groups.length > 0 ? candidate.groups.join(", ") : candidateGroups(candidate);
  return [
    groups,
    candidate.phone ? candidate.phone : "телефон не указан",
    candidate.class_level ? `${candidate.class_level} класс` : "",
    candidate.created_on ? `добавлен ${formatDateRu(candidate.created_on)}` : "",
  ].filter(Boolean).join(" · ");
}

/** «группа «Математика 8» · добавлен 12.09.2026» - the line of the block «Такой ученик уже есть». */
export function candidateExactLine(candidate: StudentMatchCandidate): string {
  return [candidateGroups(candidate), candidate.created_on ? `добавлен ${formatDateRu(candidate.created_on)}` : ""].filter(Boolean).join(" · ");
}

/** The calm line for a phone that another student carries: «Этот телефон уже указан у ученика «Лола Каримова» (группа «Математика 5»)». */
export function phoneSharedLine(shared: PhoneSharedStudent[]): string {
  if (shared.length === 0) return "";
  const one = (student: PhoneSharedStudent) => {
    const groups = student.groups.map((group) => `«${group}»`);
    const where = groups.length === 0 ? "" : ` (${groups.length === 1 ? "группа" : "группы"} ${groups.join(", ")})`;
    return `«${student.full_name}»${where}`;
  };
  return `Этот телефон уже указан у ${shared.length === 1 ? "ученика" : "учеников"} ${shared.map(one).join(", ")}`;
}

/** Why the creation is off while a choice is needed (under the button); "" when it is free. */
export function matchBlockReason(view: StudentMatchView | null, choice: "none" | "same" | "other" | "forced"): string {
  if (!view || view.kind === "none") return "";
  if (view.kind === "name") return choice === "other" || choice === "same" ? "" : "Выберите, это тот же ученик или другой";
  return choice === "forced" ? "" : "Выберите действие выше";
}
