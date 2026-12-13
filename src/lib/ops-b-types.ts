/**
 * LOGIC-B («операции», O1-O17): the shapes of the frozen contract (artifacts/partner_doc_check/logicB_contract.json,
 * golden answers in tests/fixtures/logB).  Types only - kept in this file so that the merge with the money pack
 * (LOGIC-A) never touches the same lines.  Every key the server may leave out is optional: an older server answers
 * with the old shape and the screens must read it without surprises.
 */

/** The `detail` of a refusal in the unified format of the pack: `{code, message, ...fields}`. */
export interface OpsErrorDetail {
  code: string;
  message: string;
}

// ── schedule (O1, O11) ──────────────────────────────────────────────────────────────────────────

export interface OpsWarning {
  code: string;
  message: string;
}

/** One clash of the teacher's lessons (`TEACHER_BUSY`): a lesson of `groupName` meets the teacher's own lesson of `withGroupName`. */
export interface TeacherConflict {
  date: string;
  startTime: string;
  endTime: string;
  groupId: string;
  groupName: string;
  withGroupName: string;
}

export interface TeacherBusyDetail extends OpsErrorDetail {
  conflicts?: TeacherConflict[];
  total?: number;
}

// ── lesson teacher (O5, F6) ─────────────────────────────────────────────────────────────────────

export interface LessonTeacherInfo {
  teacherId?: string | null;
  teacherName?: string | null;
  isSubstitution?: boolean;
  defaultTeacherId?: string | null;
  defaultTeacherName?: string | null;
}

export interface LessonTeacherCandidate {
  teacherId: string;
  name: string;
  /** `owner` | `admin` | `teacher`: the line under the name says who it is. */
  orgRole?: string;
  busy?: boolean;
  busyWith?: { groupName: string; startTime: string; endTime: string } | null;
  /** W1 F5: no payroll rate for this type of lessons in the month of the lesson (owner and administrator both read the yes / no). */
  rateMissing?: boolean | null;
  /** W1 F5: an estimate in sum of what the lesson would pay him; null / absent - nothing to show (`substitutePayEstimateReason`: `RATE_MISSING` | `NO_STUDENTS`). */
  substitutePayEstimate?: number | null;
  substitutePayEstimateReason?: string | null;
}

export interface LessonTeacherCandidates {
  lessonId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  currentTeacherId?: string | null;
  defaultTeacherId?: string | null;
  candidates?: LessonTeacherCandidate[];
}

export interface LessonTeacherPut {
  lessonDate: string;
  lessonId: string;
  /** null - take the substitute off. */
  teacherId: string | null;
  /** 3..300, required also when the substitute is taken off. */
  reason: string;
  /** The teacher the dialog was opened with: another one now means somebody changed it first (409). */
  expectedTeacherId?: string | null;
}

export interface LessonTeacherResult extends LessonTeacherInfo {
  groupId: string;
  lessonId: string;
  lessonDate: string;
  attendanceUpdated?: boolean;
  version?: number | null;
  /** The administrator gets only `{month}`; `sheet_id` / `teacher_id` / `status` (the state of the teacher's money) are the owner's alone (rule 45). */
  payrollSheetsAffected?: Array<{ sheet_id?: string | null; teacher_id?: string; month: string; status?: string | null }>;
  /** LOGIC-B2: this assignment closed a waiting request. */
  requestClosed?: { id: string; status: string } | null;
}

// ── attendance (O6, O7, O8, decision 7) ─────────────────────────────────────────────────────────

export interface ExamSync {
  released?: string[];
  leftRunning?: string[];
  warning?: string | null;
}

export interface SaveAttendanceResult {
  ok?: boolean;
  saved?: boolean;
  /** W1: the notes of a cancellation (`CANCELLED_AS_HOLIDAY`, `SUBSTITUTE_RELEASED`): shown, never lost. */
  warnings?: OpsWarning[];
  /** Version of the lesson record after this write; send it back as `expectedVersion` of the next save. */
  version?: number;
  examSync?: ExamSync | null;
  /** Money-1 A3: only the answer of a correction of a HELD lesson - what it did to the packs and the saved sheets (`lib/money-effects.ts`). */
  moneyEffects?: unknown;
}

export interface AttendanceConflictDetail extends OpsErrorDetail {
  currentVersion: number;
  updatedBy?: { id?: string | null; name?: string | null };
  /** Naive UTC. */
  updatedAt?: string | null;
  /** student_id -> status, as the other person saved it. */
  records?: Record<string, string>;
}

