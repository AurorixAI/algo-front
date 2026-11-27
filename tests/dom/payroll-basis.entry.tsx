// PAYROLL-MONTH B1 «Основа зарплаты»: the screens of the package in a real DOM - the REAL components, the server answered by the test through `route` (the answers are the server's own files,
// tests/fixtures/payrollBasis).  The owner's screens stand inside the frame of the product (the sidebar takes 240 px from 768 up); the teacher's is a phone-width column.
import React from "react";
import { createRoot } from "react-dom/client";
import { PayrollMonthPage } from "@/components/payroll/payroll-month-page";
import { PayrollSheetPage } from "@/components/payroll/payroll-sheet-page";
import { MyPayrollView } from "@/components/teacher/my-payroll-view";
import OwnerSettingsPage from "@/app/owner/settings/page";
import { useAuthStore } from "@/lib/store";

const w = window as any;

w.mount = (name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner" }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "Рустам", last_name: "Валиев", full_name: "Рустам Валиев", ...user } as never, isAuthenticated: true, org: null } as never);
  w.__search = props.search ?? "";
  const root = createRoot(document.getElementById("root")!);
  const owner = (node: React.ReactNode) => root.render(
    <div className="min-h-screen bg-background">
      <main className="min-w-0 p-4 md:p-8" style={{ marginLeft: window.innerWidth >= 768 ? 240 : 0 }}>{node}</main>
    </div>,
  );
  switch (name) {
    case "monthPage": owner(<PayrollMonthPage />); break;
    case "sheetPage": owner(<PayrollSheetPage sheetId={props.sheetId} />); break;
    case "settings": owner(<OwnerSettingsPage />); break;
    case "myPayroll": root.render(<div className="min-h-screen bg-background"><main className="min-w-0 p-4"><MyPayrollView /></main></div>); break;
    default: throw new Error(`no mount ${name}`);
  }
};
