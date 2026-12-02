/**
 * TEACHER-PAYROLL step 2 (screens), «Сообщить о неточности»: THE reader of the answers of the server about the remarks of a teacher about his month.  Pure (no React): node:test loads it.
 *
 * Four answers are read here, each by a WHITE LIST of fields (LESSONS 95: nothing the server may add reaches the screen; a broken item is dropped, not made up):
 *  - `remarks[]` and `remarks_left_today` of the PROFILE of a month (the teacher's own remarks; the profile reader calls `remarkOf`);
 *  - the answer of `POST /auth/org/me/payroll/remarks` (one remark, 201 / 200 of a repeat) - the same item;
 *  - the OWNER's list `GET /auth/org/payroll/remarks?month=&teacher_id=` (`normalizeOwnerRemarks`) and the answer of `POST …/remarks/{id}/resolve` (one owner's item);
 *  - the signal over the months `GET /auth/org/payroll/remark-months` (`normalizeRemarkMonths`).
 * The screen adds no money and builds no sentence about money (LESSONS 143): «Сейчас в зарплате: …», the reasons of a refusal and the limit are the server's words; the screen builds only the quiet state line of a
 * remark («Замечание отправлено 02.12», «Разобрано 03.12: ответ») and the plural of the counter.  The text and the reply are TEXT (never markup: the screen prints them as text and keeps the line breaks).
 *
 * Contract: artifacts/analysis/TEACHER_PAYROLL_STEP2_SPEC.md (С1-С3, Э1-Э6); real answers: artifacts/money1-stage/.cache/teacher-payroll/s2-examples.json (copied to tests/fixtures/remarks/).
 */
import { formatDayMonthRu } from "./business-time";
import { pluralRu } from "./plural";
import { monthLabel } from "./ru-calendar";

export const REMARK_MIN = 3;
export const REMARK_MAX = 500;

export type RemarkStatus = "open" | "resolved";

/** A remark of the teacher, as the profile (and the answer of the creation) gives it: the lesson is the snapshot of the moment of writing; all of `groupId` / `date` / `lessonId` are null for «Урока нет в списке». */
export interface ProfileRemark {
  id: string;
  month: string;
  groupId: string | null;
  date: string | null;
  lessonId: string | null;
  /** The snapshot (it does not depend on whether the lesson or the group still lives). */
  groupName: string | null;
  start: string | null;
  end: string | null;
  text: string;
  status: RemarkStatus;
  /** The day it was sent (ISO). */
  sentOn: string;
  reply: string | null;
  /** The day it was closed (ISO); null while it is open. */
  resolvedOn: string | null;
}

/** «Сейчас в зарплате» of a lesson of the owner's list: the server's words (a sum of the lesson or the reason), `inPay` says which. */
export interface NowInPay {
  inPay: boolean;
  text: string;
}

export interface OwnerRemark extends ProfileRemark {
  authorId: string;
  authorName: string;
  /** null: the lesson is not in the profile of the month any more or there was none - the server says it in words in `text` (the lesson is gone) or sends null (no lesson at all). */
  nowInPay: NowInPay | null;
  /** Where the lesson lives in the journal; null: «Урока нет в списке». */
  lessonLink: { groupId: string; date: string; lessonId: string } | null;
}

export interface OwnerRemarks {
  month: string;
  teacherId: string;
  teacherName: string;
  openCount: number;
  /** Open first (the server's order is kept inside each part). */
  items: OwnerRemark[];
}

/** One month of the signal over the months: how many open remarks it holds. */
export interface RemarkMonth {
  month: string;
  open: number;
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** A string of the answer as it is (trimmed ends); null for empty and for what is not text.  Inner line breaks stay: the text is TEXT. */
const plain = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const whole = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.round(number)) : null;
};
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const day = (value: unknown): string | null => { const text = plain(value); return text && ISO_DAY.test(text) ? text : null; };

