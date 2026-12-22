/**
 * LOGIC-B2 («Замены»): the shapes of the frozen contract (artifacts/partner_doc_check/logicB2_contract.json, golden
 * answers in tests/fixtures/logB2).  Types only.  Every key the server may leave out is optional: an older server
 * answers with the old shape and the screens must read it without surprises.
 */
import type { OpsErrorDetail, TeacherConflict } from "./ops-b-types";
import type { CancellationKind, StoredCancellationKind } from "./payf";
import type { MadeUpRef } from "./one-off";

export type SubstitutionReasonCode = "sick" | "personal" | "other";

export type SubstitutionStatus =
  | "pending"
  | "substituted"
  | "rescheduled"
  | "cancelled"
  | "rejected"
  | "withdrawn"
  | "closed";

export type SubstitutionDecisionKind = "substitute" | "reschedule" | "cancel" | "reject";

export type ClosedReasonCode =
  | "LESSON_STARTED"
  | "LESSON_CANCELLED"
  | "LESSON_REMOVED"
  | "GROUP_ARCHIVED"
  | "GROUP_TEACHER_CHANGED"
  | "TEACHER_REMOVED"
  | "LESSON_OUTSIDE_WINDOW"
  | "ASSIGNMENT_CLEARED"
  | "LESSON_RESTORED"
  | "KIND_CHANGED"
  | "ONE_OFF_ADDED"
  | "ROLE_CHANGED";

export interface PersonRef {
  id: string;
  name: string;
  /** Where the server says it (`owner` | `admin` | `teacher`): the journal says «владелец» / «администратор»; `null` - the role is not known, the journal does not guess (LESSONS 17). */
  role?: string | null;
}

/** An author the server may hide: to a teacher another person's name and id never arrive (#157 A1), the role does. */
export interface MaskedPersonRef {
  id: string | null;
  name: string | null;
  role?: string | null;
}

/** #157: the code of the result of a row (one function on the server for the list, the detail, `mine` and the answers of the actions); the words and the colours are the front's (`substitution-outcome.ts`). */
export type SubstitutionOutcomeCode =
  | "pending"
  | "substituted"
  | "rescheduled"
  | "cancelled"
  | "lesson_not_held"
  | "rejected"
  | "substitution_cleared"
  | "substitution_replaced"
  | "lesson_later_cancelled"
  | "lesson_later_moved"
  | "cancelled_by_day_off"
  | "day_off_voided"
  | "withdrawn"
  | "not_resolved_in_time"
  | "lesson_started"
  | "lesson_already_cancelled"
  | "lesson_removed"
  | "group_archived"
  | "group_teacher_changed"
  | "teacher_removed"
  | "role_changed"
  | "lesson_restored"
  | "kind_changed"
  | "one_off_added"
  | "closed"
  // LESSON-RULES: the words of the teacher's block and of the journal
  | "cancel_waiting"
  | "cancelled_centre"
  | "cancelled_holiday"
  | "included_in_payroll";

export interface SubstitutionMovedTo {
  date: string;
  startTime: string;
  endTime: string;
  lessonId?: string | null;
}

/** `movedFrom` of the new lesson that a move created (#124): the slot of the original - no reason, no comment. */
export interface MovedFrom {
  lessonId: string;
  date: string;
  startTime: string;
  endTime: string;
}

/** `POST /org/groups/{id}/lesson-move` (#124): the administrator moves a lesson straight from the lesson sheet. */
export interface LessonMoveBody {
  lessonId: string;
  lessonDate: string;
  newDate: string;
  startTime: string;
  endTime: string;
  room?: string | null;
  format?: "offline" | "online" | null;
  reason: string;
  /** What the sheet showed: another time on the server answers 409 LESSON_CHANGED. */
  expectedStartTime?: string | null;
  expectedEndTime?: string | null;
}

export interface SubstitutionLessonInfo {
  lessonId: string;
  /** YYYY-MM-DD (the business calendar). */
  date: string;
  startTime: string;
  endTime: string;
  room?: string | null;
  format?: string | null;
  /** Naive UTC. */
  startsAtUtc?: string | null;
  exists?: boolean;
}

