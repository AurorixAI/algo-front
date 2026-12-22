/**
 * The Russian texts that go TO the server (and into its database) or are compared with what lies there, in BOTH builds.
 * Every text of this file is `keep` in `i18n/uz/keep.json`: the Uzbek build does not translate it (UZ_SPEC §10 п. 1; the screen shows a person another string - a translated one).
 * A text that a person reads is never taken from here: it has its own constant in its own module.
 */

/** A dry run of a write needs a reason too (the server checks it like the real one); the person has not typed it yet. */
export const DRY_RUN_REASON = "Проверка последствий";

/** The reason that «Урок был» writes into the journal of the lesson (the restore needs one; the window does not ask the owner for it). */
export const WAITING_HELD_REASON = "Урок был: отмена не подтверждена";

/** ALGO schedules mathematics groups only: the stored subject is fixed, the form shows no choice of it. */
export const LESSON_SUBJECT = "Математика";

/** The reason the migration wrote for the prices students had before the group price existed: compared with the reason of the database (it is not a human's reason). */
export const SYSTEM_PRICE_REASON = "Цена до введения цены группы";

/** What the database holds as the reason of a teacher's «Урока не было» without words of his own: compared with the reason of the record. */
export const WAITING_REASON_STORED = "Урока не было";

/** What the server puts as the topic of a lesson that has none; the screen sends the topic back when a lesson is saved, so the server never translates it. */
export const TOPIC_STORED = "Занятие";

/** The reason of a change of the weekly schedule that nobody typed: written automatically by the names of the fields that were changed. */
export const CHANGED_FIELD_NAME: Readonly<Record<string, string>> = {
  dayOfWeek: "день недели", startTime: "время занятия", endTime: "время занятия", room: "аудиторию", format: "формат проведения", topic: "тему занятия", color: "цветовую метку",
};

/** The names (in Russian, for the reason) of the fields that were really changed; the same name once. */
export function changedFieldNames(keys: ReadonlyArray<string>): string[] {
  return Array.from(new Set(keys.map((key) => CHANGED_FIELD_NAME[key]).filter(Boolean)));
}

/** «Изменены: день недели, аудиторию» / «Изменено постоянное расписание» - the stored reason of a change nobody explained. */
export function automaticChangeReason(names: ReadonlyArray<string>): string {
  return names.length > 0 ? `${CHANGED_PREFIX}${names.join(", ")}` : SCHEDULE_CHANGED_REASON;
}
export const CHANGED_PREFIX = "Изменены: ";
export const SCHEDULE_CHANGED_REASON = "Изменено постоянное расписание";

/** The reasons that the servers write into the history of an exam (`exam_lifecycle_events.reason`) when a lesson ends, a group goes to the archive, a day off is set or a lesson is moved. */
export const LESSON_FINISHED_REASON = "Урок завершён";
export const GROUP_ARCHIVED_REASON = "Группа архивирована";
export const DAY_OFF_REASON = /^Выходной \(([\s\S]*)\)$/;
export const MOVED_REASON = /^Перенесён на (\d\d\.\d\d), (\d\d:\d\d)–(\d\d:\d\d): ([\s\S]*)$/;
