"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { isTransientApiError, orgApi } from "@/lib/api";
import { type ProbeFailure } from "@/lib/probe-failure";
import { formatBusinessDate } from "@/lib/business-time";
import {
  checkLessonTypeForm,
  isNoopLessonType,
  LESSON_TYPE_DIALOG_TITLE,
  LESSON_TYPE_FROM_LABEL,
  LESSON_TYPE_IMPACT_TEXT,
  LESSON_TYPE_NO_SHEETS_TEXT,
  lessonTypeDateRange,
  lessonTypeFutureNote,
  lessonTypeHistoryLine,
  lessonTypeKey,
  lessonTypeLine,
  lessonTypeStaleText,
  type GroupLessonTypeChanged,
  type GroupLessonTypes,
  type LessonTypeImpact,
} from "@/lib/group-lesson-type";
import { LESSON_TYPES, type LessonType } from "@/lib/payroll";
import { createRequestSequence } from "@/lib/request-sequence";
import { logicaError } from "@/lib/payments-logica";
import { periodClosedOf, type PeriodClosedInfo } from "@/lib/closed-period";
import { ClosedMonthNotice } from "@/components/money/closed-month-notice";
import { Modal } from "@/components/ui/modal";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { Select } from "@/components/ui/select";
import { PRICE_FIELD, PRICE_LABEL } from "@/components/payments/price-fields";
import { DateInput } from "@/components/ui/date-input";

const IMPACT_DEBOUNCE_MS = 350;

interface GroupLessonTypeDialogProps {
  open: boolean;
  groupId: string;
  groupName: string;
  /** The type picked in the group edit form: it is preset in «Новый тип занятий» (otherwise the current one). */
  initialType?: LessonType;
  /** The saved type: the group page updates what it shows. */
  onSaved: (result: GroupLessonTypeChanged) => void;
  onClose: () => void;
}

/**
 * «Тип занятий» (LOGIC-A F14; opened by «Сохранить» of the group edit form when the type was changed): the current type, the history, a new type «с» a day (today by default, from the
 * start of the last month to today).  Before saving the server is asked (`dry_run`) which saved payroll sheets will say
 * «Есть изменения»; the owner sees the list («октябрь 2026 — Каримова»), an administrator the count.
 */