export interface SubstitutionDecision {
  kind: SubstitutionDecisionKind | "withdraw" | "closed";
  by?: MaskedPersonRef | null;
  /** Naive UTC. */
  at?: string | null;
  via?: "request" | "teacher_move" | "lesson_teacher_put" | "system" | "withdraw" | "teacher_cancel" | "manager_restore" | "reason_change" | string | null;
  /** The reason of a rejection / a cancellation / a move, or the comment of a substitution. */
  note?: string | null;
  substitute?: PersonRef | null;
  movedTo?: SubstitutionMovedTo | null;
  closedReason?: ClosedReasonCode | string | null;
  closedReasonText?: string | null;
}

export interface SubstitutionPrevious {
  id: string;
  status: SubstitutionStatus;
  teacherName?: string | null;
  substituteName?: string | null;
}

/** The `source` of a row of the list of «Замены»: the three models of the server. */
export type ListRowSource = "request" | "unconfirmed" | "audit";

export interface SubstitutionItem {
  /** A request of a teacher (the list of «Замены» says it on every row). */
  source?: "request";
  id: string;
  batchId?: string | null;
  status: SubstitutionStatus;
  origin?: "teacher" | "system" | string;
  group: { id: string; name: string; studentCount?: number };
  lesson: SubstitutionLessonInfo;
  teacher: PersonRef;
  reasonCode: SubstitutionReasonCode;
  reasonLabel?: string;
  comment?: string | null;
  suggestedTeacher?: (PersonRef & { active?: boolean }) | null;
  /** Naive UTC. */
  createdAt?: string | null;
  /** Negative after the start. */
  minutesToStart: number;
  urgent: boolean;
  overdue: boolean;
  decision?: SubstitutionDecision | null;
  previous?: SubstitutionPrevious | null;
  /** P1.2: how a record the system made came to be: `manager_assign` (a substitution set on the lesson sheet), `manager_move`, `teacher_move`; null for a request of a teacher. */
  trigger?: "manager_assign" | "manager_move" | "teacher_move" | "manager_cancel" | "teacher_cancel" | "manager_restore" | "manager_reason_change" | "teacher_one_off" | "window_expired" | "day_off" | "role_changed" | string | null;
  /** P1.2: the substitution of the record stopped later (taken off, replaced, released, the lesson cancelled / moved); the status of the record does not change. Naive UTC. */
  clearedAt?: string | null;
  clearedBy?: MaskedPersonRef | null;
  /** The teacher who took the lesson over; null = the main teacher leads again. */
  clearedTo?: PersonRef | null;
  clearedTrigger?: "put" | "member_removed" | "role_changed" | "group_teacher_changed" | "cancel" | "move" | "release" | string | null;
  /** #157: the one result of the row (the code; see `SubstitutionOutcomeCode`). */
  outcome?: SubstitutionOutcomeCode | string | null;
  /** #157: the last moment of the row - the decision or the last event (a request: the moment it was made). Naive UTC. The decided tab is sorted by it. */
  lastActivityAt?: string | null;
  /** #157: the server says a decision of the manager is needed (the day off was voided and nothing came back by itself): the chip «Выходной отменён» is yellow only then. */
  needsDecision?: boolean;
  /** #157: the `trigger` of the event that closed the record (`day_off`, `window_expired`, ...); null while it is not closed. */
  closedTrigger?: string | null;
  /** LESSON-RULES: who confirmed a waiting cancellation and when (the manager's eyes only). */
  confirmedBy?: PersonRef | null;
  confirmedAt?: string | null;
  /** LESSON-RULES: the days a waiting cancellation has waited (null: it does not wait). */
  waitingDays?: number | null;
  /** LESSON-RULES: a lesson that was given back: may its teacher still mark it (the window of the centre)? false = the administrator marks it; null = not a returned lesson. */
  teacherCanMark?: boolean | null;
  /** LESSON-RULES: a waiting cancellation: may its teacher still take it back (the window of the centre and the kind)? Only `true` shows «Отозвать». */
  canWithdraw?: boolean | null;
  /** LESSON-TAILS Э5: «Вид отмены изменён» of the manager's list: what changed into what, the server's phrase («по вине центра → праздник»); null for any other row and for a teacher. */
  kindChange?: string | null;
  /** UZ P0: why the system opened the request again - `substitute_left` | `day_off_voided` | `other`; null / absent (an old server) - the reader falls back to the start of `comment`. */
  outcomeCode?: "substitute_left" | "day_off_voided" | "other" | string | null;
}

