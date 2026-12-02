"use client";

import { useRef, useState } from "react";
import { Check } from "lucide-react";
import { orgApi } from "@/lib/api";
import { newIdempotencyKey } from "@/lib/idempotency-key";
import { formatMoney } from "@/lib/payments";
import { clipRemarkText, REMARK_MAX, remarkCounter, remarkMark, remarkOf, remarkStateParts, remarkTextOk, refusalOf, type ProfileRemark, type RemarkRefusal } from "@/lib/lesson-remarks";
import { lessonChoices, NO_LESSON_VALUE, remarkTitle } from "@/lib/lesson-remarks-view";
import type { MyPayrollProfile } from "@/lib/my-payroll-profile";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { Notice } from "@/components/ui/notice";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

/** The id the quiet block of remarks is found by. */
export const REMARKS_ID = "my-remarks";

/** What the window says while the server's limit of the day is used up and the profile says so before any try (`remarks_left_today` is 0): the server's own phrase comes with its refusal. */
export const LIMIT_TEXT = "Предел замечаний на сегодня исчерпан. Попробуйте завтра.";

/** The short mark of a remark under its lesson: «замечание отправлено» (quiet) / «замечание разобрано» (the main tone, a tick) - no text, no reply: a long answer must not grow the row of a lesson; it is read in the block «Замечания». */
export function RemarkTrace({ remark }: { remark: ProfileRemark }) {
  const done = remark.status === "resolved";
  return (
    <p className={`flex min-w-0 items-center gap-1 text-xs leading-5 ${done ? "font-medium text-slate-800" : "text-slate-600"}`} data-testid="my-remark-trace" data-status={remark.status}>
      {done && <Check className="h-3 w-3 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 break-words">{remarkMark(remark)}</span>
    </p>
  );
}

/** The state of a remark in the block: «Замечание отправлено 26.11» - quiet; «✓ Разобрано 27.11» - the main tone with a small tick (no fill), the date small; the answer of the centre is a line of its own (the owner's words, as TEXT). */
function RemarkState({ remark }: { remark: ProfileRemark }) {
  const state = remarkStateParts(remark);
  return (
    <>
      <p className="flex min-w-0 flex-wrap items-center gap-x-1.5" data-testid="my-remark-state" data-status={remark.status}>
        {state.done && <Check className="h-3.5 w-3.5 shrink-0 text-slate-900" aria-hidden="true" />}
        <span className={state.done ? "text-sm font-medium text-slate-900" : "text-xs text-slate-600"}>{state.label}</span>
        {" "}{/* a real space between the words and the day (a flex container does not draw it, the gap does: copying and a screen reader read «отправлено 11.12») */}
        <span className="text-xs text-slate-600" data-testid="my-remark-day">{state.day}</span>
      </p>
      {state.reply && <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-slate-800" data-testid="my-remark-reply">{state.reply}</p>}
    </>
  );
}

/** «Нашли неточность? Сообщить центру» - ONE quiet line on the page (never in the rows of the lessons); the window chooses the lesson. */
export function RemarkLink({ onOpen }: { onOpen: () => void }) {
  return (
    <p className="text-sm text-slate-600" data-testid="my-remark-line">
      Нашли неточность?{" "}
      <button type="button" onClick={onOpen} data-testid="my-remark-link" className="-mx-1 inline-flex min-h-[44px] items-center px-1 md:min-h-6 rounded-lg font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 max-sm:min-h-[44px]">Сообщить центру</button>
    </p>
  );
}

/** «Замечания · N»: ALL the remarks of the month, the newest first - the one place where the answers are read.  A row: the lesson of the snapshot («Математика 7 · пн, 20.11 · 17:00») or «Урока нет в списке», the text, the state. */
export function MyPayrollRemarks({ items }: { items: ProfileRemark[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="my-remarks-title" id={REMARKS_ID} data-testid="my-remarks" className="space-y-2">
      <h2 id="my-remarks-title" className="text-base font-semibold text-slate-900">{`Замечания · ${items.length}`}</h2>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-card border border-slate-200 bg-white">
        {items.map((remark) => (
          <li key={remark.id} data-testid="my-remark-row" data-status={remark.status} className="grid gap-1 px-4 py-3">
            <p className="min-w-0 break-words text-sm font-medium text-slate-900" data-testid="my-remark-title">{remarkTitle(remark)}</p>
            <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-slate-800" data-testid="my-remark-text">{remark.text}</p>
            <RemarkState remark={remark} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The window «Сообщить о неточности» (frames П6б, П6в, П6е): the lesson of the month (the lessons of the groups and «Не вошли», each with where it is now; a lesson that cannot be written about says the server's phrase;
 * the last choice is «Урока нет в списке»), «Что не так» (3-500 with a counter).  ONE `Idempotency-Key` per opening: a double press and a repeat after a lost answer are one remark; a refusal says the server's words in the
 * window and the window stays open; the limit of the day leaves only «Закрыть».  Success closes it and the profile is read again.
 */
export function RemarkDialog({ profile, onClose, onSent }: { profile: MyPayrollProfile; onClose: () => void; onSent: () => void }) {
  const [choice, setChoice] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<RemarkRefusal | null>(null);
  const key = useRef(newIdempotencyKey());
  const sending = useRef(false);
  const choices = lessonChoices(profile, formatMoney);
  const picked = choices.find((item) => item.value === choice && !item.disabled) ?? null;
  const limit = refusal?.limit === true || profile.remarksLeftToday === 0;
  const ready = Boolean(picked) && remarkTextOk(text);
  const why = !picked ? "Выберите урок" : !remarkTextOk(text) ? "Опишите, что не так: от 3 знаков" : null;

  const send = async () => {
    if (!picked || !remarkTextOk(text) || sending.current) return;
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const body = picked.value === NO_LESSON_VALUE
        ? { month: profile.month, text: text.trim() }
        : { month: profile.month, group_id: picked.groupId, date: picked.date, lesson_id: picked.lessonId, text: text.trim() };
      const answer = await orgApi.createMyPayrollRemark(body, key.current);
      if (!remarkOf(answer)) throw Object.assign(new Error("Сервис ответил непонятно. Повторите попытку."), { status: 0 });
      onSent();
      onClose();
    } catch (cause) {
      setRefusal(refusalOf(cause));
      // ONE key per opening of the window (the server keeps a key only for a remark it wrote: a refusal leaves nothing behind, a repeat after a break of the net or a 5xx is the same remark)
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Сообщить о неточности"
      onClose={onClose}
      busy={busy}
      footer={limit ? <ModalActions primary={null} onCancel={onClose} /> : <ModalActions primary="Отправить" onPrimary={() => void send()} onCancel={onClose} disabled={!ready} busy={busy} why={why} testId="my-remark-send" />}
    >
      <div className="space-y-4" data-testid="my-remark-dialog">
        {limit ? (
          <Notice variant="info" testId="my-remark-limit">{refusal?.limit ? refusal.message : LIMIT_TEXT}</Notice>
        ) : (
          <>
            {refusal && <Notice variant="error" testId="my-remark-refusal">{refusal.message}</Notice>}
            <div data-initial-focus>
              <label htmlFor="my-remark-lesson" className="mb-1.5 block text-sm font-medium text-slate-700">Урок</label>
              <Select
                id="my-remark-lesson"
                testId="my-remark-lesson"
                value={choice}
                placeholder="Выберите урок"
                options={choices.map((item) => ({ value: item.value, label: item.label, sublabel: item.sublabel || undefined, disabled: item.disabled }))}
                onChange={(event) => setChoice(event.target.value)}
              />
            </div>
            <Textarea
              label="Что не так"
              rows={4}
              value={text}
              onChange={(event) => setText(clipRemarkText(event.target.value))}
              hint={remarkCounter(text)}
              data-testid="my-remark-text-field"
              data-max={REMARK_MAX}
            />
          </>
        )}
      </div>
    </Modal>
  );
}
