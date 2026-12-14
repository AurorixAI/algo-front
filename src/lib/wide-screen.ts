/**
 * The ONE rule of «a keyboard is not in the way» (Б11.39 Э7): a window puts the focus in its first field only on a wide screen; below `sm` (a phone) it does not - the keyboard would cover what the window says.
 * Used by the window of a pause and (S-W W4) the window of a refund.
 */
export const WIDE_QUERY = "(min-width: 640px)";

export function isWideScreen(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
}
