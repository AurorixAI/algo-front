"use client";

import { orgApi } from "@/lib/api";
import { payFromLanded, PAY_FROM_CHANGED, PAY_FROM_CODE_PREFIX, PAY_FROM_FIELD_LABEL, PAY_FROM_NOOP_TEXT, PAY_FROM_WINDOW_TITLE, type PayFromLine } from "@/lib/pay-from-edit";
import { StartDayWindow, type StartDaySaved } from "@/components/money/start-day-window";

/**
 * «Исправить „Оплату с“» (ALGO-101): the day a student pays from in one group, changed in both directions with «было → станет» shown BEFORE saving.  A thin wrapper over `StartDayWindow` (the window of
 * «Начало занятий» is the same one): here only the words, the calls of the membership and the decision that the header names the student.
 */
export function PayFromDialog({ open, membershipId, studentName, groupName, line, canOpenLink, readBack, onClose, onSaved, onChanged }: {
  open: boolean;
  membershipId: string;
  studentName: string;
  groupName: string;
  /** The line of the row as the card read it: `date` is the `expected` of the write. */
  line: PayFromLine;
  /** The role has the page of the payroll (the owner): the link of a refusal («Открыть ведомость») is shown to him only. */
  canOpenLink: boolean;
  /** The row of the card read again (a write that did not answer; the day changed meanwhile): its line, `null` when it could not be read. */
  readBack: () => Promise<PayFromLine | null>;
  onClose: () => void;
  onSaved: (saved: StartDaySaved) => void;
  /** 409 `PAY_FROM_CHANGED`: the day is not the one the person saw - the card reads the row again (the window waits for that once and asks again). */
  onChanged: () => Promise<PayFromLine | null | void> | void;
}) {
  return (
    <StartDayWindow<PayFromLine>
      open={open}
      scopeKey={membershipId}
      title={PAY_FROM_WINDOW_TITLE}
      description={`${studentName} · «${groupName}»`}
      dateLabel={PAY_FROM_FIELD_LABEL}
      prefix="pay-from"
      expected={line.date}
      noopText={PAY_FROM_NOOP_TEXT}
      codes={{ changed: PAY_FROM_CHANGED, prefix: PAY_FROM_CODE_PREFIX }}
      canOpenLink={canOpenLink}
      studentKnown
      send={(body, options) => orgApi.setMembershipPayFrom(membershipId, body, options)}
      readBack={readBack}
      landed={(read, sent) => payFromLanded(read, sent)}
      dayOf={(read) => read.date}
      onClose={onClose}
      onSaved={onSaved}
      onChanged={onChanged}
    />
  );
}
