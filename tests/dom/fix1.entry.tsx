// FRONT-TAILS-2 FIX1: the pages and windows of the points 10 (the failure of a read is not «пусто»), mounted alone - the REAL components, the server answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import TeacherGroupsPage from "@/app/teacher/groups/page";
import { FormerStayPauses } from "@/components/students/former-stay-pauses";
import { RequestDialog } from "@/components/substitutions/request-dialog";
import ExamDraftPage from "@/app/teacher/exams/[id]/draft/page";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.__log = [] as string[];

w.mount = (name: string, user: Record<string, unknown> = { role: "teacher", org_role: "teacher" }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "Лид", last_name: "Тестов", full_name: "Лид Тестов", ...user } as never, isAuthenticated: true });
  const root = createRoot(document.getElementById("root")!);
  switch (name) {
    case "teacherGroups": root.render(<div className="mx-auto max-w-[1100px] p-4 md:p-8"><TeacherGroupsPage /></div>); break;
    case "formerPauses": root.render(<div className="mx-auto max-w-3xl p-4"><FormerStayPauses membershipId="m1" groupName="Алгебра 7" studentName="Каримов Фарход" onNotify={(text: string) => w.__log.push(`toast:${text}`)} /></div>); break;
    case "request":
      root.render(<RequestDialog open lesson={{ groupId: "g1", groupName: "Алгебра 7", lessonId: "l1", lessonDate: props.lessonDate ?? "2026-11-26", startTime: "10:00", endTime: "11:00" }} today={props.today ?? "2026-11-26"} viewerId="u1" onClose={() => w.__log.push("close")} onSent={() => w.__log.push("sent")} />);
      break;
    case "examDraft": w.__params = { id: "E1" }; w.__search = ""; root.render(<div className="mx-auto max-w-[1100px] p-4 md:p-8"><ExamDraftPage /></div>); break;
    default: break;
  }
};
