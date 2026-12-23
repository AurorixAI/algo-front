"use client";

import { useRef } from "react";
import { SETTINGS_SECTIONS, settingsSectionHref, type SettingsSection as SectionKey } from "@/lib/settings-sections";
import { useOpenTabInView } from "@/components/ui/use-open-tab-in-view";

/** Left menu on a computer, scrolling tabs on a phone; the section is in the address (`?section=`). */
export function SectionNav({ sections, active, onSelect }: { sections: SectionKey[]; active: SectionKey; onSelect: (key: SectionKey) => void }) {
  const items = SETTINGS_SECTIONS.filter((section) => sections.includes(section.key));
  const listRef = useRef<HTMLUListElement | null>(null);
  useOpenTabInView(listRef, '[aria-current="page"]', `${active}|${items.length}`);
  return (
    <nav aria-label="Разделы настроек" className="min-w-0 md:sticky md:top-6 md:self-start">
      <ul ref={listRef} className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 md:flex-col md:overflow-visible md:bg-transparent md:p-0">
        {items.map(({ key, label }) => (
          <li key={key} className="shrink-0 md:shrink">
            <a
              href={settingsSectionHref(key)}
              aria-current={active === key ? "page" : undefined}
              onClick={(event) => { event.preventDefault(); onSelect(key); }}
              className={`block whitespace-nowrap rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors md:px-4 ${
                active === key
                  ? "bg-white text-slate-900 shadow-sm md:bg-slate-900 md:text-white"
                  : "text-slate-500 hover:text-slate-800 md:hover:bg-slate-100"
              }`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
