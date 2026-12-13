// READY-1 ALGO-80 (the window of the import): the REAL ImportModal in a real DOM - the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { ImportModal } from "@/components/import/import-modal";
import { ConfirmHost } from "@/components/ui/confirm-host";

const w = window as any;
w.mount = () => {
  const root = createRoot(document.getElementById("root")!);
  root.render(<><ImportModal open onClose={() => { w.__closed = true; }} onImported={() => { w.__imported = (w.__imported ?? 0) + 1; }} /><ConfirmHost /></>);
};
