// LESSON-TAILS: the two pages of the teacher (the dashboard «Расписание на сегодня», the schedule «Посещаемость сегодня») in a real DOM - the REAL pages, the server answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import TeacherDashboardPage from "@/app/teacher/dashboard/page";
import TeacherSchedulePage from "@/app/teacher/schedule/page";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.mount = (name: string, user: Record<string, unknown> = { role: "teacher", org_role: "teacher" }) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true });
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "dashboard":
      root.render(<TeacherDashboardPage />);
      break;
    case "schedule":
      root.render(<TeacherSchedulePage />);
      break;
    default:
      throw new Error(`unknown mount ${name}`);
  }
};
