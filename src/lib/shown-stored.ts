/**
 * The words a person reads for a text that the database keeps in Russian and that the server gives back untranslated, because it is compared
 * or sent back (`lib/server-texts`).  Anything else - what a person typed, what the server already said in the language of the reader - goes through as it is.
 */
import {
  CHANGED_FIELD_NAME, CHANGED_PREFIX, DAY_OFF_REASON, GROUP_ARCHIVED_REASON, LESSON_FINISHED_REASON, LESSON_SUBJECT, MOVED_REASON, SCHEDULE_CHANGED_REASON, TOPIC_STORED, WAITING_HELD_REASON,
  WAITING_REASON_STORED,
} from "./server-texts";

const FIELD_SHOWN: Readonly<Record<string, string>> = {
  dayOfWeek: "день недели", startTime: "время занятия", endTime: "время занятия", room: "аудиторию", format: "формат проведения", topic: "тему занятия", color: "цветовую метку",
};

/** «Изменены: день недели, аудиторию» in the language of the reader; `null` when a name is not one of ours (then a person typed it). */
function changedFields(value: string): string | null {
  const shown = value.slice(CHANGED_PREFIX.length).split(", ").map((name) => Object.keys(CHANGED_FIELD_NAME).find((key) => CHANGED_FIELD_NAME[key] === name));
  return shown.every((key) => key !== undefined) ? `Изменены: ${shown.map((key) => FIELD_SHOWN[key as string]).join(", ")}` : null;
}

export function shownStored(value: string): string {
  const text = value.trim();
  switch (text) {
    case TOPIC_STORED: return "Занятие";
    case LESSON_SUBJECT: return "Математика";
    case WAITING_REASON_STORED: return "Урока не было";
    case WAITING_HELD_REASON: return "Урок был: отмена не подтверждена";
    case LESSON_FINISHED_REASON: return "Урок завершён";
    case GROUP_ARCHIVED_REASON: return "Группа архивирована";
    case SCHEDULE_CHANGED_REASON: return "Изменено постоянное расписание";
  }
  if (text.startsWith(CHANGED_PREFIX)) return changedFields(text) ?? value;
  const dayOff = DAY_OFF_REASON.exec(text);
  if (dayOff) return `Выходной (${dayOff[1]})`;
  const moved = MOVED_REASON.exec(text);
  if (moved) return `Перенесён на ${moved[1]}, ${moved[2]}–${moved[3]}: ${moved[4]}`;
  return value;
}