export interface LiveExamItem {
  examId: string;
  title: string;
  status: "active" | "lobby" | "print_ready";
  remainingSeconds?: number | null;
  waitingCount?: number;
}

export interface LiveExamDetail extends OpsErrorDetail {
  exams?: LiveExamItem[];
}

// ── group archive (O4, F2) ──────────────────────────────────────────────────────────────────────

export type ArchiveBlockerCode = "ACTIVE_STUDENTS" | "OPEN_LESSON" | "MISSED_LESSONS" | "LIVE_EXAMS" | "OPEN_BALANCES";

/** Money-2 Т12: a debt or an advance of one stay of the group (left students too) that stops the archive; `actions` lead to the statement of `membership_id` (empty for a role without the right to money). */
export interface ArchiveBalance {
  student_id: string;
  membership_id: string;
  name: string;
  left_on?: string | null;
  kind: "debt" | "due" | "advance";
  amount?: number;
  text: string;
  actions?: Array<{ code: string; label: string }>;
}

export interface ArchiveBlocker {
  code: ArchiveBlockerCode;
  count: number;
  students?: Array<{ id: string; name: string; displayId?: string | null }> | null;
  lessons?: Array<{ lessonId: string; lessonDate: string; startTime?: string; endTime?: string; teacherName?: string | null }> | null;
  /** Money-1 A6 (П8): `MISSED_LESSONS` only - what «Отменить их при архивации» does to money, said before the confirmation («за них не начислят ученикам и не заплатят преподавателям…»). */
  cancelConsequence?: string | null;
  exams?: Array<{ examId: string; title: string; status: string; lessonDate?: string | null; blockerReason?: string | null }> | null;
  /** Money-2 Т12: `OPEN_BALANCES` only - the stays of the group with a debt or an advance. */
  balances?: ArchiveBalance[] | null;
  /** PAY-DUE decision 3: `OPEN_BALANCES` only - what the archive does to the unpaid sums, the sentences of the server. */
  texts?: string[] | null;
}

export interface ArchiveAutoAction {
  code: "RELEASE_EXAMS" | "STOP_FUTURE_LESSONS";
  count: number;
}

export interface ArchiveWarning {
  code: string;
  count?: number;
  message?: string;
}

export interface ArchiveImpact {
  groupId: string;
  groupName: string;
  status: string;
  canArchive: boolean;
  examService?: "ok" | "unavailable";
  blockers?: ArchiveBlocker[];
  autoActions?: ArchiveAutoAction[];
  warnings?: ArchiveWarning[];
  /** Students still in an ALREADY archived group (the banner of the legacy case). */
  legacyStudentsLeft?: number;
}

export interface ArchiveGroupBody {
  reason?: string | null;
  /** "cancel": close every missed lesson as «не было» together with the archive. */
  missedLessonsAction?: "cancel" | null;
}

export interface ArchiveGroupResult {
  id: string;
  status?: string;
  archivedAt?: string | null;
  archiveReason?: string | null;
  releasedExamIds?: string[];
  cancelledMissedLessons?: number;
  /** LOGIC-B2: waiting substitution requests of the group closed by the archive. */
  closedSubstitutionRequests?: number;
}

export interface TeacherInactiveDetail extends OpsErrorDetail {
  teacherName?: string | null;
}

// ── staff (O2, O10) ─────────────────────────────────────────────────────────────────────────────

export interface RemovalGroup {
  id: string;
  name: string;
  studentCount?: number;
  nextLesson?: { date: string; startTime: string } | null;
  /** `archived` appears only in the impact of a change of the role (the archived groups of a teacher must be handed over too); `nextLesson` is then null. */
  status?: "active" | "archived" | string;
}

export interface RemovalLesson {
  groupId: string;
  groupName: string;
  lessonDate: string;
  lessonId: string;
}

/** Money-1 V7 (ЗП-11): the months of the last 12 in which the teacher held lessons and his salary is not saved / not paid in full - months and the server's words, no sums (an administrator may remove a member). */
export interface RemovalPayroll {
  unsaved_months?: string[];
  unpaid_months?: string[];
  text?: string;
}

export interface RemovalImpact {
  memberId: string;
  userId?: string;
  name?: string | null;
  orgRole?: string;
  canRemove: boolean;
  groups?: RemovalGroup[];
  inProgressLessons?: RemovalLesson[];
  futureSubstitutions?: { count?: number };
  missedLessons?: { count?: number };
  /** LOGIC-B2: waiting «Не смогу провести» requests of this member: they are closed with the removal. */
  pendingSubstitutionRequests?: { count?: number };
  /** Money-1 V7: the keys stay as the server sends them (snake_case). */
  payroll?: RemovalPayroll;
}

