import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Lock, XCircle } from "lucide-react";

export type NoticeVariant = "info" | "warning" | "blocked" | "error" | "success" | "neutral";

/** One look per meaning (design system, wave 2): success = the outcome is as wanted, neutral = the outcome in grey («nothing happened», nothing lost), info = an explanation (nothing to do), warning = a decision is needed and the action stays possible, blocked = a lock with the way out in `action`, error = a refusal / a failure. */
const LOOK: Record<NoticeVariant, string> = {
  info: "border-info-200 bg-info-50 text-info-900",
  warning: "border-warning-200 bg-warning-50 text-warning-900",
  blocked: "border-warning-200 bg-warning-50 text-warning-900",
  error: "border-danger-200 bg-danger-50 text-danger-700",
  success: "border-success-200 bg-success-50 text-success-800",
  neutral: "border-slate-200 bg-slate-50 text-slate-800",
};
const ICON = { info: Info, warning: AlertTriangle, blocked: Lock, error: XCircle, success: CheckCircle2, neutral: Info } as const;
const ICON_TONE: Record<NoticeVariant, string> = { info: "text-info-700", warning: "text-warning-700", blocked: "text-warning-700", error: "text-danger-600", success: "text-success-600", neutral: "text-slate-500" };
/** The second line of a `prominent` notice (12 px, a tone lighter than the title). */
const SUB_TONE: Record<NoticeVariant, string> = { info: "text-info-900", warning: "text-warning-700", blocked: "text-warning-700", error: "text-danger-700", success: "text-success-700", neutral: "text-slate-600" };

/**
 * THE banner of the product: rounded 12, an icon of 16 px, an optional bold title, the text, an optional action (on the right from `sm`, under the text on a phone, full width, >= 40 px).
 * Rules: rights and locks are ONE notice over the list (not one per row); on a screen there is at most one warning; «nothing here» is not a Notice but an EmptyState.  `error` is `role="alert"`.
 */
export function Notice({ variant = "info", title, children, action, testId, className = "", id, compact = false, role, prominent = false }: {
  variant?: NoticeVariant;
  title?: ReactNode;
  children?: ReactNode;
  /** A control (usually a `Button secondary`) that resolves the notice: «Переоткрыть месяц». Required in spirit for `blocked`. */
  action?: ReactNode;
  testId?: string;
  className?: string;
  id?: string;
  /** Inside a dense block: tighter padding. */
  compact?: boolean;
  /** `alert` for what must be announced at once (a refusal), `note` for a standing sign; the default follows the variant. */
  role?: "alert" | "status" | "note";
  /** The outcome of a whole window («Готово: добавлено 24»): a 32 px icon, a bold title and a small second line, rounded 16, padding 16. */
  prominent?: boolean;
}) {
  const Icon = ICON[variant];
  return (
    <div
      id={id}
      role={role ?? (variant === "error" ? "alert" : "status")}
      data-testid={testId}
      data-variant={variant}
      className={`flex flex-col gap-2 border text-sm sm:flex-row sm:items-start sm:gap-3 ${prominent ? "rounded-2xl p-4" : `rounded-control ${compact ? "px-3 py-2" : "px-3 py-2.5"}`} ${LOOK[variant]}${className ? ` ${className}` : ""}`}
    >
      <div className={`flex min-w-0 flex-1 gap-2.5 ${prominent ? "items-center sm:gap-3" : "items-start"}`}>
        <Icon className={`shrink-0 ${prominent ? "h-8 w-8" : "mt-0.5 h-4 w-4"} ${ICON_TONE[variant]}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 leading-5">
          {title && <p className={prominent ? "font-bold" : "font-semibold"}>{title}</p>}
          {children && <div className={`${title ? (prominent ? "mt-0.5 text-xs leading-4" : "mt-0.5") : ""} ${prominent ? SUB_TONE[variant] : ""}`}>{children}</div>}
        </div>
      </div>
      {action && <div className="flex shrink-0 flex-col sm:flex-row [&>*]:max-sm:w-full">{action}</div>}
    </div>
  );
}