/** LESSON-RULES: a cancellation that WAITS for the owner as a row of «Ждут решения» (`source: "unconfirmed"`; `id` is the id of the journal row of the lesson, not of a request). */
export interface WaitingCancellationItem {
  source: "unconfirmed";
  id: string;
  kind: "unconfirmed";
  group: { id: string; name: string; studentCount?: number };
  lesson: { lessonId: string; date: string; startTime: string | null; endTime: string | null };
  teacher: PersonRef;
  /** Who cancelled (a teacher or an administrator without the money right). */
  cancelledBy: PersonRef;
  /** The words of the cancelling person. */
  reason: string | null;
  /** Naive UTC. */
  cancelledAt: string;
  waitingDays: number;
  /** How old the lesson is, in days. */
  ageDays: number;
  /** The money right of the caller: false = «решает владелец» (no sums, no buttons). */
  canDecide: boolean;
  /** May the caller take this cancellation back (its author while it waits; an administrator without the money right for the one he made himself)? Only `true` shows «Отозвать». */
  canWithdraw?: boolean | null;
  /** WHO wrote it, in the words of the server: the short name and `teacher` | `admin` (the screen never guesses the role from the person). */
  reportedBy?: string | null;
  reportedByRole?: "teacher" | "admin" | null;
}

/** LESSON-RULES: an entry of the journal of the history (`source: "audit"`): «оформлен задним числом», «отметки исправлены», «добавил урок в расписание». */
export interface AuditEntryItem {
  source: "audit";
  id: string;
  kind: "backdated" | "corrected" | "lesson_added";
  /** Naive UTC. */
  at: string;
  group: { id: string; name: string };
  lesson: { lessonId: string; date: string; startTime?: string | null; endTime?: string | null };
  teacher: PersonRef;
  /** Who wrote the line (the teacher himself or an administrator over the lesson of somebody else). */
  by: PersonRef;
  lateDays: number | null;
  reason: string | null;
  /** The server's sentence. */
  text: string;
  /** May the caller return this lesson to the marking (the lesson is held, its month is open, the caller has the money right)? The server says it; null for an entry that is not a lesson held (`lesson_added`). */
  canReturn?: boolean | null;
}

/** A row of the list of «Замены»: a request, a waiting cancellation, an entry of the journal. */
export type SubstitutionListRow = SubstitutionItem | WaitingCancellationItem | AuditEntryItem;


// ── teacher ───────────────────────────────────────────────────────────────────

export type MyLessonStatus = "scheduled" | "requested" | "started" | "passed" | "cancelled";
export type MyLessonBlockReason = "LESSON_ALREADY_STARTED" | "LESSON_CANCELLED" | "ALREADY_REQUESTED";

export interface MyLesson {
  groupId: string;
  groupName: string;
  lessonId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  room?: string | null;
  format?: string;
  isSubstitution?: boolean;
  status: MyLessonStatus;
  requestId?: string | null;
  canRequest: boolean;
  blockReason?: MyLessonBlockReason | null;
}

export interface MyLessonsOut {
  dateFrom: string;
  dateTo: string;
  lessons: MyLesson[];
}

export interface SubstitutionLessonRef {
  groupId: string;
  lessonId: string;
  lessonDate: string;
}

export interface CreateSubstitutionBody {
  lessons: SubstitutionLessonRef[];
  reasonCode: SubstitutionReasonCode;
  comment?: string | null;
  suggestedTeacherId?: string | null;
}

export interface SkippedLesson extends SubstitutionLessonRef {
  code: string;
  message: string;
}

export interface CreateSubstitutionOut {
  batchId: string;
  created: SubstitutionItem[];
  alreadyRequested: SubstitutionItem[];
  skipped: SkippedLesson[];
}

export interface AssignedToMe {
  groupId: string;
  groupName: string;
  lessonId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  replacing: PersonRef;
  assignedAt?: string | null;
}

/** W1 S22 (F11): a lesson where the person WAS the substitute and the assignment was taken off in the last 14 days - who did it and when. */
export interface ClearedForMe {
  groupId: string;
  groupName: string;
  lessonId: string;
  lessonDate: string;
  startTime?: string | null;
  endTime?: string | null;
  /** UTC naive */
  clearedAt: string;
  clearedBy?: PersonRef | null;
}

export interface MineOut {
  items: SubstitutionItem[];
  pendingTotal: number;
  assignedToMe: AssignedToMe[];
  clearedForMe?: ClearedForMe[];
}

// ── owner / admin ─────────────────────────────────────────────────────────────