export interface HandoverAssignment {
  groupId: string;
  /** null - leave the group without a teacher (needs `confirmUnassigned`). */
  teacherId: string | null;
}

export interface HandoverBody {
  assignments: HandoverAssignment[];
  confirmUnassigned?: boolean;
}

export interface HandoverResult {
  handedOver?: Array<{ groupId: string; groupName: string; fromTeacherId?: string | null; toTeacherId?: string | null }>;
  remainingGroups?: unknown[];
  releasedSubstitutions?: number;
  /** LOGIC-B2 */
  closedSubstitutionRequests?: number;
}

export interface RemoveMemberResult {
  message: string;
  releasedSubstitutions?: number;
  /** LOGIC-B2 */
  closedSubstitutionRequests?: number;
}

export type MemberListStatus = "active" | "removed" | "all";

export interface OrgMemberRow {
  /** User id. */
  id: string;
  /** OrganizationMember.id (what remove / restore / role take). */
  member_id: string;
  user_id?: string;
  email: string;
  first_name: string;
  last_name: string;
  full_name?: string | null;
  org_role: string;
  is_active?: boolean;
  /** Naive UTC of the last removal. */
  removed_at?: string | null;
  joined_at?: string | null;
}

export type InvitationStatus = "pending" | "accepted" | "expired" | "cancelled";

export interface InvitationRow {
  id: string;
  /** K2-1 (A1): NO code and no link - the invitation reaches the person by letter only. */
  email?: string | null;
  org_role: string;
  status: InvitationStatus | string;
  /** UTC: naive in lists, with `+00:00` in the answer of the creation. */
  expires_at: string;
  created_at?: string | null;
  is_returning?: boolean;
  /** K2-2 (G2): where the letter is: `pending` (on its way) -> `sent` | `failed` («Письмо не ушло — отправьте ещё раз»). */
  mail_status?: MailStatus;
}

export type MailStatus = "pending" | "sent" | "failed";

/** The answer of «Пригласить» / «Отправить ещё раз»: the whole address the centre typed. The letter goes in the background: `mail_status` is `pending`, the list shows the outcome. No code, no link. */
export interface InvitationSent {
  id: string;
  email: string;
  /** UTC with `+00:00`. */
  expires_at: string;
  mail_status: MailStatus;
}

export interface InviteInfo {
  org_name: string;
  org_role: string;
  /** Masked: `a***@x.uz`. The whole address is known to the owner of the mailbox only. */
  email_masked?: string;
  is_returning?: boolean;
}

// ── import (O9) ─────────────────────────────────────────────────────────────────────────────────

/** `info`: not a loss (the student is already in the group of the row); `refused`: the rules of the centre did not allow it; `failed`: a failure while the row was processed (load the file again). */
export type ImportSkippedKind = "info" | "refused" | "failed";

export interface ImportSkipped {
  sheet: string;
  row: number;
  code: string;
  /** The whole sentence (names included): the CSV of the report. */
  message: string;
  kind: ImportSkippedKind;
  /** A short cause WITHOUT the group and the student, ready for «{группа} — {reason} · N»: «нет мест (лимит 20, занято 20)». */
  reason: string;
  student?: string | null;
  group?: string | null;
}

export interface ImportIssueB {
  sheet: string;
  row: number;
  level: string;
  message: string;
  field?: string | null;
  code?: string | null;
}

export interface ImportCountsB {
  groups_existing?: number;
  groups_new?: number;
  /** LOGIC-A: students whose row carried an opening balance (columns G-I); 0 without the columns. */
  openings?: number;
  /** Rows with data in the sheet of the students: `enrolled + unchanged + skipped`. */
  students_total: number;
  students_enrolled: number;
  students_existing?: number;
  students_new?: number;
  /** Rows not added (the failures included). */
  students_skipped: number;
  /** Of `students_skipped`: rows lost to a failure (`ROW_ERROR`, `ROW_LOCKED`). */
  students_failed: number;
  students_unchanged: number;
  teachers_existing?: number;
  teachers_new?: number;
  /** ALGO-80 step 4: rows that wait for a required answer; `total = enrolled + unchanged + skipped + pending`. The window with the questions reads it (the next step). */
  students_pending?: number;
}

/** One line of the comparison of a question: «В файле» / «В центре» + the sentence of the server. */
export interface ImportQuestionCompareLine { label: string; text: string }

export interface ImportQuestionOption {
  key: string;
  label: string;
  hint?: string;
  /** `file_pair`: how the rows fall into students when this option is chosen. */
  partition?: number[][] | null;
}

