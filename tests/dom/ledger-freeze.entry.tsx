// LEDGER-FREEZE (screens): the windows of the part «Закрытые расчёты» in a real DOM - the REAL components, the server answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { AddLessonDialog } from "@/components/schedule/weekly-lesson-dialogs";
import { OneOffDecisionsBlock } from "@/components/substitutions/one-off-decisions";
import { MyPayrollWaitingOwner } from "@/components/teacher/my-payroll-waiting-owner";
import { normalizeProfile } from "@/lib/my-payroll-profile";
import { SeriesNotDecidedNotice } from "@/components/payroll/series-not-decided-notice";
import { IssuedDebtBlock } from "@/components/money/issued-debt-block";
import { issuedOf } from "@/lib/issued-debt";
import { StudentProfileView } from "@/components/students/student-profile-view";
import { GroupDetailView } from "@/components/groups/group-detail-view";
import { GroupScheduleOverview } from "@/components/groups/group-schedule-overview";
import { useToast } from "@/components/ui/toast";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.__log = [] as string[];
const log = (text: string) => w.__log.push(text);

/** «Замены → Дополнительные уроки ждут решения» with the REAL toast: what a person sees after «Решить». */
function SeriesBlock({ items, canDecide }: { items: any[]; canDecide: boolean }) {
  const { showToast, toastNode } = useToast();
  return (
    <div className="mx-auto max-w-[760px] p-4">
      <OneOffDecisionsBlock
        items={items} loading={false} error={null} canDecide={canDecide} rightLost={false} onRightLost={() => log("right-lost")} onRetry={() => log("retry")}
        onDecided={(id) => log(`decided:${id}`)} showToast={(text, type, details) => { log(`toast:${type}:${text}`); showToast(text, type, details); }}
      />
      {toastNode}
    </div>
  );
}

w.mount = (name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner" }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true } as never);
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "addLesson":
      root.render(<AddLessonDialog open group={{ id: "g1", name: props.groupName ?? "7-А Алгебра" }} teacherAssigned role={props.role ?? "manager"} siblings={[]} onClose={() => log("close")} onAdded={(summary) => log(`added:${summary.text}|${summary.closed}`)} />);
      break;
    case "series":
      root.render(<SeriesBlock items={props.items} canDecide={props.canDecide !== false} />);
      break;
    case "waitingOwner":
      root.render(<div className="mx-auto max-w-[760px] p-4"><MyPayrollWaitingOwner waiting={normalizeProfile(props.profile)?.waitingOwner ?? null} /></div>);
      break;
    case "seriesNotDecided":
      root.render(<div className="mx-auto max-w-[760px] p-4"><SeriesNotDecidedNotice message={props.message} /></div>);
      break;
    case "studentPage":
      w.__params = { id: props.id };
      root.render(<StudentProfileView />);
      break;
    case "groupPage":
      w.__params = { id: props.id };
      root.render(<GroupDetailView workspace="owner" />);
      break;
    case "scheduleHost":
      root.render(<div className="mx-auto max-w-[960px] p-4"><GroupScheduleOverview groupId="g1" groupName="7-А Алгебра" viewerRole="owner" teacherAssigned /></div>);
      break;
    case "issuedBlock":
      root.render(<div className="mx-auto max-w-[520px] p-4">{issuedOf(props.block) ? <IssuedDebtBlock block={issuedOf(props.block)!} studentKnown={props.studentKnown === true} /> : null}</div>);
      break;
    default:
      break;
  }
};