export interface SubstitutionSummary {
  pendingTotal: number;
  /** #154: lessons that wait for a decision of money (the additional lessons; a make-up never waits, #159). */
  oneOffDecisionsTotal?: number;
  /** #154: `pendingTotal` + `oneOffDecisionsTotal` - the number of the tab «Ждут решения» and of the menu badge. */
  waitingTotal?: number;
  urgentTotal: number;
  overdueTotal: number;
  /** W1 S20: see `SubstitutionListOut`. */
  expiringTotal?: number;
  /** LESSON-RULES: cancellations that wait for the owner (in `waitingTotal` only for the money right). */
  unconfirmedTotal?: number;
}

export type SubstitutionListStatus = "pending" | "decided" | "all";

export interface SubstitutionListParams {
  status: SubstitutionListStatus;
  groupId?: string;
  teacherId?: string;
  dateFrom?: string;
  dateTo?: string;
  urgent?: boolean;
  search?: string;
  limit?: number;
  offset?: number;
  /** LESSON-RULES: the tick «Только задним числом» of the history. */
  backdatedOnly?: boolean;
}

export interface SubstitutionListOut {
  items: SubstitutionListRow[];
  total: number;
  pendingTotal: number;
  urgentTotal: number;
  /** W1 S20: waiting requests of the last month that drop out of the window on the 1st - non-zero only in the last 3 days before it. */
  expiringTotal?: number;
  /** LESSON-RULES: cancellations that wait for the owner (also rows of `items` of the pending list). */
  unconfirmedTotal?: number;
  /** C10: the number of the tab «Ждут решения» as the server counts it for THIS viewer (what he can decide; no «решает владелец» rows). */
  waitingTotal?: number;
}

/** The author of an event: `{id, name, role}` for an owner / an administrator, `{role}` alone for a teacher (#157 A1), `null` - the system. */
export interface EventActor {
  id?: string | null;
  name?: string | null;
  role?: string | null;
}

export interface SubstitutionEvent {
  /** #157: the record the event belongs to (the history of a chain holds the events of several records). */
  requestId?: string;
  action: string;
  actor?: EventActor | null;
  at?: string | null;
  /** Only the keys the server lets through (`P157_API.md` §6). */
  snapshot?: Record<string, unknown> | null;
  /** #157: `substituted` and `assignment_cleared`: to whom the substitution went (the server names him; the second id of `snapshot.teacherId`). */
  substituteName?: string;
  /** #157: the one event stands for a pair (a substitution replaced by another from the lesson sheet): the record of the second half. */
  mergedRequestId?: string;
}

export interface ExamBinding {
  state: "ok" | "none" | "unavailable";
  title?: string | null;
  canCancel?: boolean;
  /** The server's sentence when it refuses (`lesson-exam-binding`, #124). */
  message?: string | null;
}

export interface SubstitutionDetailOut {
  item: SubstitutionItem;
  /** Predecessors, old to new (at most 10). */
  chain?: SubstitutionItem[];
  /** #157: successors, old to new (at most 10). */
  next?: SubstitutionItem[];
  /** #157: the chain, the record and its successors were longer than the limits («Показаны последние записи»). */
  truncated?: boolean;
  /** #157: the events of the whole chain, by time. */
  events?: SubstitutionEvent[];
  examBinding?: ExamBinding | null;
}

export interface CandidateBusy {
  kind: "lesson" | "substitution";
  groupName: string;
  startTime: string;
  endTime: string;
  pendingRequest?: boolean;
}

export interface SubstitutionCandidate {
  teacherId: string;
  name: string;
  orgRole: "teacher" | "admin" | "owner" | string;
  suggested?: boolean;
  isDefaultTeacher?: boolean;
  busy?: boolean;
  busyWith?: CandidateBusy | null;
  /** W1: the owner and the administrator both read the yes / no (the rates themselves are the owner's alone). */
  rateMissing?: boolean | null;
  /** W1 F5: an estimate in sum of what the lesson would pay him; null / absent - nothing to show. */
  substitutePayEstimate?: number | null;
  substitutePayEstimateReason?: string | null;
}

export interface CandidatesOut {
  requestId: string;
  lesson: { groupId: string; groupName: string; lessonId: string; date: string; startTime: string; endTime: string };
  requesterId: string;
  candidates: SubstitutionCandidate[];
}

