// TEACHER-PAYROLL step 1: «Моя зарплата» of a teacher in a real DOM - the REAL components, the server answered by the test through `route`.  `window.__search` is the address (`month=2026-11` opens the profile);
// the page stands in the column of the product: a phone-width main with the padding of the layout, the sidebar takes 240 px from 768 up.
import React from "react";
import { createRoot } from "react-dom/client";
import { MyPayrollView } from "@/components/teacher/my-payroll-view";
import { useAuthStore } from "@/lib/store";

const w = window as any;

w.mount = (search = "", user: Record<string, unknown> = { role: "teacher", org_role: "teacher" }) => {
  useAuthStore.setState({ user: { id: "u1", email: "k@e.c", first_name: "Камол", last_name: "Эргашев", full_name: "Камол Эргашев", ...user } as never, isAuthenticated: true, org: null } as never);
  w.__search = search;
  const root = createRoot(document.getElementById("root")!);
  root.render(
    <div className="min-h-screen bg-background">
      <main className="min-w-0 p-4 md:ml-[240px] md:p-8"><MyPayrollView /></main>
    </div>,
  );
};
