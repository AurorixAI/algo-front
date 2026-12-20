// ALGO-101 (screens): «Оплата с» in the card of a student - the REAL block «Оплаты по группам» with its line and the window «Исправить „Оплату с“»; the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { StudentPaymentsBlock } from "@/components/students/student-payments-block";
import { usePaymentsSummary } from "@/lib/payments-summary";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.__log = [] as string[];

w.mount = (_name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner", payments_access: true }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true } as never);
  // the summary of the money: the block asks for money only while it says «available»; its reads are counted
  usePaymentsSummary.setState({ available: true, loaded: true, periodMode: "calendar", refresh: async () => { w.__log.push("summary"); } } as never);
  const root = createRoot(document.getElementById("root")!);
  const groups = (props.groups ?? [{ id: "g1", name: "Математика 7А" }]) as Array<{ id: string; name: string }>;
  root.render(
    <div className="mx-auto max-w-[1000px] p-4">
      <StudentPaymentsBlock
        profile={{ student: { id: "st1", full_name: props.studentName ?? "Каримова Лола", status: "active" }, groups: groups.map((g) => ({ membership_id: `m-${g.id}`, group_id: g.id, joined_at: "2027-01-05T00:00:00" })) } as never}
        paymentsBasePath="/owner/payments"
        groupsBasePath="/owner/groups"
        isTeacher={Boolean(props.isTeacher)}
        refreshKey="k"
      />
    </div>,
  );
};