/** The step after the first answer (the student is in other groups: add him to this one too?). */
export interface ImportQuestionSecondStep { after: string[]; question: string; options: ImportQuestionOption[] }

/** `file_pair` of three rows or more: the first row is student 1, every next row says «the same as the row N» or «another student». */
export interface ImportQuestionRowChoice {
  row: number;
  label: string;
  options: Array<ImportQuestionOption & { joins_row?: number | null }>;
}

/** A row of a bulk question (`second_group_bulk`, `identity_bulk`). */
export interface ImportQuestionItem { row: number; full_name: string; from_groups: string[]; to_group: string }

/**
 * ALGO-80 step 4 (the frozen contract, `ImportPreviewResponseB.questions`): a question the person must answer before the commit.
 * The keys of `result_lines` / `note_lines` / `summary` are the ANSWER: the key of the option, and `{option}:{second step}` after a second step.
 */
export interface ImportQuestion {
  id: string;
  kind: "identity" | "identity_bulk" | "second_group_bulk" | "file_pair" | string;
  rows: number[];
  title: string;
  subtitle?: string;
  question: string;
  compare?: ImportQuestionCompareLine[];
  options: ImportQuestionOption[];
  second_steps?: ImportQuestionSecondStep[];
  row_choices?: ImportQuestionRowChoice[];
  items?: ImportQuestionItem[];
  result_lines?: Record<string, string>;
  note_lines?: Record<string, string>;
  summary?: Record<string, string>;
  state_text?: string;
  answered?: boolean;
}

/** A row «counted as the same student» without a question (the student is already in the group of the row; a phone is missing on a side). */
export interface ImportPresumed { row: number; full_name: string; group: string; student_id: string; state_text?: string }
export interface ImportPresumedTexts { title: string; caption: string; note: string }

/** ALGO-80 step 4: a student of the centre with the name typed on «Новый ученик» (`GET /org/students/matches`, the 409 `STUDENT_NAME_MATCH`). Every text part comes from the server. */
export interface StudentMatchCandidate {
  student_id: string;
  full_name: string;
  /** The live groups, by the alphabet. */
  groups: string[];
  /** The last group of a student without a live one. */
  archived_group?: string | null;
  /** As the server holds it («+998 90 123 45 67»); null: no phone. */
  phone?: string | null;
  class_level?: number | null;
  /** YYYY-MM-DD. */
  created_on: string;
  archived?: boolean;
  /** The key of the phone equals the key of the typed one. */
  phone_match?: boolean;
}

/** A student with ANOTHER name and the same phone (a brother, a parent). */
export interface PhoneSharedStudent { full_name: string; groups: string[] }

export interface StudentMatches {
  candidates: StudentMatchCandidate[];
  /** A candidate whose name AND phone match. */
  exact: boolean;
  phone_shared: PhoneSharedStudent[];
}

/** `detail` of the 409 `STUDENT_NAME_MATCH` of `POST /org/students` without `confirm_other`. */
export interface StudentNameMatchDetail { code: "STUDENT_NAME_MATCH"; message: string; candidates: StudentMatchCandidate[]; exact: boolean }

/** W1 F3 (S5): the answer of «Вернуть урок». */
export interface RestoreLessonResult {
  ok: boolean;
  restored: boolean;
  lessonId: string;
  lessonDate: string;
  previousKind: "centre" | "holiday" | "unconfirmed" | null;
  /** «Экзамены, снятые с урока при его отмене, не вернутся — назначьте их заново» */
  examsNote?: string | null;
  warnings?: OpsWarning[];
  /** Money-1 A2: a lesson that had begun («Урока не было» by mistake) went back to «Уроки без отметки», not to the schedule. */
  returnedToReview?: boolean;
  /** Money-1 A2: only with `returnedToReview` - the saved sheets of the teacher (`lib/money-effects.ts`). */
  moneyEffects?: unknown;
  /** R3 #23 (the money right): whose deduction for the cancelled lesson goes away and by how much (`lib/lesson-return.ts`). */
  deductions?: Array<{ studentId: string; name: string; amount: number }>;
  dryRun?: boolean;
}

/** Money-1 A2: the answer of «Вернуть урок» of a held lesson (and of its dry run). */
export interface ReturnHeldLessonResult {
  ok: boolean;
  /** false: the lesson was not held any more (a repeat) or it is a dry run. */
  changed: boolean;
  dryRun?: boolean;
  version: number;
  status: "in_progress" | "completed";
  moneyEffects?: unknown;
}
