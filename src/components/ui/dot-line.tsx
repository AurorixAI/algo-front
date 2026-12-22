import { Fragment } from "react";

/**
 * A line of facts joined by « · » («7-А Алгебра · вт 27.10 · 16:00–17:00»): the first part (the name) wraps as usual, every other part (a date, a time) stays whole - a date never breaks at its hyphen
 * («29-/oktabr») and a time never breaks at its dash.  The line breaks between the parts.
 */
export function DotLine({ text }: { text: string }) {
  const [head, ...rest] = text.split(" · ");
  return (
    <>
      {head}
      {rest.map((part, index) => (
        <Fragment key={index}>{" · "}<span className="whitespace-nowrap">{part}</span></Fragment>
      ))}
    </>
  );
}
