// ALGO-72 А11: the REAL window «Изменить постоянное расписание» in a real DOM (the server is played by the test through `route`).
import React from "react";
import { createRoot } from "react-dom/client";
import { EditWeeklyLessonDialog } from "@/components/schedule/weekly-lesson-dialogs";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.mount = (lesson: any, siblings: any[]) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", role: "owner", org_role: "owner" } as never, isAuthenticated: true } as never);
  createRoot(document.getElementById("root")!).render(<EditWeeklyLessonDialog lesson={lesson} siblings={siblings} defaultEffectiveFrom="2027-02-01" onClose={() => {}} onSaved={() => {}} />);
};
