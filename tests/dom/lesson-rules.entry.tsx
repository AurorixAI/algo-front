// LESSON-RULES: the screens of the package in a real DOM - the REAL components, the server answered by the test through `route` (the answers are the server's own files, tests/fixtures/lessonRules).
import React from "react";
import { createRoot } from "react-dom/client";
import { SubstitutionsPage } from "@/components/substitutions/substitutions-page";
import { useAuthStore } from "@/lib/store";
import { TeacherRequestsBlock } from "@/components/substitutions/teacher-requests-block";
import { NextActionCard } from "@/components/teacher/next-action-card";
import { LessonRulesSection } from "@/components/settings/lesson-rules-section";
import { LessonCancelPanel } from "@/components/substitutions/lesson-cancel-panel";
import { LessonPanelError } from "@/components/attendance/lesson-panel-error";
import { SheetWaitingNotice } from "@/components/groups/sheet-waiting-notice";
import { SheetTodoBlock } from "@/components/payroll/sheet-todo";
import { sheetTodoItems } from "@/lib/payroll";
import { GroupAttendanceJournal } from "@/components/groups/group-attendance-journal";
import { lessonFromAttendanceAction, useTeacherLessonPanel } from "@/lib/use-teacher-lesson-panel";
import { TeacherLessonPanelView } from "@/components/teacher/lesson-panel";
import { DaysOffPanel } from "@/components/schedule/days-off-panel";

/** The panel of a lesson of the schedule of a teacher (the one hook and the one picture of the dashboard and of the schedule), opened on `props.lesson`; the lessons come from the real answer of the schedule. */
function PanelProbe({ lesson, groups, user, missedAction = null }: { lesson: any; groups: any[]; user: any; missedAction?: any }) {
  const panel = useTeacherLessonPanel<any>({
    businessDate: "2026-11-26", groups, user, todayLessons: [], statusOfToday: () => "scheduled", hasSavedMarks: () => false,
    openActions: [], setOpenActions: () => undefined, openActionsKnown: true, retryOpenActions: () => undefined, lessonFromAction: lessonFromAttendanceAction,
    onWritten: () => undefined, notifyRefusal: (notice: string, reason: string) => w.__log.push(`refused:${notice}:${reason}`), onMissedCancelled: (notes: string[]) => w.__log.push(`missed-cancelled:${notes.join("|")}`),
    onCancellationWithdrawn: (text: string) => w.__log.push(`withdrawn:${text}`), reloadLessons: () => w.__log.push("lessons-reloaded"),
  } as never);
  const opened = React.useRef(false);
  React.useEffect(() => { if (!opened.current) { opened.current = true; if (missedAction) panel.openMissedLesson(missedAction); else panel.openLesson(lesson); } }, [lesson, missedAction, panel]);
  return <div data-testid="panel-host"><TeacherLessonPanelView panel={panel} user={user} onChanged={() => undefined} onMoved={() => undefined} /></div>;
}

const w = window as any;
w.__log = [] as string[];

/**
 * The sheet inside a parent that draws again and again (a clock, a poll) and that, when the sheet says «уже решено» / a refused withdraw, reads its schedule again: the lesson is then NOT waiting any more and
 * the parent hands the sheet a NEW lesson object on every draw (as the real sheet of the journal does).  `window.__renders` counts the draws of the parent.
 */
function SheetParent({ moneyRight, canWithdraw, reportedBy, reportedByRole }: { moneyRight: boolean; canWithdraw: boolean; reportedBy?: string; reportedByRole?: string }) {
  const [kind, setKind] = React.useState<string>("unconfirmed");
  const [draws, setDraws] = React.useState(0);
  React.useEffect(() => { const timer = window.setInterval(() => setDraws((n) => n + 1), 40); return () => window.clearInterval(timer); }, []);
  w.__renders = draws;
  const reread = () => { w.__log.push("schedule-read"); void fetch("/auth/org/schedule-probe").catch(() => undefined).finally(() => setKind("centre")); };
  return (
    <div className="mx-auto max-w-sm p-4">
      <SheetWaitingNotice
        kind={kind} groupId="287049ea-7673-5f46-b17e-41e317fdd7f1" title="Математика 7" moneyRight={moneyRight}
        lesson={{ id: "lesson-mon", date: "2026-11-23", startTime: "10:00", endTime: "11:30", canWithdraw, reportedBy, reportedByRole }}
        onDecided={(outcome) => w.__log.push(`decided:${outcome}`)} onAlreadyDecided={reread} onWithdrawn={(text) => w.__log.push(`withdrawn:${text}`)} onWithdrawFailed={reread}
      />
    </div>
  );
}

