/**
 * The words a person reads for a text that the database keeps in Russian and that the server gives back untranslated, because it is compared
 * or sent back (`lib/server-texts`).  Anything else - what a person typed, what the server already said in the language of the reader - goes through as it is.
 */
import { TOPIC_STORED, WAITING_HELD_REASON, WAITING_REASON_STORED } from "./server-texts";

export function shownStored(value: string): string {
  switch (value.trim()) {
    case TOPIC_STORED: return "Занятие";
    case WAITING_REASON_STORED: return "Урока не было";
    case WAITING_HELD_REASON: return "Урок был: отмена не подтверждена";
    default: return value;
  }
}