/** One remark; null when it is not a remark (no id, no month, no text, no state, no day of sending). */
export function remarkOf(value: unknown): ProfileRemark | null {
  const raw = record(value);
  const id = plain(raw?.id);
  const month = plain(raw?.month);
  const text = plain(raw?.text);
  const sentOn = day(raw?.sent_on);
  const status = raw?.status === "open" || raw?.status === "resolved" ? raw.status : null;
  if (!raw || !id || !month || !MONTH.test(month) || !text || !sentOn || !status) return null;
  const groupId = plain(raw.group_id);
  const date = day(raw.date);
  const lessonId = plain(raw.lesson_id);
  // all three or none (the server's rule): a half of a lesson is no lesson - the remark is told as «Урока нет в списке»
  const whole3 = groupId && date && lessonId;
  return {
    id, month, groupId: whole3 ? groupId : null, date: whole3 ? date : null, lessonId: whole3 ? lessonId : null, groupName: plain(raw.group_name), start: plain(raw.start), end: plain(raw.end),
    text, status, sentOn, reply: plain(raw.reply), resolvedOn: day(raw.resolved_on),
  };
}

export const remarksOf = (value: unknown): ProfileRemark[] => list(value).flatMap((item) => remarkOf(item) ?? []);

/** `remarks_left_today` of the profile: a whole number from 0; null when the server did not say. */
export const leftTodayOf = (value: unknown): number | null => whole(value);

function ownerRemarkOf(value: unknown): OwnerRemark | null {
  const base = remarkOf(value);
  const raw = record(value);
  const authorId = plain(raw?.author_id);
  if (!base || !raw || !authorId) return null;
  const now = record(raw.now_in_pay);
  const nowText = plain(now?.text);
  const link = record(raw.lesson_link);
  const linkGroup = plain(link?.group_id);
  const linkDate = day(link?.date);
  const linkLesson = plain(link?.lesson_id);
  return {
    ...base, authorId, authorName: plain(raw.author_name) ?? "",
    nowInPay: now && nowText ? { inPay: now.in_pay === true, text: nowText } : null,
    lessonLink: base.groupId && linkGroup && linkDate && linkLesson ? { groupId: linkGroup, date: linkDate, lessonId: linkLesson } : null,
  };
}

/** The answer of `POST …/remarks/{id}/resolve`: the closed remark. */
export const normalizeOwnerRemark = ownerRemarkOf;

/** The owner's list of the remarks of one teacher of a month; null when it is not such a list (the window shows a failure, never «замечаний нет»). */
export function normalizeOwnerRemarks(raw: unknown): OwnerRemarks | null {
  const item = record(raw);
  const month = plain(item?.month);
  const teacherId = plain(item?.teacher_id);
  if (!item || !month || !MONTH.test(month) || !teacherId || !Array.isArray(item.items)) return null;
  const items = item.items.flatMap((entry) => ownerRemarkOf(entry) ?? []);
  const open = items.filter((remark) => remark.status === "open");
  return {
    month, teacherId, teacherName: plain(item.teacher_name) ?? "", openCount: whole(item.open_count) ?? open.length,
    items: [...open, ...items.filter((remark) => remark.status !== "open")],
  };
}

/** The months with open remarks, oldest first; a month twice is kept once; a month with none is dropped.  null: not a list (no signal, nothing else breaks). */
export function normalizeRemarkMonths(raw: unknown): RemarkMonth[] | null {
  const items = record(raw)?.items;
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const months: RemarkMonth[] = [];
  for (const entry of items) {
    const item = record(entry);
    const month = plain(item?.month);
    const open = whole(item?.open);
    if (!month || !MONTH.test(month) || !open || seen.has(month)) continue;
    seen.add(month);
    months.push({ month, open });
  }
  return months.sort((a, b) => a.month.localeCompare(b.month));
}

/** The other months of the signal: the month that is open on the page is not repeated (its own remarks are in the rows). */
export const otherRemarkMonths = (months: ReadonlyArray<RemarkMonth> | null | undefined, current: string): RemarkMonth[] =>
  (months ?? []).filter((item) => item.month !== current && item.open > 0);

/** The parts of the line over the months: «Октябрь — 3» (the month to open and how many open remarks it holds), oldest first; the words are the screen's, the numbers the server's. */
export const remarkMonthParts = (months: ReadonlyArray<RemarkMonth> | null | undefined, current: string, today: string): Array<{ month: string; text: string }> =>
  otherRemarkMonths(months, current).map((item) => ({ month: item.month, text: `${monthLabel(item.month, today, true)} — ${item.open}` }));

// ── the words the screen builds ────────────────────────────────────────────────────────────────────

/** «1 замечание» / «2 замечания» / «5 замечаний» - the quiet counter of the row of a teacher. */
export const remarksCountText = (count: number): string => `${count} ${pluralRu(count, ["замечание", "замечания", "замечаний"])}`;

