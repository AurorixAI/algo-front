// MONEY-ISSUED S-Y: the windows of the new places of the check of the money handed out in a real DOM - the REAL components, the server answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { CancelScheduledDialog } from "@/components/payments/membership-price";
import { GroupPriceCancelDialog } from "@/components/groups/group-price-cancel-dialog";
import { EditWeeklyLessonDialog, EndWeeklyLessonDialog } from "@/components/schedule/weekly-lesson-dialogs";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.__log = [] as string[];
const log = (text: string) => w.__log.push(text);

const OWNER = { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", role: "owner", org_role: "owner" };

w.mount = (name: string, user: Record<string, unknown> = {}, props: any = {}) => {
  useAuthStore.setState({ user: { ...OWNER, ...user } as never, isAuthenticated: true } as never);
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "cancelStudentPrice":
      root.render(<CancelScheduledDialog
        target={{ id: "row1", amount: 600000, valid_from: "2026-11-21", reason: "Договорённость с семьёй", created_by_name: "Владелец", created_at: null, is_current: false, is_future: true, changes: [] } as never}
        row={{ membership_id: "m-a", group_id: "ga", group_name: props.groupName ?? "Алгебра", is_active: true } as never}
        studentName={props.studentName ?? "Каримов Фарход"} label="сум/мес" onClose={() => log("close")} onConflict={() => log("conflict")} onSaved={() => log("saved")} />);
      break;
    case "cancelGroupPrice":
      root.render(<GroupPriceCancelDialog groupId="ga" groupName={props.groupName ?? "Алгебра"}
        target={{ id: "row1", amount: "600 000 сум/мес", since: "с 21.11.2026", status: "future", note: "План цены", author: "Владелец", changes: [] } as never}
        onClose={() => log("close")} onDone={() => log("done")} onRefused={() => log("refused")} />);
      break;
    case "editWeekly":
      root.render(<EditWeeklyLessonDialog lesson={props.lesson} siblings={[]} defaultEffectiveFrom={props.from ?? "2026-11-25"} onClose={() => log("close")} onSaved={() => log("saved")} />);
      break;
    case "endWeekly":
      root.render(<EndWeeklyLessonDialog lesson={props.lesson} defaultEffectiveFrom={props.from ?? "2026-11-25"} onClose={() => log("close")} onEnded={() => log("ended")} />);
      break;
    default:
      break;
  }
};
