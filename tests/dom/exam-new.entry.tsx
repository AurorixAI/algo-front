// The form «Создать экзамен» in a real DOM: the REAL page, the server answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import NewExamPage from "@/app/teacher/exams/new/page";

const w = window as any;
w.mountNewExam = () => {
  createRoot(document.getElementById("root")!).render(<NewExamPage />);
};
