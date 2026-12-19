"use client";

import { probeFailureOf } from "@/lib/probe-failure";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { SkeletonLine } from "@/components/ui/skeleton";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { EFFECTS_FAILED_TEXT, EFFECTS_LOADING_TEXT, EFFECTS_RETRY_LABEL } from "@/lib/money-effects";
import { BASIS_CANCEL_PENDING, BASIS_CHANGE_BUTTON, BASIS_KEEP_BUTTON, BASIS_PICK_BUTTON, BASIS_PICK_OTHER, BASIS_STEP_WHY, basisNowLine } from "@/lib/payroll-basis";
import { tidyRuleText, type RuleCard, type RuleInfo } from "@/lib/payroll-rule";
import { RuleChoiceCards } from "./basis-cards";

const labelClasses = "block text-sm font-semibold text-slate-700 mb-1.5";

/** What one rule of the centre is for the row: its words, its routes, its errors.  The two rules (the basis of the pay, the price the pay is taken from) are two such definitions of ONE component. */
export interface PayrollRuleDef<V extends string> {
  /** The prefix of the `data-testid`s (`basis` | `price-base`). */
  testPrefix: string;
  label: string;
  windowTitle: string;
  loadFailed: string;
  legend: string;
  order: ReadonlyArray<V>;
  cards: Record<V, RuleCard>;
  /** A quiet line over the cards (the example of the numbers the cards speak about). */
  intro?: string;
  load: () => Promise<RuleInfo<V> | null>;
  write: (value: V, seen: RuleInfo<V>) => Promise<RuleInfo<V> | null>;
  cancel: (fromMonth: string) => Promise<RuleInfo<V> | null>;
  /** The 409 of a stale write: the current reading it carries (null: it is not that answer). */
  changed: (cause: unknown) => { current: RuleInfo<V> | null } | null;
  errorText: (cause: unknown) => string;
  /** The block «что изменится» (the server's lines) of the window for the value that is going to be chosen; a rule without it has `change_text` in the window instead. */
  preview?: (value: V, signal: AbortSignal) => Promise<string[]>;
}

type PreviewState<V extends string> = { value: V; status: "loading" } | { value: V; status: "ready"; lines: string[] } | { value: V; status: "failed"; words: string; retry: boolean } | null;

/** The height of the block «что изменится» of three one-line sentences: the skeleton holds the place of the block (the window does not jump when the lines come). */
const PREVIEW_MIN = "min-h-[4.75rem]";

/**
 * ALGO-64 (Э1-Э3): ONE row of a rule of the centre in «Настройки → Зарплата» and the window of its change.  The row (`since_line`), the waiting change (`pending_line` and «Отменить») and «Изменить…» after them; the window: the cards,
 * and under them either the sentence `change_text` of the server (the basis) or the block «что изменится» (the price base: a request of its own at the choice of another card, a skeleton of the same height while it loads, an amber
 * line with «Повторить» when it fails - then the change is not offered).  Every phrase is the server's; the window tells whether the choice acts at once or from the next month.  A write carries what this screen SAW
 * (`expected`); when the setting is not that any more the server answers 409 with the current state: the screen shows it and the sentence of the server and the owner chooses again - the window never closes silently.  A
 * waiting change is withdrawn by its own call (`DELETE …/pending?from=`), not by writing the value in force; choosing the value in force while a change waits is that withdrawal («Оставить как сейчас»).
 */
