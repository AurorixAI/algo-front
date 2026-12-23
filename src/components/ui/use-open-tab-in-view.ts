import { useEffect, type RefObject } from "react";

/** The open tab (`selector`) is brought into view in a sideways-scrolling bar of a phone: a link to the 4th tab opens scrolled to it.  `key` changes when the open tab or the widths of the labels do;
 *  `scroller` - the box that scrolls, when it is not the element of the `ref` itself. */
export function useOpenTabInView(ref: RefObject<HTMLElement | null>, selector: string, key: string, scroller?: string): void {
  useEffect(() => {
    const list = scroller ? ref.current?.querySelector<HTMLElement>(scroller) : ref.current;
    const tab = list?.querySelector<HTMLElement>(selector);
    if (!list || !tab || list.scrollWidth <= list.clientWidth) return;
    const start = tab.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
    list.scrollLeft = Math.max(0, start - (list.clientWidth - tab.offsetWidth) / 2);
  }, [ref, selector, key, scroller]);
}
