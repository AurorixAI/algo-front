// «Новый ученик» (ALGO-80: the failed link of the diagnostic, frame n3): the REAL page in a real DOM - the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import NewStudentPage from "@/app/admin/students/new/page";

const w = window as any;
w.mount = () => {
  createRoot(document.getElementById("root")!).render(<NewStudentPage />);
};
