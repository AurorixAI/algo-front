// The shared pieces that the Uzbek words strained (UZ P1-Д): the same components the screens use, with the long Uzbek words, in a box of the width a phone gives them.
import React from "react";
import { createRoot } from "react-dom/client";
import { Chip, StatusChip } from "@/components/ui/chip";
import { DiagnosticStatusBadge } from "@/components/diagnostics/list-chrome";
import { Select } from "@/components/ui/select";
import { DotLine } from "@/components/ui/dot-line";

const w = window as any;
w.mountLayout = (width: number) => {
  createRoot(document.getElementById("root")!).render(
    <div style={{ width }} className="space-y-4 p-2">
      <div data-testid="box-reason" style={{ width: 132 }} className="border border-slate-200 p-1"><Chip tone="neutral" wrap testId="reason-chip">Almashtiruvchi chiqib ketdi</Chip></div>
      <div data-testid="box-state" className="border border-slate-200 p-1"><a href="#x" className="min-w-0 max-w-full"><StatusChip tone="ok" wrap testId="state-chip">{"31.12.2026 gacha toʻlangan · Oldindan toʻlov 2\u00a0592\u00a0000\u00a0soʻm"}</StatusChip></a></div>
      <div data-testid="box-badge" className="flex border border-slate-200 p-1"><DiagnosticStatusBadge tone="bg-emerald-50 text-emerald-700 border-emerald-200" dot="bg-emerald-500" testId="badge">Guruhga qoʻshilgan</DiagnosticStatusBadge></div>
      <div data-testid="box-select" className="border border-slate-200 p-1"><Select label="Guruh" placeholder="Guruhni tanlang yoki boʻsh qoldiring..." options={[{ value: "a", label: "9-A" }]} value="" onChange={() => {}} /></div>
      <div data-testid="box-dot" style={{ width: 260 }} className="border border-slate-200 p-1 text-sm font-semibold"><DotLine text="P159 Деньги · 29-oktabr, payshanba · 16:00–17:00" /></div>
    </div>,
  );
};
