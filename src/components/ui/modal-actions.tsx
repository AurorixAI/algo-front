import type { ReactNode, Ref } from "react";
import { Button } from "@/components/ui/button";

/** The layout of the footer row of a window that ends with `ModalActions` (the shared `Modal` puts the footer under the divider; the line «почему» sits over the buttons, so the footer is a column). */
export { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";

/** What the secondary button of a window says: «Отмена» - and «Не отменять» when the main one TAKES SOMETHING BACK («Отменить оплату», `undoes`; UX pack, rule 3).  The caller says it; the words of the label decide nothing. */
export function cancelLabelFor(undoes: boolean): string {
  return undoes ? "Не отменять" : "Отмена";
}

/**
 * The footer of EVERY window of the product (design system, wave 1; it grew out of `ConfirmFooter` of the money windows, UX pack rule 3):
 *  - the MAIN button names the action (and the sum, where there is one): «Внести 400 000 сум», «Включить в зарплату»; it is `primary` (flat blue) or, for what cannot be taken back, `danger`;
 *  - the secondary one is `ghost` and says «Отмена» («Не отменять» when the main one starts with «Отменить…», «Закрыть» when there is nothing to confirm, «Назад» in a step of a wizard);
 *  - a main button that is off ALWAYS has the line «почему» over the footer (`why`) - never a mute disabled button;
 *  - from `sm` the buttons stand on the right, on a phone one under another, the main one on top, 44 px high.  Labels that do not fit into one row (Uzbek: «Qarorni olib tashlash va qarzni tasdiqlash») wrap the same way - the main one on top, never out of the window.  The ghost button gives its invisible left padding (16 px) to the row (`sm:-ml-4`): the longest Russian pair («Отменить цену и подтвердить долг» / «Не отменять») stays in one row.
 * `submitFor`: the id of the `<form>` the main button sends (a window with a form); without it the button calls `onPrimary`.
 */
export function ModalActions({
  primary, onPrimary, submitFor, tone = "primary", undoes = false, disabled = false, busy = false, why = null, whyId = "confirm-why", whyStrong = false, onCancel, cancelLabel, cancelDisabled, cancelRef, testId, icon, extra, leading,
}: {
  /** The main button; `null` - a window with nothing to confirm (a refusal, an information): only the secondary button, «Закрыть». */
  primary: string | null;
  onPrimary?: () => void;
  submitFor?: string;
  tone?: "primary" | "danger";
  /** The main button takes an action back («Отменить оплату», «Отменить экзамен»): the way out is «Не отменять», not «Отмена». */
  undoes?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** Why the main button is off (shown over the buttons while it is off). */
  why?: string | null;
  /** The `id` and `data-testid` of that line (the button points at it with `aria-describedby`). */
  whyId?: string;
  /** ALGO-82 39.10: the line is of the main secondary level of the text (`slate-700`) - for a reason the person must see (a payment that cannot be sent); the others stay `slate-600`. */
  whyStrong?: boolean;
  /** Absent: a window with ONE button («Готово» after a result); there is no way out to offer. */
  onCancel?: () => void;
  cancelLabel?: string;
  cancelDisabled?: boolean;
  /** For a window that puts the focus on its way out (a refusal that only says «Закрыть»). */
  cancelRef?: Ref<HTMLButtonElement>;
  testId?: string;
  icon?: ReactNode;
  /** A line over the buttons that is not a reason (a note of the window that has to stay by the button). */
  extra?: ReactNode;
  /** A control that stands at the left edge from `sm` («Вернуть группе», «Удалить файл»): a secondary way out that is not the cancel. */
  leading?: ReactNode;
}) {
  const cancelText = cancelLabel ?? (primary === null ? "Закрыть" : cancelLabelFor(undoes));
  return (
    <>
      {disabled && !busy && why && <p id={whyId} data-testid={whyId} className={`text-xs sm:text-right ${whyStrong ? "text-slate-700" : "text-slate-600"}`}>{why}</p>}
      {extra}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap-reverse sm:items-center sm:justify-end">
        {leading && <div className="flex flex-col sm:mr-auto sm:flex-row">{leading}</div>}
        {onCancel && (
          <Button ref={cancelRef} type="button" variant="ghost" onClick={onCancel} disabled={cancelDisabled ?? busy} data-testid="confirm-cancel" className="max-md:min-h-11 sm:-ml-4">
            {cancelText}
          </Button>
        )}
        {primary !== null && (
          <Button
            type={submitFor ? "submit" : "button"}
            form={submitFor}
            variant={tone}
            onClick={submitFor ? undefined : onPrimary}
            disabled={disabled}
            loading={busy}
            icon={icon}
            data-testid={testId}
            aria-describedby={disabled && why ? whyId : undefined}
            className="max-md:min-h-11 max-md:whitespace-normal max-md:text-center max-md:[text-wrap:balance]"
          >
            {primary}
          </Button>
        )}
      </div>
    </>
  );
}
