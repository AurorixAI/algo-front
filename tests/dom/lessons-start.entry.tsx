// ALGO-95 (screens): «Начало занятий» in a real DOM - the REAL window, line and schedule of a group; the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { LessonsStartDialog } from "@/components/groups/lessons-start-dialog";
import { GroupScheduleOverview } from "@/components/groups/group-schedule-overview";
import { GroupAttendanceJournal } from "@/components/groups/group-attendance-journal";
import { parseLessonsStart } from "@/lib/lessons-start";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.__log = [] as string[];
const log = (text: string) => w.__log.push(text);

w.mount = (name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner", payments_access: true }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true } as never);
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "dialog": {
      const state = parseLessonsStart(props.state)!;
      root.render(
        <LessonsStartDialog
          open groupId="g1" groupName={props.groupName ?? "Математика 7А"} state={state} canOpenLink={props.canOpenLink !== false}
          onClose={() => log("close")} onSaved={(saved) => log(`saved:${saved.date}:${saved.text}`)} onChanged={() => log("changed")}
        />,
      );
      break;
    }
    case "schedule":
      root.render(<div className="mx-auto max-w-[1100px] p-4"><GroupScheduleOverview groupId="g1" groupName={props.groupName ?? "Математика 7А"} viewerRole={props.viewerRole ?? "owner"} archived={props.archived === true} teacherAssigned /></div>);
      break;
    case "journal":
      root.render(<div className="mx-auto max-w-[1100px] p-4"><GroupAttendanceJournal groupId="g1" {...(props.props ?? {})} /></div>);
      break;
    default:
      break;
  }
};