export interface MoveCheckOut {
  ok: boolean;
  teacherId?: string | null;
  teacherName?: string | null;
  teacherConflicts: TeacherConflict[];
  groupConflicts: TeacherConflict[];
  warnings: Array<{ code: string; message: string }>;
  /** A refusal of the origin lesson (`ok:false`): LESSON_ALREADY_STARTED, LESSON_CANCELLED, GROUP_ARCHIVED, LESSON_NOT_FOUND; absent on an older server. */
  code?: string | null;
  message?: string | null;
}

export interface MoveCheckParams {
  newDate: string;
  startTime: string;
  endTime: string;
}

export type DecideBody =
  | { decision: "substitute"; teacherId: string; note?: string | null; expectedStatus?: "pending" }
  | {
      decision: "reschedule";
      newDate: string;
      startTime: string;
      endTime: string;
      room?: string | null;
      format?: "offline" | "online" | null;
      reason: string;
      expectedStatus?: "pending";
    }
  | { decision: "cancel"; reason: string; cancellationKind?: CancellationKind; expectedStatus?: "pending" }
  | { decision: "reject"; reason: string; expectedStatus?: "pending" };

export interface DecideResult {
  kind: SubstitutionDecisionKind;
  /** W1 S2: what the cancellation became (a date under a day off is a holiday whatever was asked); `null` for the other decisions. */
  cancellationKind?: StoredCancellationKind | null;
  teacherId?: string | null;
  teacherName?: string | null;
  isSubstitution?: boolean | null;
  attendanceUpdated?: boolean | null;
  payrollSheetsAffected?: Array<{ sheet_id?: string | null; teacher_id?: string; month?: string | null; status?: string | null }> | null;
  cancelledVersion?: number | null;
  newLesson?: { id: string; groupId: string; date: string; startTime: string; endTime: string; room?: string | null; format?: string | null } | null;
  warnings?: Array<{ code: string; message: string }> | null;
  version?: number | null;
}

export interface DecideOut {
  item: SubstitutionItem;
  result: DecideResult;
}

export interface DecideBulkBody {
  ids: string[];
  decision: "substitute" | "cancel" | "reject";
  /** W1 F4: only with `cancel` - one kind for the whole pack (default `centre`). */
  cancellationKind?: CancellationKind;
  teacherId?: string | null;
  reason?: string | null;
  note?: string | null;
}

export interface BulkSkipped {
  id: string;
  code: string;
  message: string;
  conflicts?: TeacherConflict[];
  total?: number;
}

export interface DecideBulkOut {
  updated: number;
  items: SubstitutionItem[];
  skipped: BulkSkipped[];
  /** W1 (server R3): one row per decided request, in the order of `items`, with what the server said about it (a holiday instead of «по вине центра», a substitute released). */
  results?: Array<{ id: string; kind: string; cancellationKind?: StoredCancellationKind | null; warnings?: Array<{ code: string; message: string }> | null }>;
  warningsTotal?: number;
}

export interface AlreadyDecidedDetail extends OpsErrorDetail {
  item?: SubstitutionItem | null;
}

// ── additive fields of the existing answers ───────────────────────────────────

/** `substitutionRequest` of an occurrence / `substitutionRequests[<date>_<lessonId>]` of the journal. */
export interface SubstitutionRequestMark {
  id: string;
  status: SubstitutionStatus;
  reasonCode: SubstitutionReasonCode;
  teacherName?: string | null;
}

/** `substitutionOutcome` of the cancelled original of a lesson. */
export interface SubstitutionOutcome {
  kind: "rescheduled" | "cancelled";
  movedTo?: SubstitutionMovedTo | null;
}

/** The roster of the lesson of a substitute (`lessonRoster` of the journal): no phone, no diagnostics. */
export interface LessonRosterStudent {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  display_id?: string | null;
  class_level?: number | null;
}

/** `notices[]` of the attendance of a student: no reason, ever. */
export interface StudentNotice {
  lessonId: string;
  date: string;
  groupId: string;
  groupName: string;
  kind: "cancelled" | "rescheduled";
  movedTo?: SubstitutionMovedTo | null;
  /** PAY-F: the reason of the day off of the centre that cancelled the lesson («Хайит»); the reason of any other cancellation is never sent. */
  holiday?: string | null;
  /** #154: where the cancelled lesson was made up («Отработан → чт 06.11»); null / absent: it was not.  Never money. */
  madeUpBy?: MadeUpRef | null;
}
