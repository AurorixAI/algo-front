"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { queryWith } from "@/lib/ia-links";
import { motion, AnimatePresence } from "framer-motion";
import { orgApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { staffDisplayName } from "@/lib/staff-name";
import { formatBusinessDate } from "@/lib/business-time";
import { rateItemLine, type PayrollRateItem } from "@/lib/payroll";
import { Users, Plus, Send, AlertCircle, X, Shield, Trash2, Mail, Clock, ShieldCheck, RotateCcw, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { DataLoadError, getDataLoadErrorMessage } from "@/components/ui/data-load-error";
import { useToast } from "@/components/ui/toast";
import { toastWithEffects } from "@/lib/money-effects";
import { TeacherRateDialog } from "@/components/payroll/rate-dialog";
import { RemoveMemberDialog, RoleToAdminNotes, type MemberAction } from "@/components/staff/remove-member-dialog";
import { StaffAccessMenu } from "@/components/staff/staff-access-menu";
import type { RowMenuItem } from "@/components/ui/row-menu";
import { PHONE_QUERY, useMediaQuery } from "@/lib/use-media-query";
import { InviteSentView } from "@/components/staff/invite-sent-view";
import { opsApi } from "@/lib/api";
import { errorMessageOf, opsErrorCode } from "@/lib/ops-errors";
import type { InvitationRow, InvitationSent, OrgMemberRow, RemovalImpact } from "@/lib/ops-b-types";
import {
  INVITE_ADMIN_HINT,
  INVITE_AGAIN_LABEL,
  INVITE_EXPIRED_BADGE,
  INVITE_NOT_SENT_TEXT,
  invitePollDelay,
  hasLettersOnTheirWay,
  inviteMailNote,
  INVITE_RESEND_LABEL,
  RESTORE_TITLE,
  inviteEmailError,
  inviteErrorText,
  inviteOutcomeText,
  inviteState,
  inviteValidUntilText,
  normalizeEmail,
  removedOnText,
  restoreConfirmText,
  sortInvitations,
} from "@/lib/staff-lifecycle";
import { Radio, SegmentedControl } from "@/components/ui/radio";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { Button } from "@/components/ui/button";

type Member = OrgMemberRow;
type Invitation = InvitationRow;

const roleConfig: Record<string, { label: string; pluralLabel: string; color: string; badge: string; icon: React.ElementType }> = {
  owner: { label: "Владелец", pluralLabel: "Владелец", color: "bg-violet-500", badge: "bg-violet-50 text-violet-700 border-violet-100", icon: ShieldCheck },
  admin: { label: "Администратор", pluralLabel: "Администраторы", color: "bg-blue-500", badge: "bg-blue-50 text-blue-700 border-blue-100", icon: Shield },
  teacher: { label: "Преподаватель", pluralLabel: "Преподаватели", color: "bg-emerald-400", badge: "bg-emerald-50 text-emerald-700 border-emerald-100", icon: Users },
};

/** Р4-2: the counter of a staff tab on a phone (hidden from sm up, where the brackets stand); no badge for zero. */
function StaffTabBadge({ count, active }: { count: number; active: boolean }) {
  if (count <= 0) return null;
  return <span data-testid="staff-tab-count" className={`rounded-md px-1.5 py-0.5 text-xs leading-none sm:hidden ${active ? "bg-primary-100 text-primary-700" : "bg-slate-200 text-slate-600"}`}>{count}</span>;
}

export default function OwnerTeachersPage() {
  // The page reads `?teacher=` (the link «Указать ставку» of «Зарплата»), so it needs a Suspense boundary above it.
  return (
    <Suspense fallback={null}>
      <OwnerTeachersContent />
    </Suspense>
  );
}

function OwnerTeachersContent() {
  const { org } = useAuthStore();
  const router = useRouter();
  const phone = useMediaQuery(PHONE_QUERY);
  const searchParams = useSearchParams();
  const { showToast, toastNode } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [formerMembers, setFormerMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invitation[]>([]);
  /** O2: the dialog of a removal (or of a role change that leaves groups without a teacher). */
  const [memberAction, setMemberAction] = useState<{ member: Member; action: MemberAction } | null>(null);
  const [roleTarget, setRoleTarget] = useState<Member | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Member | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [loading, setLoading] = useState(true);
  // FRONT-TAILS-2 В: the active staff and the invitations are the main data (without them a person is invited twice): a failed read is the error while nothing is shown, a bar over the data that are
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasData, setHasData] = useState(false);
  /** Payroll rates by teacher id (UX-2: the rate is set here, «Зарплата» only reads it). */
  const [rates, setRates] = useState<Record<string, PayrollRateItem>>({});
  const [rateTeacherId, setRateTeacherId] = useState<string | null>(null);
  const today = useMemo(() => formatBusinessDate(), []);
  const teacherParam = searchParams?.get("teacher") ?? null;
  /** The payroll month the link came from: the rate dialog starts the rate in it. */
  const monthParam = searchParams?.get("month") ?? null;
  
  // UI State
  // IA audit F34: the tab is in the address (`?tab=invites`, `?tab=former`); `?teacher=` (the rate dialog) stays next to it
  type StaffTab = "members" | "invites" | "former";
  const [activeTab, setActiveTab] = useState<StaffTab>(() => {
    const requested = searchParams?.get("tab");
    return requested === "invites" || requested === "former" ? requested : "members";
  });
  const selectTab = (next: StaffTab) => {
    setActiveTab(next);
    router.replace(queryWith(searchParams?.toString(), { tab: next === "members" ? null : next }), { scroll: false });
  };
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: "", org_role: "teacher" });
  const [saving, setSaving] = useState(false);
  /** The answer of «Пригласить» / «Отправить ещё раз» (K2-1, A1): the masked address and whether the letter left. There is no link to show. */
  const [sent, setSent] = useState<InvitationSent | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const resendBusy = useRef(false); // a second click before the repaint must not send a second letter (LESSONS 27)

  // K2-2 (G2): the letters go in the background; while one is on its way the list is read again every 2 s (2 s for the first 20 s, then every 5 s, at most 150 s: the server calls a lost letter failed after 120 s), so «Отправляем письмо…» turns
  // into «Письмо не ушло — отправьте ещё раз» (or disappears) without a reload.
  const pollSince = useRef<number | null>(null);
  const loadData = async () => {
    try {
      // the removed staff and the rates are auxiliary: their failure keeps what is on screen (null), the page is right without them
      const [m, former, inv, rateList] = await Promise.all([
        orgApi.listMembers(),
        orgApi.listMembers("removed").catch(() => null),
        orgApi.listInvitations(),
        orgApi.getPayrollRates(today.slice(0, 7)).catch(() => null),
      ]);
      // An older server ignores `status` and answers the active staff: the removed list is then not trusted.
      const activeRows = (Array.isArray(m) ? m : (m as any)?.items || []) as Member[];
      setMembers(activeRows.filter((row) => row.is_active !== false));
      if (former !== null) {
        const formerRows = (Array.isArray(former) ? former : (former as any)?.items || []) as Member[];
        setFormerMembers(formerRows.filter((row) => row.is_active === false));
      }
      const invRows = (Array.isArray(inv) ? inv : (inv as any)?.items || []) as Invitation[];
      setInvites(invRows);
      if (hasLettersOnTheirWay(invRows)) { if (pollSince.current === null) pollSince.current = Date.now(); } else { pollSince.current = null; }
      if (rateList !== null) setRates(Object.fromEntries((rateList.items ?? []).map((item) => [item.teacher_id, item])));
      setHasData(true);
      setLoadError(null);
    } catch (e) {
      // the people and the letters of an earlier read stay on screen
      setLoadError(getDataLoadErrorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);
  const retryLoad = () => { if (!hasData) setLoading(true); void loadData(); };
  const lettersOnTheirWay = hasLettersOnTheirWay(invites);
  useEffect(() => {
    if (!lettersOnTheirWay) return undefined;
    let timer: number | undefined;
    let stopped = false;
    const schedule = () => {
      if (stopped) return;
      const delay = invitePollDelay(pollSince.current === null ? 0 : Date.now() - pollSince.current);
      if (delay === null) return;                                                      // 150 s of waiting: the server has settled the letter by then (failed after 120 s)
      timer = window.setTimeout(() => { void loadData().finally(schedule); }, delay);
    };
    schedule();
    return () => { stopped = true; window.clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lettersOnTheirWay]);

  // `?teacher=<id>` opens the rate dialog of that teacher (once the rates are in).
  const openedFromLink = useRef<string | null>(null);
  useEffect(() => {
    if (!teacherParam) { openedFromLink.current = null; return; }
    // once per link: closing (or saving) must not bring the dialog back while the address is still being cleaned
    if (rates[teacherParam] && openedFromLink.current !== teacherParam) {
      openedFromLink.current = teacherParam;
      setRateTeacherId(teacherParam);
    }
  }, [teacherParam, rates]);

  const closeRateDialog = () => {
    setRateTeacherId(null);
    if (teacherParam) router.replace("/owner/teachers", { scroll: false });
  };


  const handleInvite = async () => {
    const problem = inviteEmailError(inviteForm.email);
    if (problem) { setInviteError(problem); return; }
    setSaving(true);
    setInviteError(null);
    try {
      const result = await orgApi.createInvitation({
        email: normalizeEmail(inviteForm.email),
        org_role: inviteForm.org_role,
      });
      setSent(result);
      setInviteForm({ email: "", org_role: "teacher" });
      loadData();
    } catch (e: any) {
      setInviteError(inviteErrorText(e));
    } finally {
      setSaving(false);
    }
  };

  /** «Пригласить заново»: the dialog opens with the e-mail and the role of the lapsed invitation. */
  const inviteAgain = (inv: Invitation) => {
    setInviteForm({ email: inv.email ?? "", org_role: inv.org_role === "admin" ? "admin" : "teacher" });
    setInviteError(null);
    setSent(null);
    setShowInvite(true);
  };

  const confirmRestore = async () => {
    if (!restoreTarget || restoring) return;
    setRestoring(true);
    try {
      await opsApi.restoreMember(restoreTarget.member_id);
      const name = staffDisplayName(restoreTarget, "Без имени");
      setRestoreTarget(null);
      showToast(`${name} возвращён в команду`);
      setActiveTab("members");
      await loadData();
    } catch (e) {
      showToast(opsErrorCode(e) === "NOT_REMOVED" ? "Сотрудник уже в команде" : errorMessageOf(e, "Не удалось вернуть сотрудника"), "error");
      setRestoreTarget(null);
      await loadData();
    } finally {
      setRestoring(false);
    }
  };

  /** «Отправить ещё раз»: a new link by letter, the old one stops working. The owner never sees the link. */
  const handleResend = async (id: string) => {
    if (resendBusy.current) return;
    resendBusy.current = true;
    setResendingId(id);
    try {
      const result = await orgApi.resendInvitation(id);
      showToast(inviteOutcomeText(result), result.mail_status === "failed" ? "error" : "success");
      loadData();
    } catch (e: any) {
      showToast(e?.status === 429 ? errorMessageOf(e, INVITE_NOT_SENT_TEXT) : INVITE_NOT_SENT_TEXT, "error");
    } finally {
      resendBusy.current = false;
      setResendingId(null);
    }
  };

  // DELETE /org/members/{id} expects OrganizationMember.id (`member_id`), not the user id.
  // The dialog asks `removal-impact` first (groups, lessons in progress) and hands the groups over before it removes.
  const handleRemoveMember = (member: Member) => {
    if (!member.member_id) { showToast("Не удалось определить сотрудника. Обновите страницу.", "error"); return; }
    setMemberAction({ member, action: { kind: "remove" } });
  };

  const handleRevokeInvite = async (id: string) => {
    try {
      await orgApi.revokeInvitation(id);
      loadData();
    } catch (e: any) {
      showToast(e.message || "Не удалось отменить приглашение. Повторите попытку.", "error");
    }
  };

  const now = new Date();
  const listedInvites = sortInvitations(invites, now);
  const pendingInvites = listedInvites.filter((inv) => inviteState(inv, now) === "pending");

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-primary-50 flex items-center justify-center">
            <div className="w-6 h-6 border-2 border-primary-200 border-t-primary-600 rounded-full animate-spin" />
          </div>
          <p className="text-sm font-medium text-slate-500 animate-pulse">Загрузка сотрудников...</p>
        </div>
      </div>
    );
  }

  if (loadError && !hasData) {
    return (
      <div className="space-y-8 w-full max-w-[1400px] mx-auto pb-12">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">Сотрудники</h1>
          <p className="text-slate-500 mt-1 font-medium">Управление доступом и сотрудниками организации</p>
        </div>
        <DataLoadError title="Не удалось загрузить сотрудников" message={loadError} onRetry={retryLoad} />
      </div>
    );
  }

  return (
    <div className="space-y-8 w-full max-w-[1400px] mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">Сотрудники</h1>
          <p className="text-slate-500 mt-1 font-medium">Управление доступом и сотрудниками организации</p>
        </div>
        <Button
          onClick={() => { setInviteForm({ email: "", org_role: "teacher" }); setInviteError(null); setShowInvite(true); setSent(null); }}
          variant="primary" size="md"
        >
          <Plus className="w-4 h-4" /> Пригласить сотрудника
        </Button>
      </div>

      {loadError && <DataLoadError compact title="Список сотрудников может быть неактуален" message={`${loadError} Показаны последние успешно загруженные данные.`} onRetry={retryLoad} />}

      {/* Custom Tabs */}
      <div data-testid="staff-tabs" className="flex gap-2 p-1 bg-slate-100/80 rounded-2xl w-full max-w-2xl overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden max-sm:gap-1">
        {/* Р4-2: on a phone the three tabs sit whole in one row at any counter: the short word, the counter as a small badge (as on the other screens); from sm up the words and brackets are as they were */}
        <button
          onClick={() => selectTab("members")}
          className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-sm font-semibold rounded-xl transition-all max-sm:flex max-sm:min-h-10 max-sm:items-center max-sm:justify-center max-sm:gap-1 max-sm:px-1 max-sm:text-xs ${
            activeTab === "members" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Сотрудники<span className="max-sm:hidden"> ({members.length})</span><StaffTabBadge count={members.length} active={activeTab === "members"} />
        </button>
        <button
          onClick={() => selectTab("invites")}
          className={`flex-1 shrink-0 whitespace-nowrap px-3 flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-xl transition-all max-sm:min-h-10 max-sm:gap-1 max-sm:px-1 max-sm:text-xs ${
            activeTab === "invites" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Приглашения 
          {pendingInvites.length > 0 && (
            <span className={`px-2 py-0.5 rounded-md text-xs max-sm:px-1.5 max-sm:text-xs ${activeTab === "invites" ? "bg-primary-100 text-primary-700" : "bg-slate-200 text-slate-600"}`}>
              {pendingInvites.length}
            </span>
          )}
        </button>
        <button
          onClick={() => selectTab("former")}
          className={`flex-1 shrink-0 whitespace-nowrap px-3 py-2 text-sm font-semibold rounded-xl transition-all max-sm:flex max-sm:min-h-10 max-sm:items-center max-sm:justify-center max-sm:gap-1 max-sm:px-1 max-sm:text-xs ${
            activeTab === "former" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
          }`}
        >
          <span className="max-sm:hidden">Бывшие сотрудники</span><span className="sm:hidden">Бывшие</span>{formerMembers.length > 0 ? <span className="max-sm:hidden"> ({formerMembers.length})</span> : null}<StaffTabBadge count={formerMembers.length} active={activeTab === "former"} />
        </button>
      </div>

      {/* Tab Content */}
      <AnimatePresence mode="popLayout" initial={false}>
        {activeTab === "members" ? (
          <motion.div
            key="members"
            initial={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="space-y-6"
          >
            {members.length === 0 ? (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 p-12 text-center flex flex-col items-center justify-center">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                  <Users className="w-8 h-8 text-slate-300" />
                </div>
                <h3 className="text-slate-900 font-semibold mb-1">Пока только вы</h3>
                <p className="text-slate-500 text-sm max-w-sm">Пригласите преподавателей и администраторов, чтобы начать совместную работу.</p>
              </div>
            ) : (
              ["owner", "admin", "teacher"].map((roleKey) => {
                const groupMembers = members.filter((m) => m.org_role === roleKey);
                if (groupMembers.length === 0) return null;
                const rConfig = roleConfig[roleKey];
                return (
                  <div key={roleKey}>
                    <div className="flex items-center gap-2 mb-3 px-1">
                      <rConfig.icon className="w-4 h-4 text-slate-400" />
                      <h3 className="text-sm font-semibold text-slate-500">
                        {rConfig.pluralLabel} ({groupMembers.length})
                      </h3>
                    </div>
                    <div className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden divide-y divide-slate-100">
                      {groupMembers.map((m, i) => (
                        <motion.div
                          key={m.member_id || m.id || m.user_id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: i * 0.05 }}
                          className="group flex flex-col sm:flex-row sm:items-center justify-between p-6 hover:bg-slate-50/50 transition-colors gap-4"
                        >
                          <div className="flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-2xl ${rConfig.color} flex items-center justify-center text-white font-bold text-lg shadow-sm shrink-0`}>
                              {(m.first_name || m.email || "?")[0].toUpperCase()}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 flex items-center gap-2">
                                {staffDisplayName(m, "Без имени")}
                                {m.org_role === "owner" && <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-100 text-amber-700">Вы</span>}
                              </p>
                              <div className="flex items-center gap-2 mt-1">
                                <Mail className="w-3.5 h-3.5 text-slate-400" />
                                <p className="text-sm font-medium text-slate-500">{m.email}</p>
                              </div>
                              {rates[m.user_id || m.id] && (() => {
                                const line = rateItemLine(rates[m.user_id || m.id]);
                                return <p className={`mt-1 text-sm font-medium ${line.missing ? "text-amber-700" : "text-slate-600"}`}>{line.text}</p>;
                              })()}
                            </div>
                          </div>
                          <div className="flex items-center gap-4 max-sm:gap-2 sm:ml-auto" data-testid="staff-row-actions">
                            {(() => {
                              // К4 круг 3: on a phone the row keeps ONE main button and «⋯»; the rest of the actions are in the menu (nothing leaves the card)
                              const rateOn = Boolean(rates[m.user_id || m.id]);
                              const roleOn = m.org_role !== "owner";
                              const name = staffDisplayName(m, "Без имени");
                              const openRate = () => setRateTeacherId(m.user_id || m.id);
                              const openRole = () => setRoleTarget(m);
                              const mainIsRate = rateOn;
                              const lead: RowMenuItem[] = phone && mainIsRate && roleOn ? [{ key: "role", label: "Сменить роль", icon: Shield, onSelect: openRole }] : [];
                              const tail: RowMenuItem[] = phone && roleOn ? [{ key: "remove", label: "Удалить сотрудника", icon: Trash2, danger: true, onSelect: () => handleRemoveMember(m) }] : [];
                              return (
                                <>
                                  {rateOn && (
                                    <Button type="button" onClick={openRate} aria-label={`Изменить ставку: ${name}`} variant="secondary" size="sm" className="max-sm:flex-1">
                                      Изменить ставку
                                    </Button>
                                  )}
                                  {roleOn && (!phone || !mainIsRate) && (
                                    <Button type="button" onClick={openRole} aria-label={`Сменить роль: ${name}`} variant="secondary" size="sm" className="max-sm:flex-1">
                                      Сменить роль
                                    </Button>
                                  )}
                                  <StaffAccessMenu member={m} actorRole="owner" showToast={showToast} leadItems={lead} tailItems={tail} />
                                </>
                              );
                            })()}
                            {m.org_role !== "owner" ? (
                              !phone && (
                                <button
                                  onClick={() => handleRemoveMember(m)}
                                  className="p-2 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:!opacity-100"
                                  title="Удалить сотрудника"
                                  aria-label="Удалить сотрудника"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )
                            ) : (
                              !phone && <div className="w-8" /> // Spacer for alignment
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </motion.div>
        ) : activeTab === "invites" ? (
          <motion.div
            key="invites"
            initial={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden"
          >
            <div className="divide-y divide-slate-100">
              {listedInvites.length === 0 ? (
                <div className="p-12 text-center flex flex-col items-center justify-center">
                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                    <Mail className="w-8 h-8 text-slate-300" />
                  </div>
                  <h3 className="text-slate-900 font-semibold mb-1">Нет активных приглашений</h3>
                  <p className="text-slate-500 text-sm max-w-sm">Все отправленные приглашения уже были приняты или отменены.</p>
                </div>
              ) : (
                listedInvites.map((inv) => {
                  const rConfig = roleConfig[inv.org_role] || roleConfig.teacher;
                  const expired = inviteState(inv, now) === "expired";
                  return (
                    <div key={inv.id} className={`group flex flex-col sm:flex-row sm:items-center justify-between p-6 transition-colors gap-4 ${expired ? "bg-slate-50/60" : "hover:bg-slate-50/50"}`}>
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                          <Clock className="w-5 h-5 text-slate-400" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <p className={`font-semibold text-sm break-all ${expired ? "text-slate-500" : "text-slate-800"}`}>{inv.email || "Без почты"}</p>
                            <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${rConfig.badge}`}>
                              {rConfig.label}
                            </span>
                            {expired && (
                              <span className="px-2 py-0.5 rounded-md text-xs font-semibold border border-slate-200 bg-slate-100 text-slate-500">{INVITE_EXPIRED_BADGE}</span>
                            )}
                          </div>
                          {!expired && inviteValidUntilText(inv.expires_at) && (
                            <p className="mt-1 text-xs font-medium text-slate-500">{inviteValidUntilText(inv.expires_at)}</p>
                          )}
                          {!expired && inviteMailNote(inv) && (
                            <p
                              role="status"
                              data-testid={`invite-mail-${inviteMailNote(inv)?.kind}`}
                              className={`mt-1 flex items-center gap-1.5 text-xs font-semibold ${inviteMailNote(inv)?.kind === "failed" ? "text-amber-700" : "text-slate-500"}`}
                            >
                              {inviteMailNote(inv)?.kind === "failed" ? <AlertCircle className="h-3.5 w-3.5" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                              {inviteMailNote(inv)?.text}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 sm:ml-auto">
                        {expired ? (
                          <Button
                            type="button"
                            onClick={() => inviteAgain(inv)}
                            variant="secondary" size="sm"
                          >
                            <RotateCcw className="w-4 h-4" /> {INVITE_AGAIN_LABEL}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            onClick={() => handleResend(inv.id)}
                            disabled={resendingId !== null}
                            variant="secondary" size="sm"
                          >
                            {resendingId === inv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} {INVITE_RESEND_LABEL}
                          </Button>
                        )}
                        {!expired && (
                          <button
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                            title="Отменить приглашение"
                            aria-label="Отменить приглашение"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="former"
            initial={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.98, filter: "blur(4px)" }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="bg-white rounded-2xl shadow-sm border border-slate-200/60 overflow-hidden"
          >
            {formerMembers.length === 0 ? (
              <div className="p-12 text-center flex flex-col items-center justify-center">
                <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                  <Users className="w-8 h-8 text-slate-300" />
                </div>
                <h3 className="text-slate-900 font-semibold mb-1">Бывших сотрудников нет</h3>
                <p className="text-slate-500 text-sm max-w-sm">Удалённые сотрудники появятся здесь — отсюда их можно вернуть в команду.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {formerMembers.map((m) => {
                  const rConfig = roleConfig[m.org_role] || roleConfig.teacher;
                  return (
                    <div key={m.member_id || m.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 font-bold text-lg shrink-0">
                          {(m.first_name || m.email || "?")[0].toUpperCase()}
                        </div>
                        <div>
                          <p className="font-bold text-slate-700 flex flex-wrap items-center gap-2">
                            {staffDisplayName(m, "Без имени")}
                            <span className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${rConfig.badge}`}>{rConfig.label}</span>
                          </p>
                          <p className="mt-1 text-sm font-medium text-slate-500">{m.email}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{removedOnText(m.removed_at)}</p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        onClick={() => setRestoreTarget(m)}
                        variant="secondary" size="sm" className="sm:ml-auto"
                      >
                        <RotateCcw className="h-4 w-4" /> {RESTORE_TITLE}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <TeacherRateDialog
        item={rateTeacherId ? rates[rateTeacherId] ?? null : null}
        today={today}
        month={monthParam}
        onClose={closeRateDialog}
        onSaved={(saved) => {
          setRates((previous) => ({ ...previous, [saved.teacher_id]: saved }));
          closeRateDialog();
          const note = toastWithEffects(saved);
          showToast("Ставка сохранена", note.tone, note.details);
        }}
      />
      {toastNode}

      {memberAction && (
        <RemoveMemberDialog
          member={memberAction.member}
          action={memberAction.action}
          members={members}
          onClose={() => setMemberAction(null)}
          onDone={(message) => { setMemberAction(null); showToast(message); void loadData(); }}
        />
      )}

      <RoleChangeDialog
        member={roleTarget}
        onClose={() => setRoleTarget(null)}
        onNeedsHandover={(member, role) => { setRoleTarget(null); setMemberAction({ member, action: { kind: "role", role } }); }}
        onChanged={(message) => { setRoleTarget(null); showToast(message); void loadData(); }}
      />

      <Modal
        open={restoreTarget !== null}
        title={RESTORE_TITLE}
        onClose={() => setRestoreTarget(null)}
        busy={restoring}
        size="sm"
        footerClassName={MODAL_ACTIONS_FOOTER_CLASS} footer={<ModalActions primary={RESTORE_TITLE} onPrimary={() => void confirmRestore()} busy={restoring} onCancel={() => setRestoreTarget(null)} />}
      >
        {restoreTarget && <p className="pb-1 text-sm leading-6 text-slate-700">{restoreConfirmText(staffDisplayName(restoreTarget, "Без имени"))}</p>}
      </Modal>

      {/* Invite dialog: the shared Modal (Escape, focus trap, scroll lock, the stack of dialogs) */}
      <Modal
        open={showInvite}
        title="Новый сотрудник"
        description={sent ? undefined : "Приглашение придёт сотруднику на почту"}
        onClose={() => setShowInvite(false)}
        busy={saving}
        size="md"
        bodyClassName="p-6 sm:p-8 overflow-y-auto overscroll-contain min-h-0"
      >
        {sent ? (
          <InviteSentView email={sent.email} expiresAt={sent.expires_at} onDone={() => { setShowInvite(false); setSent(null); selectTab("invites"); }} />
        ) : (
          <div className="space-y-6">
            <div>
              <span id="owner-invite-role-label" className="block text-sm font-bold text-slate-700 mb-2">Роль сотрудника</span>
              <div role="radiogroup" aria-labelledby="owner-invite-role-label" className="grid grid-cols-2 gap-3">
                <label className={`cursor-pointer border-2 rounded-xl p-4 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${
                  inviteForm.org_role === "teacher" ? "border-primary-500 bg-primary-50/50" : "border-slate-100 hover:border-slate-200"
                }`}>
                  <Radio bare name="role" value="teacher"
                    checked={inviteForm.org_role === "teacher"}
                    onChange={(e) => setInviteForm({ ...inviteForm, org_role: e.target.value })}
                  />
                  <Users className={`w-6 h-6 mb-2 ${inviteForm.org_role === "teacher" ? "text-primary-600" : "text-slate-500"}`} />
                  <div className={`font-semibold ${inviteForm.org_role === "teacher" ? "text-primary-900" : "text-slate-700"}`}>Преподаватель</div>
                  <div className="text-xs text-slate-500 mt-1">Доступ к группам и диагностикам</div>
                </label>
                <label className={`cursor-pointer border-2 rounded-xl p-4 transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${
                  inviteForm.org_role === "admin" ? "border-blue-500 bg-blue-50/50" : "border-slate-100 hover:border-slate-200"
                }`}>
                  <Radio bare name="role" value="admin"
                    checked={inviteForm.org_role === "admin"}
                    onChange={(e) => setInviteForm({ ...inviteForm, org_role: e.target.value })}
                  />
                  <Shield className={`w-6 h-6 mb-2 ${inviteForm.org_role === "admin" ? "text-blue-600" : "text-slate-500"}`} />
                  <div className={`font-semibold ${inviteForm.org_role === "admin" ? "text-blue-900" : "text-slate-700"}`}>Администратор</div>
                  <div className="text-xs text-slate-500 mt-1">Доступ ко всем данным школы</div>
                </label>
              </div>
              {inviteForm.org_role === "admin" && (
                <p className="mt-2 text-xs font-medium text-slate-500">{INVITE_ADMIN_HINT}</p>
              )}
            </div>

            <div>
              <label htmlFor="owner-invite-email-dlya-priglasheniya" className="block text-sm font-bold text-slate-700 mb-2">
                Почта сотрудника
              </label>
              <input
                id="owner-invite-email-dlya-priglasheniya"
                type="email"
                required
                value={inviteForm.email}
                onChange={(e) => { setInviteForm({ ...inviteForm, email: e.target.value }); setInviteError(null); }}
                aria-invalid={Boolean(inviteError)}
                placeholder="Например, ivan@school.com"
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all font-medium placeholder:text-slate-400"
              />
              <p className="text-xs font-medium text-slate-500 mt-2">
                Приглашение придёт на эту почту. Принять его сможет только тот, кто получил письмо.
              </p>
              {inviteError && <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">{inviteError}</p>}
            </div>

            <div className="pt-2">
              <Button
                onClick={handleInvite}
                disabled={saving}
                variant="primary" size="lg" className="w-full"
              >
                {saving ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>Отправить приглашение</>
                )}
              </Button>
            </div>
          </div>
        )}
      </Modal>

    </div>
  );
}


/**
 * Role of a member: teacher <-> administrator.  A teacher with groups cannot become an administrator (the server refuses with
 * MEMBER_HAS_ASSIGNMENTS): the handover dialog takes over from there.
 */
function RoleChangeDialog({
  member,
  onClose,
  onNeedsHandover,
  onChanged,
}: {
  member: Member | null;
  onClose: () => void;
  onNeedsHandover: (member: Member, role: string) => void;
  onChanged: (message: string) => void;
}) {
  const [role, setRole] = useState("teacher");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // a teacher who becomes an administrator stops leading lessons: what that takes off (future substitutions, missed lessons) is said before, as a warning - never a block
  const [impact, setImpact] = useState<RemovalImpact | null>(null);
  const memberKey = member?.member_id ?? null;
  const wasTeacher = member?.org_role === "teacher";
  useEffect(() => {
    if (member) { setRole(member.org_role === "admin" ? "teacher" : "admin"); setError(null); }
  }, [member]);
  useEffect(() => {
    setImpact(null);
    if (!memberKey || !wasTeacher) return undefined;
    let cancelled = false;
    opsApi.removalImpact(memberKey, "role_change").then((answer) => { if (!cancelled) setImpact(answer); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [memberKey, wasTeacher]);
  if (!member) return null;
  const name = staffDisplayName(member, "Без имени");
  const submit = async () => {
    if (busy || role === member.org_role) return;
    setBusy(true);
    setError(null);
    try {
      await orgApi.updateMemberRole(member.member_id, role);
      onChanged(`Роль изменена: ${name}`);
    } catch (e) {
      if (opsErrorCode(e) === "MEMBER_HAS_ASSIGNMENTS") onNeedsHandover(member, role);
      else setError(errorMessageOf(e, "Не удалось изменить роль"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="Изменить роль"
      description={name}
      onClose={onClose}
      busy={busy}
      size="sm"
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS} footer={<ModalActions primary="Изменить роль" onPrimary={() => void submit()} disabled={busy || role === member.org_role} busy={busy} onCancel={onClose} />}
    >
      <div className="space-y-3 pb-1">
        <SegmentedControl
          ariaLabel="Роль сотрудника"
          value={role}
          onChange={(key) => setRole(key)}
          options={(["teacher", "admin"] as const).map((key) => ({ value: key, label: roleConfig[key].label }))}
          className="grid-cols-2 gap-3"
          buttonClassName="rounded-xl border-2 p-3.5 text-sm"
        />
        {wasTeacher && role === "admin" && <RoleToAdminNotes impact={impact} />}
        {error && <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>}
      </div>
    </Modal>
  );
}