w.mount = (name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner" }, props: any = {}) => {
  w.__user = { id: "u1", ...user };
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true });
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "substitutions":
      root.render(<SubstitutionsPage role={props.role ?? "owner"} />);
      break;
    case "teacher-block":
      root.render(<TeacherRequestsBlock refreshKey={0} onNewRequest={() => w.__log.push("new-request")} onChanged={() => w.__log.push("changed")} />);
      break;
    case "next-card":
      root.render(<NextActionCard step={props.step} hint={null} onOpenAction={() => w.__log.push("open-action")} onOpenLesson={() => w.__log.push("open-lesson")} onRetry={() => w.__log.push("retry")} />);
      break;
    case "cancel-panel":
      root.render(<div className="mx-auto max-w-sm rounded-3xl bg-white p-5 shadow-card"><p className="mb-3 text-base font-bold text-slate-900">Пропущенный урок</p><LessonCancelPanel autoFocus pastLesson consequence={props.consequence ?? null} waiting={props.waiting ?? null} date={props.date} reason={props.reason ?? ""} onReason={() => {}} busy={false} onConfirm={() => w.__log.push("confirm")} onBack={() => w.__log.push("back")} /></div>);
      break;
    case "rule-notice":
      root.render(<div className="mx-auto max-w-sm p-4"><LessonPanelError message={props.message} info={props.info === true} /></div>);
      break;
    case "sheet-waiting":
      root.render(<div className="mx-auto max-w-sm p-4"><SheetWaitingNotice kind={props.kind} groupId="287049ea-7673-5f46-b17e-41e317fdd7f1" title={props.title ?? "Математика 7"} lesson={{ id: "lesson-mon", date: "2026-11-23", startTime: "10:00", endTime: "11:30", ...(props.lesson ?? {}) }} moneyRight={props.moneyRight === true} onDecided={(outcome) => w.__log.push(`decided:${outcome}`)} onAlreadyDecided={() => w.__log.push("already-decided")} onWithdrawn={(text) => w.__log.push(`withdrawn:${text}`)} onWithdrawFailed={() => w.__log.push("withdraw-failed")} /></div>);
      break;
    case "sheet-waiting-parent":
      root.render(<SheetParent moneyRight={props.moneyRight === true} canWithdraw={props.canWithdraw === true} reportedBy={props.reportedBy} reportedByRole={props.reportedByRole} />);
      break;
    case "journal":
      root.render(<GroupAttendanceJournal groupId={props.groupId} students={props.students ?? []} canEdit adminMode={props.adminMode === true} groupName="Математика 7" viewerId={props.viewerId ?? null} initialMonth={props.month ?? "2026-11"} />);
      break;
    case "lesson-panel":
      root.render(<PanelProbe lesson={props.lesson} groups={props.groups} user={w.__user} missedAction={props.missedAction ?? null} />);
      break;
    case "lesson-rules":
      root.render(<div className="mx-auto max-w-3xl p-4"><LessonRulesSection /></div>);
      break;
    case "sheet-todo":
      root.render(<div className="mx-auto max-w-3xl p-4"><SheetTodoBlock items={sheetTodoItems({ counts: props.counts })} /></div>);
      break;
    case "days-off":
      root.render(<div className="mx-auto max-w-3xl p-4"><DaysOffPanel /></div>);
      break;
    default:
      throw new Error(`unknown mount ${name}`);
  }
};