export function GroupLessonTypeDialog({ open, groupId, groupName, initialType, onSaved, onClose }: GroupLessonTypeDialogProps) {
  const today = useMemo(() => formatBusinessDate(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<GroupLessonTypes | null>(null);
  const [loadError, setLoadError] = useState<ProbeFailure | null>(null);
  const [lessonType, setLessonType] = useState<LessonType>("group");
  const [validFrom, setValidFrom] = useState("");
  const [impact, setImpact] = useState<{ key: string; data: LessonTypeImpact | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<ProbeFailure | null>(null);
  /** R3 #4: the change touches a closed month of the teacher (409 `PERIOD_CLOSED`) - the server's sentence and «Переоткрыть месяц» for who may (nothing is saved). */
  const [closed, setClosed] = useState<PeriodClosedInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);
  const [impactNonce, setImpactNonce] = useState(0);
  const loadSequence = useRef(createRequestSequence());
  const impactSequence = useRef(createRequestSequence());

  // The type and the history are read each time the dialog opens.
  useEffect(() => {
    if (!open) return undefined;
    const token = loadSequence.current.next();
    setState(null);
    setLoadError(null);
    setValidFrom(today);
    setImpact(null);
    setCheckError(null); setClosed(null);
    setError(null);
    setSaving(false);
    orgApi.getGroupLessonTypes(groupId)
      .then((result) => {
        if (!loadSequence.current.isCurrent(token)) return;
        setState(result);
        setLessonType(initialType ?? result.current);
      })
      .catch((cause) => {
        if (!loadSequence.current.isCurrent(token)) return;
        setLoadError({ message: cause instanceof Error ? cause.message : "Не удалось загрузить тип занятий", retry: isTransientApiError(cause) });
      });
    return () => { loadSequence.current.next(); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId, today, nonce]);

  const check = useMemo(() => checkLessonTypeForm({ lessonType, validFrom }, today), [lessonType, validFrom, today]);
  const key = lessonTypeKey(check.request);
  const noop = state ? isNoopLessonType(state.history, state.current, check.request) : false;

  // What exactly this type and day would touch.
  useEffect(() => {
    if (!open || !state) return undefined;
    const token = impactSequence.current.next();
    if (!check.request || noop) {
      setChecking(false);
      setCheckError(null); setClosed(null);
      return () => { impactSequence.current.next(); };
    }
    const asked = check.request;
    const askedKey = key;
    setChecking(true);
    setCheckError(null); setClosed(null);
    const timer = setTimeout(() => {
      orgApi.setGroupLessonType(groupId, asked, { dryRun: true })
        .then((result) => {
          if (!impactSequence.current.isCurrent(token)) return;
          setImpact({ key: askedKey, data: result.impact });
          setChecking(false);
        })
        .catch((cause) => {
          if (!impactSequence.current.isCurrent(token)) return;
          setImpact(null);
          setChecking(false);
          setCheckError({ message: logicaError(cause, "Не удалось проверить последствия").message, retry: isTransientApiError(cause) });
          setClosed(periodClosedOf(cause));
        });
    }, IMPACT_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      impactSequence.current.next();
    };
    // `check.request` is a new object on every render; `key` stands for its content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId, key, noop, state, impactNonce]);

  const shown = impact && impact.key === key ? impact : null;
  const ready = Boolean(check.request) && !noop && shown !== null && !checking && closed === null;      // a closed month that refused the save keeps the button off until the form changes
  const stale = shown ? lessonTypeStaleText(shown.data) : null;
  const range = lessonTypeDateRange(today);
  const past = check.request ? lessonTypeFutureNote(check.request.valid_from, today) : null;
  const problem = check.error;

  const save = async () => {
    if (!check.request || !ready || saving) return;
    setSaving(true);
    setError(null);
    setClosed(null);
    try {
      const result = await orgApi.setGroupLessonType(groupId, check.request);
      onSaved(result);
      onClose();
    } catch (cause) {
      setError(logicaError(cause, "Не удалось сохранить тип занятий").message);
      setClosed(periodClosedOf(cause));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={LESSON_TYPE_DIALOG_TITLE}
      description={groupName}
      onClose={onClose}
      busy={saving}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        <ConfirmFooter primary="Сохранить тип занятий" submitFor="group-lesson-type-form" busy={saving} disabled={!ready} why={noop ? "Такой тип с этого дня уже действует." : closed ? null : "Кнопка включится, когда будут показаны последствия."} whyId="lesson-type-why" onCancel={onClose} testId="lesson-type-submit" />
      )}
    >
      {loadError ? (
        <p role="alert" className="text-sm text-rose-700" data-testid="lesson-type-load-error">
          {loadError.message}{loadError.retry && <>{" "}<button type="button" onClick={() => setNonce((value) => value + 1)} className="font-semibold underline">Повторить</button></>}
        </p>
      ) : !state ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />Загружаем…</p>
      ) : (
        <form id="group-lesson-type-form" onSubmit={(event) => { event.preventDefault(); void save(); }} className="space-y-3.5 pb-2" noValidate>
          <div>
            <p className="text-sm font-semibold text-slate-900" data-testid="lesson-type-current">{lessonTypeLine(state.current)}</p>
            {state.history.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600" data-testid="lesson-type-history" aria-label="История типа занятий">
                {[...state.history].reverse().map((row) => <li key={`${row.valid_from}-${row.lesson_type}`}>{lessonTypeHistoryLine(row)}</li>)}
              </ul>
            )}
          </div>

          <Select
            label="Новый тип занятий"
            value={lessonType}
            onChange={(event) => { setError(null); setLessonType(event.target.value as LessonType); }}
            options={LESSON_TYPES.map((type) => ({ value: type.key, label: type.label }))}
          />

          <div>
            <label htmlFor="group-lesson-type-from" className={PRICE_LABEL}>{LESSON_TYPE_FROM_LABEL}</label>
            <DateInput
              id="group-lesson-type-from"
              value={validFrom}
              max={range.max}
              onChange={(next) => { setError(null); setValidFrom(next); }}
              wrapperClassName="sm:w-1/2"
              className={PRICE_FIELD}
            />
          </div>

          {problem && <p role="alert" className="text-xs font-medium text-rose-700">{problem}</p>}

          {noop && !problem && (
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs font-medium text-slate-700">
              Такой тип с этого дня уже действует — менять нечего.
            </p>
          )}

          {check.request && !noop && !closed && (
            <div aria-live="polite" className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700" data-testid="lesson-type-impact">
              <p className="font-semibold text-slate-800">Что изменится</p>
              {checking || (!shown && !checkError) ? (
                <p className="inline-flex items-center gap-1.5 text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Считаем последствия…</p>
              ) : checkError ? (
                <p role="alert" className="text-rose-700">
                  {checkError.message}{checkError.retry && <>{" "}<button type="button" onClick={() => { setImpact(null); setImpactNonce((value) => value + 1); }} className="font-semibold underline">Повторить</button></>}
                </p>
              ) : (
                <>
                  <p>{LESSON_TYPE_IMPACT_TEXT}</p>
                  {stale ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p>{stale.text}</p>
                        {stale.items.length > 0 && (
                          <ul className="mt-1 list-disc space-y-0.5 pl-4" data-testid="lesson-type-stale">
                            {stale.items.map((item) => <li key={item}>{item}</li>)}
                          </ul>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="text-slate-500">{LESSON_TYPE_NO_SHEETS_TEXT}</p>
                  )}
                </>
              )}
              {past && <p className="text-slate-500">{past}</p>}
            </div>
          )}

          {/* ALGO-70: a closed month (the probe and the save alike) is ONE plate with the words of the server; «Что изменится» is not shown then (nothing changes) */}
          {closed && <ClosedMonthNotice message={closed.message} canReopen={closed.canReopen === true} sheetId={closed.sheetId ?? null} />}
          {error && !closed && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
        </form>
      )}
    </Modal>
  );
}
