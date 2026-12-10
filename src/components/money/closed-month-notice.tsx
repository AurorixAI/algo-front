import { useEffect, useRef } from "react";
import Link from "next/link";
import { Notice } from "@/components/ui/notice";

/** A field the person types text into (a checkbox, a button, a date picker button are not). */
function isTextField(element: HTMLElement): boolean {
  if (element instanceof HTMLTextAreaElement) return true;
  return element instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit", "reset", "file", "range", "color"].includes(element.type);
}

/** The pause after the end of a press before the window scrolls to the plate (Э14): longer than the gap between the touch and its click, well under the 500 ms of the contract. */
const SETTLE_MS = 250;

/** The link under the refusal «месяц закрыт»: the sheet of the teacher for that month has «Переоткрыть». */
export const OPEN_SHEET_LABEL = "Открыть ведомость";

/**
 * ALGO-70: the refusal «месяц закрыт» (409 `PERIOD_CLOSED {message, can_reopen, sheetId}`) in the windows of a price, of a kind of lessons and in the card of a series: ONE plate, the words of the
 * server whole in the usual weight (no bold title, no frame in a frame), and - only when the server says `can_reopen` and names the sheet - the link «Открыть ведомость» under the text.
 * Without `can_reopen` there is no link: the sentence says who reopens the month.  The screen prints the sentence as it came and does not build one.
 */
export function ClosedMonthNotice({ message, canReopen, sheetId, className = "" }: { message: string; canReopen: boolean; sheetId: string | null; className?: string }) {
  const text = /[.!?]$/.test(message.trim()) ? message.trim() : `${message.trim()}.`;
  // fix-stage Э4: the plate appears at the end of a window that scrolls inside (a phone): the last line of it (the link, else the text) is brought into view with no action of the person.
  // Э12: while the person types into a text field of that window the window does not jump (the plate goes and comes back after every pause in the typing, and on a phone the field would
  // leave the view each time): it scrolls ONCE, when the field loses the focus and the plate is still there.  A focus that is not in a text field (a button pressed, a date picked): at once.
  const tail = useRef<HTMLElement | null>(null);
  const keepTail = (element: HTMLElement | null) => { if (element) tail.current = element; };
  useEffect(() => {
    const last = tail.current;
    if (!last) return undefined;
    const bringIntoView = () => { if (last.isConnected) last.scrollIntoView({ block: "nearest" }); };
    const focused = document.activeElement;
    const dialog = last.closest('[role="dialog"]');
    // a field that opens a picker (the date field: aria-haspopup) is not typed in the way a price is: the focus comes back to it after the choice, and the plate must show then
    const typing = focused instanceof HTMLElement && isTextField(focused) && !focused.hasAttribute("aria-haspopup") && Boolean(dialog?.contains(focused));
    if (!typing) { bringIntoView(); return undefined; }
    // Э14: the field loses the focus at the MOUSEDOWN of a press (a touch: just before the click): a scroll right then moves the target from under the finger and the press is lost.  So after the
    // blur the window waits until the press is over (the pointer is up and a short pause has passed); a picker opened by that press (aria-expanded) holds the scroll until it is closed.
    let pressed = false;
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      clearTimeout(timer);
      focused.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
      document.removeEventListener("keyup", schedule, true);
    };
    const fire = () => {
      if (pressed || dialog?.querySelector('[aria-expanded="true"]')) return;   // the next end of a press or a key re-arms it
      finish();
      bringIntoView();
    };
    function schedule() { if (!left) return; clearTimeout(timer); timer = setTimeout(fire, SETTLE_MS); }
    function onBlur() { left = true; schedule(); }
    function onDown() { pressed = true; clearTimeout(timer); }
    function onUp() { pressed = false; schedule(); }
    focused.addEventListener("blur", onBlur);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    document.addEventListener("keyup", schedule, true);
    return finish;
  }, [text, canReopen, sheetId]);
  return (
    <Notice variant="blocked" role="alert" testId="closed-month-notice" className={className}>
      <span ref={keepTail} className="[overflow-wrap:anywhere]" data-testid="closed-month-message">{text}</span>
      {canReopen && sheetId && (
        <Link ref={keepTail} href={`/owner/payroll/${encodeURIComponent(sheetId)}`} data-testid="closed-month-open-sheet" className="mt-1 block w-fit font-medium max-md:flex max-md:min-h-[44px] max-md:items-center text-primary-700 hover:underline">{OPEN_SHEET_LABEL}</Link>
      )}
    </Notice>
  );
}