export function PayrollRuleSetting<V extends string>({ rule }: { rule: PayrollRuleDef<V> }) {
  const [info, setInfo] = useState<RuleInfo<V> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<V | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState<V>>(null);
  const [previewNonce, setPreviewNonce] = useState(0);
  const sequence = useRef(0);
  const name = useId();
  const p = rule.testPrefix;

  const load = useCallback(() => {
    const mine = ++sequence.current;
    setFailed(false);
    rule.load()
      .then((data) => { if (mine !== sequence.current) return; if (data) setInfo(data); else setFailed(true); })
      .catch(() => { if (mine === sequence.current) setFailed(true); });
  }, [rule]);
  useEffect(() => { load(); return () => { sequence.current += 1; }; }, [load, attempt]);

  // what the window starts from: a waiting change is what the centre has chosen next, otherwise the value in force
  const target: V | null = info ? (info.pending?.value ?? info.value) : null;
  const wanted = open && info !== null && choice !== null && choice !== target ? choice : null;      // the value whose consequences the window shows
  useEffect(() => {
    if (!rule.preview || wanted === null) { setPreview(null); return undefined; }
    const abort = new AbortController();
    setPreview({ value: wanted, status: "loading" });
    rule.preview(wanted, abort.signal)
      .then((lines) => { if (!abort.signal.aborted) setPreview(lines.length > 0 ? { value: wanted, status: "ready", lines } : { value: wanted, status: "failed", words: EFFECTS_FAILED_TEXT, retry: true }); })
      .catch((cause) => { if (!abort.signal.aborted) { const failure = probeFailureOf(cause); setPreview({ value: wanted, status: "failed", words: failure.retry ? EFFECTS_FAILED_TEXT : failure.message, retry: failure.retry }); } });
    return () => abort.abort();
  }, [rule, wanted, previewNonce]);

  if (failed) {
    return (
      <div role="alert" data-testid={`${p}-setting-error`} className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">
        {rule.loadFailed}
        <Button type="button" onClick={() => setAttempt((n) => n + 1)} variant="secondary" size="sm" className="border-danger-200 text-danger-700 hover:bg-danger-50">Повторить</Button>
      </div>
    );
  }
  if (info === null) return <div className="flex h-12 items-center"><Loader2 className="h-5 w-5 animate-spin text-primary-500" aria-label="Загрузка" /></div>;

  const openWindow = () => { setChoice(target); setError(null); setRowError(null); setPreview(null); setOpen(true); };
  const closeWindow = () => { if (!saving) setOpen(false); };
  const keeping = choice !== null && choice === info.value;          // the value in force chosen again: with a waiting change that is its withdrawal, without one there is nothing to do
  const returning = keeping && info.pending !== null;
  const unchanged = choice === null || choice === target;
  const shown = preview !== null && preview.value === choice ? preview : null;
  const previewOff = rule.preview !== undefined && !unchanged && (shown === null || shown.status !== "ready");

  /** 409 of a stale write: take the current state of the server in, say its sentence; returns whether it was that answer. */
  const refusedAsChanged = (cause: unknown, say: (text: string) => void): boolean => {
    const stale = rule.changed(cause);
    if (!stale) return false;
    if (stale.current) setInfo(stale.current);
    setChoice(null);
    say(rule.errorText(cause));
    return true;
  };

  const submit = async () => {
    if (choice === null || unchanged || saving || previewOff) return;
    setSaving(true);
    setError(null);
    try {
      const next = returning && info.pending ? await rule.cancel(info.pending.from_month) : await rule.write(choice, info);
      if (next) setInfo(next); else load();
      setRowError(null);
      setOpen(false);
    } catch (cause) {
      if (!refusedAsChanged(cause, setError)) setError(rule.errorText(cause));
    } finally {
      setSaving(false);
    }
  };

  const cancelPending = async () => {
    if (!info.pending || saving) return;
    setSaving(true);
    setRowError(null);
    try {
      const next = await rule.cancel(info.pending.from_month);
      if (next) setInfo(next); else load();
    } catch (cause) {
      if (!refusedAsChanged(cause, setRowError)) setRowError(rule.errorText(cause));
    } finally {
      setSaving(false);
    }
  };

  const why = unchanged ? (choice === null ? BASIS_STEP_WHY : info.same_reason ?? BASIS_PICK_OTHER) : rule.preview && shown?.status === "loading" ? EFFECTS_LOADING_TEXT : null;
  return (
    <div data-testid={`${p}-setting`} className="md:flex md:items-start md:justify-between md:gap-4">
      <div className="min-w-0">
        <p className={labelClasses}>{rule.label}</p>
        <p data-testid={`${p}-row`} className="text-sm text-slate-900">{info.since_line}</p>
        {info.pending && (
          <p data-testid={`${p}-pending`} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
            <span className="min-w-0">{info.pending_line}</span>
            <Button type="button" variant="ghost" size="sm" className="max-sm:-ml-3" onClick={() => void cancelPending()} disabled={saving} aria-label={info.cancel_label ?? undefined} data-testid={`${p}-pending-cancel`}>{BASIS_CANCEL_PENDING}</Button>
          </p>
        )}
        {rowError && <p role="alert" data-testid={`${p}-row-error`} className="mt-2 text-sm font-medium text-rose-700">{rowError}</p>}
      </div>
      <Button type="button" variant="secondary" size="md" className="mt-3 md:mt-0 md:shrink-0" onClick={openWindow} data-testid={`${p}-change`} aria-label={`Изменить: ${rule.label}`}>{info.chosen ? BASIS_CHANGE_BUTTON : BASIS_PICK_BUTTON}</Button>

      <Modal
        open={open}
        title={info.window_title ?? rule.windowTitle}
        description={info.now_line ?? basisNowLine(info.words)}
        onClose={closeWindow}
        busy={saving}
        size="md"
        footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
        footer={(
          <ModalActions
            primary={returning ? BASIS_KEEP_BUTTON : info.change_button}
            onPrimary={() => void submit()}
            disabled={unchanged || previewOff}
            why={why}
            busy={saving}
            onCancel={closeWindow}
            testId={`${p}-window-submit`}
          />
        )}
      >
        <div className="space-y-3">
          {(info.intro ?? rule.intro) && <p data-testid={`${p}-intro`} className="text-xs text-slate-600">{info.intro ?? rule.intro}</p>}
          <RuleChoiceCards options={info.options} order={rule.order} cards={rule.cards} choice={choice} onChoice={(value) => { setChoice(value); setError(null); }} name={name} legend={rule.legend} columns={1} disabled={saving} testPrefix={p} />
          {!rule.preview && !returning && <p data-testid={`${p}-change-text`} className="text-sm text-slate-700">{info.change_text}</p>}
          {rule.preview && shown?.status === "loading" && (
            <div role="status" aria-label={EFFECTS_LOADING_TEXT} data-testid={`${p}-preview-loading`} className={`${PREVIEW_MIN} space-y-2.5 pt-1`}>
              <SkeletonLine className="w-3/4" /><SkeletonLine className="w-1/2" /><SkeletonLine className="w-2/3" />
            </div>
          )}
          {rule.preview && shown?.status === "ready" && (
            <div data-testid={`${p}-preview`} className={`${PREVIEW_MIN} space-y-1.5 text-sm text-slate-700`}>
              {shown.lines.map((line) => <p key={line} className="[overflow-wrap:anywhere]">{tidyRuleText(line)}</p>)}
            </div>
          )}
          {rule.preview && shown?.status === "failed" && (
            <div role="alert" data-testid={`${p}-preview-failed`} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-warning-900">
              <span>{shown.words}</span>
              {shown.retry && <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewNonce((n) => n + 1)} data-testid={`${p}-preview-retry`}>{EFFECTS_RETRY_LABEL}</Button>}
            </div>
          )}
          {error && <p role="alert" data-testid={`${p}-window-error`} className="text-sm font-medium text-rose-700">{error}</p>}
        </div>
      </Modal>
    </div>
  );
}
