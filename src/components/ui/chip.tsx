import type { ReactNode } from "react";
import { chipClass, type ChipSize, type ChipTone } from "@/lib/chip-tone";

// the negative left margin is given back on the right: otherwise a `max-content` column is narrower than the chip by that margin and the chip sticks out of its cell.  Whole literals: Tailwind finds classes only so.
const LEAN: Record<ChipSize, string> = { sm: "-ml-[7px] mr-[7px]", md: "-ml-[9px] mr-[9px]", lg: "-ml-[13px] mr-[13px]" };

/**
 * IA audit F14: THE chip - a status, a tag, a count in a row.  One border, one palette (`ChipTone`), two sizes, two shapes; the classes were
 * typed by hand in about seventy places.  Pure markup (no hooks), so a server render and node:test show it as it is.
 */
export function Chip({ tone = "neutral", size = "md", pill = false, wrap = false, bleed, title, testId, className = "", children }: {
  tone?: ChipTone;
  size?: ChipSize;
  /** The text may go to a second line inside the chip (a word that is longer in another language); the default is one line. */
  wrap?: boolean;
  /** A rounded pill instead of a rounded rectangle. */
  pill?: boolean;
  /** In a cell of a table: the chip leans out to the left by its own frame and padding, so the TEXT of the chip stands on the same vertical as the line under it and the header of the column (the fill goes into the gap of the column). */
  bleed?: boolean;
  title?: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`${chipClass({ tone, size, pill, wrap })}${bleed ? ` ${LEAN[size]}` : ""}${className ? ` ${className}` : ""}`} title={title} data-testid={testId} data-kind="chip" data-bleed={bleed ? "" : undefined}>
      {children}
    </span>
  );
}

/**
 * A STATUS - something that changes («Оплачено», «Месяц открыт», «Долг 400 000 сум»): a pill, one line, an optional dot.  One tone per chip; the number goes AFTER the word.
 * `warn` only when somebody has to act; `ok` only for «сделано»; «открыт / закрыт / активна / запланирован» are `neutral` or `info`.
 */
export function StatusChip({ tone = "neutral", dot = false, wrap = false, bleed = false, title, testId, className = "", children }: {
  tone?: ChipTone;
  /** The text may go to a second line inside the chip (a long phrase in another language); the default is one line. */
  wrap?: boolean;
  /** A coloured dot before the word. */
  dot?: boolean;
  /** In a cell of a table: the chip leans out to the left by its frame and padding, so its TEXT stands on the vertical of the heading (see `Chip` `bleed`). */
  bleed?: boolean;
  title?: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`${chipClass({ tone, size: "md", pill: true, wrap })}${wrap ? "" : " whitespace-nowrap"}${bleed ? ` ${LEAN.md}` : ""}${className ? ` ${className}` : ""}`} title={title} data-testid={testId} data-kind="status" data-tone={tone}>
      {dot && <span aria-hidden="true" className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-current align-middle" />}
      {children}
    </span>
  );
}

/** An ATTRIBUTE - what stays («7 класс», «Группа», «Замена»): a 6 px rectangle, neutral or violet, never a status colour. */
export function Tag({ tone = "neutral", title, testId, className = "", children }: {
  tone?: Extract<ChipTone, "neutral" | "violet">;
  title?: string;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={`${chipClass({ tone, size: "md" })}${className ? ` ${className}` : ""}`} title={title} data-testid={testId} data-kind="tag" data-tone={tone}>
      {children}
    </span>
  );
}
