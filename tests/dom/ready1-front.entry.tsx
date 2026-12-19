// READY-1 (ALGO-74), part Ф: the REAL pages whose buttons wait for a busy server - the exam hub (print PDFs), the draft (preview), and the api layer.
import React from "react";
import { createRoot } from "react-dom/client";
import ExamHubPage from "@/app/teacher/exams/[id]/page";
import ExamDraftPage from "@/app/teacher/exams/[id]/draft/page";
import { examsApi } from "@/lib/api";
import { ConfirmHost } from "@/components/ui/confirm-host";

const w = window as any;
w.examsApi = examsApi;
w.mountHub = (id: string) => {
  w.__params = { id };
  createRoot(document.getElementById("root")!).render(<><ExamHubPage /><ConfirmHost /></>);
};
w.mountDraft = (id: string) => {
  w.__params = { id };
  createRoot(document.getElementById("root")!).render(<ExamDraftPage />);
};
