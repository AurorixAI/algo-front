// UZ-С4 Б: the REAL OpeningsExcelDialog with the answer of the server (O09 + the notes of the file) in a real DOM.
import React from "react";
import { createRoot } from "react-dom/client";
import { OpeningsExcelDialog } from "@/components/payments/openings-dialogs";
import { normalizeImport } from "@/lib/openings";

const w = window as any;
w.mount = (answer: unknown) => {
  const root = createRoot(document.getElementById("root")!);
  root.render(<OpeningsExcelDialog state={{ phase: "ready", fileName: "ostatki.xlsx", report: normalizeImport(answer as never), error: null, notice: null, reasonForced: false }} reason="" onReason={() => {}} onApply={() => {}} onClose={() => {}} />);
};
