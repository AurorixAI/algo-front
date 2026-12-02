"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { orgApi } from "@/lib/api";
import { formatDayMonthRu } from "@/lib/business-time";
import { clipRemarkText, normalizeOwnerRemark, normalizeOwnerRemarks, REMARK_MAX, REMARK_RESOLVE_FALLBACK, remarkCounter, remarkMonthParts, remarksCountText, refusalOf, type OwnerRemark, type OwnerRemarks, type RemarkMonth } from "@/lib/lesson-remarks";
import { remarkTitle } from "@/lib/lesson-remarks-view";
import { lessonHref } from "@/lib/one-off";
import { monthHeading, openRemarksOf, type PayrollMonthTeacher } from "@/lib/payroll";
import { Button } from "@/components/ui/button";
import { DataLoadError, getDataLoadErrorMessage } from "@/components/ui/data-load-error";
import { Disclosure } from "@/components/ui/disclosure";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { Notice } from "@/components/ui/notice";
import { Textarea } from "@/components/ui/textarea";

/** The counter of the row of a teacher: «2 замечания ›» - a link-button in the tone of the links of the page (not grey, not amber: nothing is urgent, but it is plainly pressable), in the block of the caption of the row.  Nothing is drawn for 0.
 *  A phone: the 44 px zone grows DOWN from the text (over the empty padding of the card), so no empty gap stands between the caption and the counter. */
export function RemarksCounter({ teacher, onOpen }: { teacher: Pick<PayrollMonthTeacher, "open_remarks" | "teacher_name">; onOpen: () => void }) {
  const count = openRemarksOf(teacher);
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="teacher-remarks"
      aria-label={teacher.teacher_name ? `${remarksCountText(count)} — ${teacher.teacher_name}` : remarksCountText(count)}
      className="-mx-2 mt-0.5 inline-flex min-h-[44px] items-start rounded-lg px-2 pt-0.5 text-xs font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 max-md:relative max-md:z-10 max-md:-mb-7 md:min-h-6 md:items-center md:pt-0"
    >
      <span data-testid="teacher-remarks-text">{remarksCountText(count)}<span aria-hidden="true"> ›</span></span>
    </button>
  );
}

/** The line about the OTHER months (the owner who opened one month must not miss the remarks of another): «Есть замечания за другие месяцы: Октябрь — 3», every month is a link to it (the oldest first; a link as «Отметить»). */
export function OtherMonthsRemarks({ months, current, today, onOpenMonth }: { months: ReadonlyArray<RemarkMonth> | null; current: string; today: string; onOpenMonth: (month: string) => void }) {
  const parts = remarkMonthParts(months, current, today);
  if (parts.length === 0) return null;
  return (
    <p role="status" data-testid="remark-months-line" className="flex flex-wrap items-center gap-x-2 text-sm text-slate-600">
      <span>Есть замечания за другие месяцы:</span>
      {parts.map((part) => (
        <button
          key={part.month}
          type="button"
          onClick={() => onOpenMonth(part.month)}
          data-testid="remark-months-open"
          data-month={part.month}
          className="-mx-1 inline-flex min-h-[44px] items-center rounded-lg px-1 font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 md:min-h-8"
        >
          {part.text}
        </button>
      ))}
    </p>
  );
}

const NOW_IN_PAY = "Сейчас в зарплате: ";
const ALREADY_RESOLVED = "Уже разобрано ранее — ответ не изменён";