/** The state of a remark in the block «Замечания»: `done` (closed) is told in the main tone with a tick, a sent one quietly; the day is small; the reply of the centre (the owner's words, as they are) is a line of its own. */
export interface RemarkStateParts {
  done: boolean;
  label: string;
  day: string;
  reply: string | null;
}

export function remarkStateParts(remark: Pick<ProfileRemark, "status" | "sentOn" | "resolvedOn" | "reply">): RemarkStateParts {
  if (remark.status === "open") return { done: false, label: "Замечание отправлено", day: formatDayMonthRu(remark.sentOn), reply: null };
  return { done: true, label: "Разобрано", day: formatDayMonthRu(remark.resolvedOn ?? remark.sentOn), reply: remark.reply };
}

/** The short mark under a lesson: no day, no reply (a long reply must not grow the row of a lesson; it is read in the block «Замечания»). */
export const remarkMark = (remark: Pick<ProfileRemark, "status">): string => (remark.status === "open" ? "замечание отправлено" : "замечание разобрано");

/** The text of the field is long enough and not too long (3-500 letters, the ends are not counted; a letter is a letter, not a code unit). */
export const remarkLength = (text: string): number => Array.from(text.trim()).length;
export const remarkTextOk = (text: string): boolean => { const length = remarkLength(text); return length >= REMARK_MIN && length <= REMARK_MAX; };
/** What the counter under the field says: «80 из 500» (all that is typed, the ends too: the field is what the teacher sees). */
export const remarkCounter = (text: string): string => `${Array.from(text).length} из ${REMARK_MAX}`;
/** The field never takes more than the server does. */
export const clipRemarkText = (text: string): string => (Array.from(text).length > REMARK_MAX ? Array.from(text).slice(0, REMARK_MAX).join("") : text);

/** A refusal of the server, in its own words: the code and the phrase; `limit`: the limit of the day (429 `REMARK_LIMIT`) - the window has nothing more to offer than «Закрыть». */
export interface RemarkRefusal {
  code: string;
  message: string;
  limit: boolean;
}

export const REMARK_LIMIT_CODE = "REMARK_LIMIT";
/** Said only while the server has not given its own phrase (a network break has its own words from `api()`). */
export const REMARK_FALLBACK = "Не удалось отправить замечание. Повторите попытку.";
export const REMARK_RESOLVE_FALLBACK = "Не удалось закрыть замечание. Повторите попытку.";

/** The refusal of a thrown `ApiError` (`status`, `code`, `message` are the server's). */
export function refusalOf(cause: unknown, fallback = REMARK_FALLBACK): RemarkRefusal {
  const error = cause as { status?: number; code?: string; message?: string } | null;
  const code = typeof error?.code === "string" ? error.code : "";
  const message = typeof error?.message === "string" && error.message.trim() ? error.message.trim() : fallback;
  // the limit of the day is told by the CODE only: any other 429 (the general limiter of the rate) is an ordinary refusal - the form stays, a repeat is possible
  return { code, message, limit: code === REMARK_LIMIT_CODE };
}

/** The remark about this lesson is already there (`REMARK_EXISTS`), or the key was used for another remark (`IDEMPOTENCY_MISMATCH`): nothing to fix in the window. */
export const REMARK_EXISTS_CODE = "REMARK_EXISTS";
export const IDEMPOTENCY_MISMATCH_CODE = "IDEMPOTENCY_MISMATCH";
/** The calm line when the server took the remark but its answer cannot be read as one. */
export const REMARK_SENT_TEXT = "Замечание отправлено";
/** The calm line for a remark that is already there; the key is a technical word the teacher never sees. */
export const REMARK_ALREADY_TEXT = "Замечание по этому уроку уже отправлено";
/** The server's phrase for a lesson that has a remark waiting for the answer: said at once under the lesson that was just written about. */
export const REMARK_PENDING_TEXT = "По этому уроку замечание уже отправлено и ждёт ответа.";

/** The calm line for a refusal that means «it is already sent» (the server's own words for `REMARK_EXISTS`); null for any other refusal. */
export function alreadySentNote(cause: unknown): string | null {
  const error = cause as { code?: string; message?: string } | null;
  if (error?.code === REMARK_EXISTS_CODE) return typeof error.message === "string" && error.message.trim() ? error.message.trim() : REMARK_ALREADY_TEXT;
  return error?.code === IDEMPOTENCY_MISMATCH_CODE ? REMARK_ALREADY_TEXT : null;
}
