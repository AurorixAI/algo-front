"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * `true` while the box scrolls (its content is taller than the box): a window, a list with a cap on its height.  Measured on every render and whenever the box or its first child changes size,
 * so a list that grows or shrinks (a fold opens) is read at once.  The soft edge of `SCROLL_EDGE` is drawn only while this is true.
 */
export function useOverflows(ref: RefObject<HTMLElement | null>): boolean {
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) { setScrolls(false); return undefined; }
    const measure = () => setScrolls(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  });
  return scrolls;
}