/** One remark of the window: the lesson of the snapshot, «Сейчас в зарплате: …» (the server's words), the text, the link to the journal and ONE line of actions - the quiet «Разобрано» and the link «Добавить ответ» (it opens the field «Ответ преподавателю»; then «Разобрано» is the main button and sends the reply with the closing) - for an open one; the reply and the day for a closed one. */
function RemarkCard({ remark, earlier, onResolved }: { remark: OwnerRemark; earlier: boolean; onResolved: (closed: OwnerRemark, earlier: boolean) => void }) {
  const [reply, setReply] = useState("");
  /** The reply field is not drawn until it is asked for («Добавить ответ»): a card is the remark and one line of actions, not a wall of fields. */
  const [replying, setReplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);
  const focused = useRef(false);
  const open = remark.status === "open";

  const resolve = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const closed = normalizeOwnerRemark(await orgApi.resolvePayrollRemark(remark.id, replying ? reply.trim() || null : null));
      if (!closed) throw new Error(REMARK_RESOLVE_FALLBACK);
      // two tabs: the remark was closed elsewhere first, with ANOTHER reply - the server keeps the first one and says it; the card says it quietly too
      onResolved(closed, closed.status === "resolved" && closed.reply !== (replying ? reply.trim() || null : null));
    } catch (cause) {
      setError(refusalOf(cause, REMARK_RESOLVE_FALLBACK).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <li data-testid="owner-remark" data-status={remark.status} className="grid gap-1.5 rounded-card border border-slate-200 bg-white px-4 py-3">
      <p className="min-w-0 break-words text-sm font-semibold text-slate-900" data-testid="owner-remark-lesson">{remarkTitle(remark)}</p>
      <p className="min-w-0 break-words text-xs text-slate-600" data-testid="owner-remark-meta">
        {[remark.nowInPay ? `${NOW_IN_PAY}${remark.nowInPay.text}` : null, `отправлено ${formatDayMonthRu(remark.sentOn)}`].filter(Boolean).join(" · ")}
      </p>
      <p className="min-w-0 whitespace-pre-wrap break-words text-sm text-slate-800" data-testid="owner-remark-text">{remark.text}</p>
      {remark.lessonLink && (
        <a
          href={lessonHref("/owner/groups", remark.lessonLink.groupId, { lessonId: remark.lessonLink.lessonId, date: remark.lessonLink.date })}
          target="_blank"
          rel="noreferrer"
          data-testid="owner-remark-journal"
          className="-mx-2 inline-flex min-h-[44px] items-center self-start rounded-lg px-2 text-sm font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 md:min-h-8"
        >
          Открыть урок в журнале
        </a>
      )}
      {open ? (
        <>
          {replying && (
            <Textarea
              label="Ответ преподавателю"
              rows={2}
              value={reply}
              placeholder="Коротко: что сделали"
              hint={remarkCounter(reply)}
              onChange={(event) => setReply(clipRemarkText(event.target.value))}
              ref={(node) => { if (node && !focused.current) { focused.current = true; node.focus(); } }}
              data-testid="owner-remark-reply"
              data-max={REMARK_MAX}
            />
          )}
          {error && <Notice variant="error" compact testId="owner-remark-error">{error}</Notice>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button type="button" variant={replying ? "primary" : "secondary"} size="sm" onClick={() => void resolve()} disabled={busy} data-testid="owner-remark-resolve" className="max-md:min-h-[44px]">Разобрано</Button>
            {!replying && (
              <button
                type="button"
                onClick={() => setReplying(true)}
                data-testid="owner-remark-add-reply"
                className="-mx-2 inline-flex min-h-[44px] items-center rounded-lg px-2 text-sm font-semibold text-primary-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 md:min-h-8"
              >
                Добавить ответ
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          {earlier && <p className="min-w-0 break-words text-xs text-slate-600" data-testid="owner-remark-already">{ALREADY_RESOLVED}</p>}
          <p className="min-w-0 break-words text-xs text-slate-600" data-testid="owner-remark-closed">
            {`Разобрано ${formatDayMonthRu(remark.resolvedOn ?? remark.sentOn)}`}{remark.reply ? `: ${remark.reply}` : ""}
          </p>
        </>
      )}
    </li>
  );
}

type Load = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; list: OwnerRemarks };

/**
 * The window of the owner «Замечания преподавателя» (frame П7): the name and the month, a card per OPEN remark, the closed ones folded below.  «Разобрано» closes one card (an optional reply to the teacher);
 * it goes to the closed ones at once and the page counts again (`onChanged`: the counter of the row and the signal over the months).  A refusal is the server's words at the card; a double press is one request.
 */
export function OwnerRemarksDialog({ month, teacherId, teacherName, onClose, onChanged }: { month: string; teacherId: string; teacherName: string; onClose: () => void; onChanged: () => void }) {
  const [state, setState] = useState<Load>({ kind: "loading" });
  const reads = useRef(0);
  const load = useCallback(async () => {
    const mine = ++reads.current;
    setState({ kind: "loading" });
    try {
      const list = normalizeOwnerRemarks(await orgApi.getPayrollRemarks(month, teacherId));
      if (mine !== reads.current) return;
      setState(list ? { kind: "ready", list } : { kind: "failed", message: "Не удалось прочитать замечания. Повторите попытку." });
    } catch (cause) {
      if (mine === reads.current) setState({ kind: "failed", message: getDataLoadErrorMessage(cause) });
    }
  }, [month, teacherId]);
  useEffect(() => { void load(); return () => { reads.current += 1; }; }, [load]);

  /** The remarks that were closed ELSEWHERE first (the answer of «Разобрано» held another reply): their card says it. */
  const [earlier, setEarlier] = useState<ReadonlySet<string>>(new Set());
  const resolved = (closed: OwnerRemark, was: boolean) => {
    if (was) setEarlier((now) => new Set(now).add(closed.id));
    setState((current) => {
      if (current.kind !== "ready") return current;
      const items = current.list.items.map((item) => (item.id === closed.id ? closed : item));
      const open = items.filter((item) => item.status === "open");
      return { kind: "ready", list: { ...current.list, openCount: open.length, items: [...open, ...items.filter((item) => item.status !== "open")] } };
    });
    onChanged();
  };

  const list = state.kind === "ready" ? state.list : null;
  const open = list?.items.filter((item) => item.status === "open") ?? [];
  const closedAll = list?.items.filter((item) => item.status !== "open") ?? [];
  /** Closed «elsewhere» during this window: stays on view (its calm line is the answer to «was my reply saved?»), not in the fold. */
  const stayed = closedAll.filter((item) => earlier.has(item.id));
  const closed = closedAll.filter((item) => !earlier.has(item.id));
  return (
    <Modal
      open
      title="Замечания преподавателя"
      description={`${list?.teacherName || teacherName} · ${monthHeading(month).toLocaleLowerCase("ru")}`}
      onClose={onClose}
      footer={<ModalActions primary={null} onCancel={onClose} />}
    >
      <div className="space-y-4" data-testid="owner-remarks-dialog">
        {state.kind === "loading" && <p className="py-6 text-center text-sm text-slate-600" data-testid="owner-remarks-loading">Загрузка…</p>}
        {state.kind === "failed" && <DataLoadError compact title="Не удалось загрузить замечания" message={state.message} onRetry={() => void load()} />}
        {list && open.length === 0 && <p className="text-sm text-slate-600" data-testid="owner-remarks-none">Открытых замечаний нет</p>}
        {open.length > 0 && <ul className="space-y-3">{open.map((remark) => <RemarkCard key={remark.id} remark={remark} earlier={earlier.has(remark.id)} onResolved={resolved} />)}</ul>}
        {stayed.length > 0 && <ul className="space-y-3" data-testid="owner-remarks-earlier">{stayed.map((remark) => <RemarkCard key={remark.id} remark={remark} earlier onResolved={resolved} />)}</ul>}
        {closed.length > 0 && (
          <Disclosure label={`Разобранные · ${closed.length}`} testId="owner-remarks-closed">
            <ul className="mt-2 space-y-3">{closed.map((remark) => <RemarkCard key={remark.id} remark={remark} earlier={earlier.has(remark.id)} onResolved={resolved} />)}</ul>
          </Disclosure>
        )}
      </div>
    </Modal>
  );
}
