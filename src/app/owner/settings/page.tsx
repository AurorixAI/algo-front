"use client";

import { Select } from "@/components/ui/select";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { orgApi, authApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { Settings, Building2, Save, CheckCircle, Shield, Key, Wallet, ClipboardCheck, Banknote, Loader2, LucideIcon } from "lucide-react";
import {
  ATTENDANCE_SCOPE_KEYS,
  BILLING_DAY_LABEL,
  BILLING_DAY_RANGE,
  billingDayHint,
  DEFAULT_PAYMENT_SETTINGS,
  diffPaymentSettings,
  EXCUSE_DEADLINE_DAYS_RANGE,
  EXCUSE_DEADLINE_LESSONS_RANGE,
  EXPIRING_DAYS_RANGE,
  EXPIRING_LESSONS_RANGE,
  FIXED_DAY_HINT,
  LESSONS_PER_PAYMENT_RANGE,
  PAYMENT_MODELS,
  paymentModelOf,
  paymentModelPatch,
  paymentsScopeKeys,
  validatePaymentSettings,
  type PaymentModel,
  type PaymentSettings,
  type PaymentSettingsScope,
} from "@/lib/payments";
import {
  DEFAULT_DIVISOR,
  DEFAULT_PAYROLL_SETTINGS,
  DIVISOR_RANGE,
  PAYROLL_PACKAGE_TEXT,
  lineAmount,
  parseDivisor,
  payrollFormulaText,
  type PayrollSettings,
} from "@/lib/payroll";
import { PAYMENTS_SCOPE_KEYS, type PaymentSettingsUpdate } from "@/lib/payments";
import { confirmDebtsBody, conflictBlockOf, issuedOfAnswer, type IssuedBlock } from "@/lib/issued-debt";
import { ACCOUNTING_START_MIN, accountingStartImpactLines, accountingStartOpeningsToReview, formatDateRu, formatMoney, isIsoDate } from "@/lib/payments";
import { usePaymentsSummary } from "@/lib/payments-summary";
import { AccountingStartLine } from "@/components/payments/accounting-start-line";
import { HelpToggle } from "@/components/ui/help-toggle";
import { PayDueSetting, usePayDueProbe } from "@/components/settings/pay-due-setting";
import { payDueSavedText } from "@/lib/pay-due-setting";
import { HELP_LABEL, PAYMENTS_SECTION_DESCRIPTION, PAYMENTS_SECTION_HELP, PAYMENT_MODEL_ORDER, PAYMENT_MODEL_SHORT_HINT, RECOMMENDED_LABEL, RECOMMENDED_MODEL, BILLING_DAY_SHORT_HINT } from "@/lib/payf-settings";
import { CentreCancelSetting, PackageCancelHint } from "@/components/payments/centre-cancel-setting";
import { DaysOffPanel } from "@/components/schedule/days-off-panel";
import { openingsHref } from "@/lib/openings";
import { CANCELLED_LESSON_TEXT, REGIME_HINT, paymentsSavePlan } from "@/lib/payments-logica";
import { REGIME_CANCEL_COPY, REGIME_WINDOW, regimeChangeKind } from "@/lib/regime-preview";
import { RegimeChangeDialog, REGIME_OUTCOME_UNKNOWN, REGIME_REFRESH_FAILED, REGIME_REFRESH_LABEL, writeOutcomeUnknown } from "@/components/settings/regime-change-dialog";
import { PaymentsHistory } from "@/components/settings/payments-history";
import { EFFECTS_TIMEOUT_MS, EFFECTS_TIMEOUT_TEXT } from "@/lib/money-preview";
import { probeFailureOf } from "@/lib/probe-failure";
import { EFFECTS_RETRY_LABEL, effectLines, effectLineTexts, moneyEffectsOf } from "@/lib/money-effects";
import { DivisorEffects } from "@/components/payroll/divisor-effects";
import { PayrollBasisSetting } from "@/components/payroll/basis-setting";
import { PayrollPriceBaseSetting } from "@/components/payroll/price-base-setting";
import { buildDivisorBody, DIVISOR_FROM_LABEL, DIVISOR_HELP, divisorChangeText, divisorFor, divisorHistoryRows, divisorMonthTitle } from "@/lib/payroll-logica";
import { formatBusinessDate } from "@/lib/business-time";
import { monthOfDate as payrollMonthOf, rateMonthOptions } from "@/lib/payroll";
import { daysWord, lessonsWord } from "@/lib/plural";
import { effectiveRole } from "@/lib/role-home";
import {
  parseSettingsSection,
  reconcileDraft,
  SETTINGS_SECTIONS,
  settingsSectionHref,
  visibleSettingsSections,
  type SettingsSection as SectionKey,
} from "@/lib/settings-sections";
import { DateInput } from "@/components/ui/date-input";
import { Radio } from "@/components/ui/radio";
import { Notice } from "@/components/ui/notice";
import { NumberInput } from "@/components/ui/number-input";
import { useToast } from "@/components/ui/toast";
import { profileUpdateBody } from "@/lib/profile-form";
import { newPasswordProblem, PASSWORD_HINT } from "@/lib/set-password";
import { Button } from "@/components/ui/button";
import { SettingsSection } from "@/components/settings/settings-section";
import { LessonRulesSection } from "@/components/settings/lesson-rules-section";

const inputClasses = "w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all font-medium text-slate-900";
const labelClasses = "block text-sm font-semibold text-slate-700 mb-1.5";

const numberInputClasses = `${inputClasses} !w-24`;

/** `formError`: the refusal is the check of the form (nothing was sent), not an answer of the server. */
/** `code`: the code of the refusal of the server (`REGIME_PREVIEW_STALE`, ...), when it sent one. */
type SaveState = { saving: boolean; saved: boolean; error: string | null; formError?: boolean; code?: string | null; /** §89 п.4: the HTTP status of a failed write (0 = no answer) */ status?: number | null; /** LEDGER-FREEZE Б1: the FRESH block of a 409 «список долгов изменился» (its sentence is `error`). */ issued?: IssuedBlock | null };
const IDLE_SAVE: SaveState = { saving: false, saved: false, error: null };

/**
 * The payment settings are one record on the server but two sections on the screen («Оплаты»,
 * «Посещаемость»).  The draft lives here, so switching sections never loses typing, and each section
 * saves only its own fields.
 */
function usePaymentSettingsDraft(enabled: boolean) {
  const [status, setStatus] = useState<"loading" | "ready" | "unavailable">(enabled ? "loading" : "unavailable");
  const [loaded, setLoaded] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [form, setForm] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  /** The form as the person left it at this moment (written at once by every change; the answer of a save compares with it, not with the screen of a moment ago). */
  const latestForm = useRef<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [saves, setSaves] = useState<Record<PaymentSettingsScope, SaveState>>({ payments: IDLE_SAVE, attendance: IDLE_SAVE });
  /** Counts the changes the PERSON makes to the form (not the ones a saving writes back): a notice about a saved change goes out at the next one. */
  const [edits, setEdits] = useState(0);
  const refreshSummary = usePaymentsSummary((state) => state.refresh);

  /** §90 п.1: the second read (after a write whose outcome is unknown) never changes the state of the sections: it is `reading`, or `failed` (the words and «Повторить» stand where the person asked). */
  const [rereading, setRereading] = useState<"idle" | "reading" | "failed">("idle");
  const rereadingNow = useRef(false);
  /**
   * §89 п.4, §90 п.2: read the settings again after a write whose outcome is unknown.  Only the section «Оплаты» is replaced by what the server holds (its refusal left from before is gone);
   * what is typed in «Посещаемость» stays.  A failed read changes nothing but `rereading`.  `true` when the read answered.
   */
  const refresh = (): Promise<boolean> => {
    if (rereadingNow.current) return Promise.resolve(false);
    rereadingNow.current = true;
    setRereading("reading");
    return orgApi.getPaymentSettings()
      .then((data) => {
        const next = { ...DEFAULT_PAYMENT_SETTINGS, ...data };
        setLoaded(next);
        const merged: Record<string, unknown> = { ...latestForm.current, updated_by: next.updated_by, updated_at: next.updated_at };
        for (const key of PAYMENTS_SCOPE_KEYS) merged[key] = next[key];
        latestForm.current = merged as unknown as PaymentSettings;
        setForm(latestForm.current);
        setSaves((previous) => ({ ...previous, payments: IDLE_SAVE }));
        setRereading("idle");
        return true;
      })
      .catch(() => { setRereading("failed"); return false; })
      .finally(() => { rereadingNow.current = false; });
  };
  useEffect(() => {
    if (!enabled) { setStatus("unavailable"); return; }
    let cancelled = false;
    orgApi.getPaymentSettings()
      .then((data) => {
        if (cancelled) return;
        const next = { ...DEFAULT_PAYMENT_SETTINGS, ...data };
        setLoaded(next);
        latestForm.current = next;
        setForm(next);
        setStatus("ready");
      })
      .catch(() => { if (!cancelled) setStatus("unavailable"); });
    return () => { cancelled = true; };
  }, [enabled]);

  /** Spec 85: a write that is on its way (per section): typing while it goes neither lifts «Сохранение…» nor lets a second press send a second write beside it. */
  const inFlight = useRef<Record<PaymentSettingsScope, boolean>>({ payments: false, attendance: false });

  const patch = (scope: PaymentSettingsScope, next: Partial<PaymentSettings>) => {
    setSaves((previous) => ({ ...previous, [scope]: previous[scope].saving ? previous[scope] : IDLE_SAVE }));
    latestForm.current = { ...latestForm.current, ...next };
    setForm(latestForm.current);
    setEdits((count) => count + 1);
  };

  /** A refusal that was left from before does not belong to what the person opens next. */
  const dismiss = (scope: PaymentSettingsScope) => setSaves((previous) => ({ ...previous, [scope]: previous[scope].saving ? previous[scope] : IDLE_SAVE }));

  const setSave = (scope: PaymentSettingsScope, state: SaveState) =>
    setSaves((previous) => ({ ...previous, [scope]: state }));

  /** `true` when the settings are saved (or there was nothing to save); the window of a change of the mode closes only then. */
  const save = async (scope: PaymentSettingsScope, extra: Partial<PaymentSettingsUpdate> = {}): Promise<boolean> => {
    if (inFlight.current[scope]) return false;
    const problem = validatePaymentSettings(form, scope);
    if (problem) { setSave(scope, { saving: false, saved: false, error: problem, formError: true }); return false; }
    // Only the fields this section shows: a hidden leftover (the other model's size, say) is not sent.
    const keys = scope === "payments" ? paymentsScopeKeys(paymentModelOf(form)) : ATTENDANCE_SCOPE_KEYS;
    // the section «Оплаты» sends the same body the window asked about (one function: `paymentsSavePlan`)
    const changes = scope === "payments" ? paymentsSavePlan(loaded, form).body : diffPaymentSettings(loaded, form, keys);
    const flashSaved = () => {
      setSave(scope, { saving: false, saved: true, error: null });
      setTimeout(() => setSaves((previous) => ({ ...previous, [scope]: { ...previous[scope], saved: false } })), 3000);
    };
    if (Object.keys(changes).length === 0) { flashSaved(); return true; }
    setRereading("idle");
    setSave(scope, { saving: true, saved: false, error: null });
    inFlight.current[scope] = true;
    try {
      const updated = await orgApi.updatePaymentSettings({ ...changes, ...extra });
      const next = { ...DEFAULT_PAYMENT_SETTINGS, ...updated };
      setLoaded(next);
      // Only this section's fields are taken from the answer: what the other section has typed stays, and so does a field the person changed AFTER pressing the button
      // (it is still the form's value, not the saved one: «Сохранить» stays on for it; the message says only what went).
      const previous = latestForm.current;
      const merged: Record<string, unknown> = { ...previous, updated_by: next.updated_by, updated_at: next.updated_at };
      let typedAfterPressing = false;
      for (const key of keys) {
        const typedAfter = JSON.stringify((previous as unknown as Record<string, unknown>)[key]) !== JSON.stringify((form as unknown as Record<string, unknown>)[key]);
        if (typedAfter) typedAfterPressing = true; else merged[key] = next[key];
      }
      latestForm.current = merged as unknown as PaymentSettings;
      setForm(latestForm.current);
      // «Сохранено» says that the form is saved: a field changed after the press is not (the button stays on, the message above names what went)
      if (typedAfterPressing) setSave(scope, { saving: false, saved: false, error: null }); else flashSaved();
      void refreshSummary(true, { recheck: true });
      return true;
    } catch (e: any) {
      const debts = conflictBlockOf(e);
      setSave(scope, { saving: false, saved: false, error: e.message || "Ошибка сохранения", code: e.code ?? null, status: typeof e.status === "number" ? e.status : null, ...(debts ? { issued: debts.block } : {}) });
      return false;
    } finally {
      inFlight.current[scope] = false;
    }
  };

  return { status, form, loaded, saves, edits, patch, dismiss, save, refresh, rereading };
}

type PaymentSettingsDraft = ReturnType<typeof usePaymentSettingsDraft>;

/**
 * «Зарплата»: one number - the divisor of the formula.  Read when the section is first opened (the owner's
 * route; nobody else sees the section), saved on its own button.
 */
function usePayrollSettingsDraft(enabled: boolean) {
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "unavailable">("idle");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<PayrollSettings>(DEFAULT_PAYROLL_SETTINGS);
  const [text, setText] = useState(String(DEFAULT_DIVISOR));
  /** F7: the divisor acts from the 1st of a month (`YYYY-MM`; `2020-01` = from the very start); the current month by default. */
  const [validFrom, setValidFromState] = useState(() => payrollMonthOf(formatBusinessDate()));
  const [save, setSave] = useState<SaveState>(IDLE_SAVE);
  const [effects, setEffects] = useState<string[]>([]);      // Money-1 A3: the saved sheets the new divisor moves
  const touched = useRef(false);

  useEffect(() => {
    if (!enabled || status === "ready") return;
    let cancelled = false;
    setStatus("loading");
    orgApi.getPayrollSettings()
      .then((data) => {
        if (cancelled) return;
        setLoaded(data);
        // what the owner has already typed is not overwritten by a late answer
        if (!touched.current) setText(String(data.divisor));
        setStatus("ready");
      })
      .catch(() => { if (!cancelled) setStatus("unavailable"); });
    return () => { cancelled = true; };
    // `status` is read only to skip a second request once the answer is in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, attempt]);

  const change = (value: string) => {
    touched.current = true;
    setSave(IDLE_SAVE); setEffects([]);
    setText(value.replace(/\D/g, "").slice(0, 2));
  };
  const setValidFrom = (month: string) => { touched.current = true; setSave(IDLE_SAVE); setValidFromState(month); };

  const submit = async () => {
    const parsed = parseDivisor(text);
    if (parsed.value === null) { setSave({ saving: false, saved: false, error: parsed.error }); return; }
    setSave({ saving: true, saved: false, error: null });
    try {
      const updated = await orgApi.setPayrollDivisor(buildDivisorBody(parsed.value, validFrom));
      setLoaded(updated);
      setText(String(updated.divisor));
      setEffects(effectLineTexts(effectLines(moneyEffectsOf(updated), { done: true })));
      setSave({ saving: false, saved: true, error: null });
      setTimeout(() => setSave((previous) => ({ ...previous, saved: false })), 3000);
    } catch (e: any) {
      setSave({ saving: false, saved: false, error: e.message || "Ошибка сохранения" });
    }
  };

  return { status, loaded, text, save, effects, change, submit, validFrom, setValidFrom, retry: () => setAttempt((n) => n + 1) };
}

type PayrollSettingsDraft = ReturnType<typeof usePayrollSettingsDraft>;

function NumberField({
  id, label, value, range, onChange, suffix,
}: {
  id: string;
  label: string;
  value: number;
  range: { min: number; max: number };
  onChange: (value: number) => void;
  suffix?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClasses}>{label}</label>
      <div className="flex items-center gap-2">
        <NumberInput
          id={id}
          min={range.min}
          max={range.max}
          value={Number.isNaN(value) ? "" : String(value)}
          onChange={(next) => onChange(next === "" ? NaN : Number(next))}
          wrapperClassName="w-24"
          className={inputClasses}
        />
        {suffix && <span className="text-sm text-slate-600">{suffix}</span>}
      </div>
    </div>
  );
}

/** «Оплаты»: how the center counts the paid period and whether administrators may enter payments. */
// Money-2 Э9: «Общий месяц» first, with «рекомендуем»
const shownModels = PAYMENT_MODEL_ORDER.map((key) => PAYMENT_MODELS.find((option) => option.key === key)!);

function PaymentsSettingsSection({ draft, onNotify }: { draft: PaymentSettingsDraft; onNotify: (text: string) => void }) {
  const { form, loaded, saves } = draft;
  const payDueProbe = usePayDueProbe(form, loaded);
  const accountingChanged = Boolean(form.accounting_start_date) && form.accounting_start_date !== loaded.accounting_start_date;
  const [impact, setImpact] = useState<{ date: string; lines: string[]; toReview: number; error: string | null; retry?: boolean; issued: IssuedBlock | null } | null>(null);
  const [impactNonce, setImpactNonce] = useState(0);
  // What a new start of the accounting changes (the dry run of the server): asked once the owner stops typing the date.
  useEffect(() => {
    const date = form.accounting_start_date;
    if (!accountingChanged || !date || !isIsoDate(date)) { setImpact(null); return; }
    let cancelled = false;
    let giveUp: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      // §89 п.6: a calculation that does not answer in the common time counts as failed (the same limit as every window of money)
      giveUp = setTimeout(() => { if (!cancelled) { cancelled = true; setImpact({ date, lines: [], toReview: 0, error: EFFECTS_TIMEOUT_TEXT, retry: true, issued: null }); } }, EFFECTS_TIMEOUT_MS);
      orgApi.previewPaymentSettings({ accounting_start_date: date })
        .then((answer) => { if (!cancelled) { if (giveUp) clearTimeout(giveUp); setImpact({ date, lines: accountingStartImpactLines(answer.impact), toReview: accountingStartOpeningsToReview(answer.impact), error: null, issued: issuedOfAnswer(answer) }); } })
        // The server refuses a date later than the earliest payment («Есть оплаты до этой даты: …») or before 2020: its sentence goes under the field (no «Повторить»); a transient failure speaks with OUR words and has it.
        .catch((cause) => { if (!cancelled) { if (giveUp) clearTimeout(giveUp); const failure = probeFailureOf(cause, "Не удалось проверить дату"); setImpact({ date, lines: [], toReview: 0, error: failure.message, retry: failure.retry, issued: null }); } });
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); if (giveUp) clearTimeout(giveUp); };
  }, [accountingChanged, form.accounting_start_date, impactNonce]);
  // §89 п.5: the same rule as the term: a date whose calculation is on its way or failed shuts «Сохранить» of the section (the date is saved only after the person saw what it changes)
  const accountingDateAsked = accountingChanged && Boolean(form.accounting_start_date) && isIsoDate(form.accounting_start_date as string);
  const accountingShown = impact && impact.date === form.accounting_start_date ? impact : null;
  const accountingPending = accountingDateAsked && accountingShown === null;
  const accountingFailed = accountingDateAsked && accountingShown?.error != null;
  // «Повторить» shows «Считаем…» at once: the old words of the failure are gone
  const retryAccounting = () => { setImpact(null); setImpactNonce((value) => value + 1); };
  const state = saves.payments;
  // LEDGER-FREEZE Б1: the block of the dry run of a new start (or the fresh one after a 409) - «Сохранить и подтвердить долг» sends the list the person saw
  const shownIssued = accountingChanged ? (state.issued ?? (impact && impact.date === form.accounting_start_date ? impact.issued : null)) : null;
  const confirmExtra: Partial<PaymentSettingsUpdate> = shownIssued ? confirmDebtsBody(shownIssued) : {};
  const model = paymentModelOf(form);
  // F12: a new mode starts for each student from the start of his next period; the dry run says whom it touches and when.
  // the window opens only when the way changes by its MEANING (like the server decides): a leftover of a click through another card is an ordinary change of the section
  // the dry run of the window is asked with EXACTLY the body that «Сохранить» sends (one function builds both)
  const { body: saveBody, regimeDiff, regimeChanged, termChanged } = paymentsSavePlan(loaded, form);
  // Money-1 B3: «Сохранить» of a change of the mode opens the window that says, per student, what it does (the dry run is asked inside it)
  const [regimeOpen, setRegimeOpen] = useState(false);
  // the window opens clean: a refusal of an earlier attempt is not shown in it
  const saveSection = () => { if (regimeChanged) { draft.dismiss("payments"); setRegimeOpen(true); } else void draft.save("payments", confirmExtra).then(afterSave); };
  // the words of the notice about a saved change name WHAT was changed (a way, a day, a size of a package, a return); it goes out at the next change of the form
  const [regimeSaved, setRegimeSaved] = useState<string | null>(null);
  // the day of the calculation the owner looked at goes with the saving: a calculation that went stale is refused by the server
  const confirmRegime = (computedOn: string | null, cancel: boolean) => {
    if (state.saving) return;
    const saved = cancel ? REGIME_CANCEL_COPY.saved : REGIME_WINDOW[regimeChangeKind(regimeDiff)].saved;
    void draft.save("payments", { ...confirmExtra, ...(computedOn ? { preview_computed_on: computedOn } : {}) }).then(afterSave).then((ok) => { if (ok) { setRegimeOpen(false); setRegimeSaved(saved); } });
  };
  // §89 п.4: the outcome of the write is unknown - the settings are read again (what is saved is what the server has) and the window closes; nothing is written a second time
  const refreshRegime = () => { void draft.refresh().then((ok) => { if (ok) setRegimeOpen(false); }); };
  // the server says the way does not change after all (`regime_impact: null`): no window is needed, the section is saved as usual
  const saveWithoutWindow = () => { setRegimeOpen(false); void draft.save("payments", confirmExtra).then(afterSave); };
  useEffect(() => { setRegimeSaved(null); }, [draft.edits]);
  const patch = (next: Partial<PaymentSettings>) => draft.patch("payments", next);
  const choose = (key: PaymentModel) => patch(paymentModelPatch(key));
  const payDueMaxDays = usePaymentsSummary((summary) => summary.payDueMaxDays);
  // the term is a part of the form: its message («Срок оплаты — 10 дней») comes after the SAVE of the section, when the term was among the changes
  const afterSave = (ok: boolean) => { if (ok && termChanged) onNotify(payDueSavedText(model === "lessons" ? form.pay_due_lessons : form.pay_due_days, model === "lessons")); return ok; };

  return (
    <SettingsSection
      title="Оплаты"
      description={PAYMENTS_SECTION_DESCRIPTION}
      icon={Wallet}
      onSave={saveSection}
      saving={state.saving}
      saved={state.saved}
      saveText={shownIssued ? "Сохранить и подтвердить долг" : undefined}
      disabledSave={payDueProbe.failed || payDueProbe.pending || accountingFailed || accountingPending}
    >
      <RegimeChangeDialog open={regimeOpen} changes={regimeDiff} body={saveBody} newIsPackage={model === "lessons"} saving={state.saving} error={state.error} errorKind={state.formError ? "form" : "server"} errorCode={state.code} errorStatus={state.status ?? null} rereading={draft.rereading} onRefresh={refreshRegime} onConfirm={confirmRegime} onNoImpact={saveWithoutWindow} onClose={() => setRegimeOpen(false)} />
      <AccountingStartLine
        loaded={loaded.accounting_start_date ?? null}
        value={form.accounting_start_date ?? null}
        onChange={(next) => patch({ accounting_start_date: next || loaded.accounting_start_date || null })}
        impact={impact}
        pending={accountingPending}
        onRetry={retryAccounting}
        openingsHref={openingsHref("/owner/payments")}
        minDate={ACCOUNTING_START_MIN}
        formatDate={formatDateRu}
        inputClassName={inputClasses}
        bounds={loaded.accounting_start_bounds ?? null}
        issued={shownIssued}
        issuedMessage={state.issued ? state.error : null}
      />

      <fieldset>
        <legend className={labelClasses}>
          Как считать оплату
          <HelpToggle label={HELP_LABEL} testId="payments-help">
            <span className="block">{PAYMENTS_SECTION_HELP} {CANCELLED_LESSON_TEXT}</span>
            {shownModels.map((option) => <span key={option.key} className="mt-0.5 block"><b className="font-semibold">{option.title}.</b> {option.hint}</span>)}
          </HelpToggle>
        </legend>
        <div className="grid grid-cols-1 gap-3 2xl:grid-cols-3">
          {shownModels.map((option) => (
            <label
              key={option.key}
              className={`flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 ${model === option.key ? "border-primary-400 bg-primary-50/60" : "border-slate-200 hover:bg-slate-50"}`}
            >
              <Radio
                name="payments-model"
                checked={model === option.key}
                onChange={() => choose(option.key)}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{option.title}{option.key === RECOMMENDED_MODEL && <span data-testid="model-recommended" className="ml-2 inline-block rounded-full bg-emerald-50 px-2 py-0.5 align-middle text-[11px] font-semibold text-emerald-800">{RECOMMENDED_LABEL}</span>}</span>
                <span className="block text-xs text-slate-500">{PAYMENT_MODEL_SHORT_HINT[option.key]}</span>
              </span>
            </label>
          ))}
        </div>
        {/* the warning is for the moment of a CHANGE (unsaved): it says when the new mode starts and whom it touches */}
        {regimeChanged && <p className="mt-2 text-xs text-slate-500" data-testid="regime-hint">{REGIME_HINT}</p>}
      </fieldset>

      {model === "fixed_day" && (
        <div className="space-y-2 rounded-xl bg-slate-50 px-4 py-3">
          <label htmlFor="payments-billing-day" className={labelClasses}>{BILLING_DAY_LABEL}</label>
          <div className="flex flex-wrap items-center gap-3">
            <Select
              id="payments-billing-day"
              value={String(Number.isNaN(form.billing_day) ? 1 : form.billing_day)}
              onChange={(e) => patch({ billing_day: Number(e.target.value) })}
              options={Array.from({ length: BILLING_DAY_RANGE.max - BILLING_DAY_RANGE.min + 1 }, (_, index) => BILLING_DAY_RANGE.min + index).map((day) => ({ value: String(day), label: String(day) }))}
              className="!w-24"
              buttonClassName="bg-slate-50 py-2.5"
            />
            <span className="text-sm text-slate-600">{billingDayHint(form.billing_day)}</span>
          </div>
          <p className="text-xs text-slate-500">
            {BILLING_DAY_SHORT_HINT}
            <HelpToggle label={HELP_LABEL}>{FIXED_DAY_HINT} Число от 1 до 28, чтобы период не зависел от длины месяца.</HelpToggle>
          </p>
        </div>
      )}

      <PayDueSetting form={form} loaded={loaded} model={model} maxDays={payDueMaxDays} onChange={patch} probe={payDueProbe} />

      {model === "lessons" ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <NumberField
            id="payments-lessons"
            label="Уроков в одной оплате"
            value={form.lessons_per_payment}
            range={LESSONS_PER_PAYMENT_RANGE}
            onChange={(value) => patch({ lessons_per_payment: value })}
          />
          <NumberField
            id="payments-expiring-lessons"
            label="Предупреждать, когда останется уроков"
            value={form.expiring_lessons}
            range={EXPIRING_LESSONS_RANGE}
            onChange={(value) => patch({ expiring_lessons: value })}
          />
        </div>
      ) : (
        <NumberField
          id="payments-expiring-days"
          label="Предупреждать за сколько дней до конца оплаты"
          value={form.expiring_days}
          range={EXPIRING_DAYS_RANGE}
          onChange={(value) => patch({ expiring_days: value })}
        />
      )}

      {model === "lessons" ? <PackageCancelHint /> : <CentreCancelSetting value={form.centre_cancel_recalc} serverHint={loaded.recalc_hint} onChange={(next) => patch({ centre_cancel_recalc: next })} />}

      <div className="flex items-start justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3">
        <div>
          <p id="payments-admin-label" className="text-sm font-semibold text-slate-900">Администратор работает с деньгами</p>
          <p className="mt-0.5 text-xs text-slate-500">Принимает оплаты, исправляет и отменяет их, прощает суммы, возвращает деньги, меняет цены групп и остатки на начало. Зарплата остаётся скрытой.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={form.admin_can_manage}
          aria-labelledby="payments-admin-label"
          onClick={() => patch({ admin_can_manage: !form.admin_can_manage })}
          className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors ${form.admin_can_manage ? "bg-primary-600" : "bg-slate-300"}`}
        >
          <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${form.admin_can_manage ? "translate-x-5" : ""}`} />
        </button>
      </div>

      {regimeSaved && <Notice variant="info" testId="regime-saved" role="status">{regimeSaved}</Notice>}
      <PaymentsHistory refreshKey={loaded.updated_at ?? ""} />

      {state.error && !state.issued && !regimeOpen && state.formError !== true && writeOutcomeUnknown(state.status) && (
        <Notice variant="error" title={draft.rereading === "failed" ? REGIME_REFRESH_FAILED : REGIME_OUTCOME_UNKNOWN} testId="settings-outcome-unknown" role="alert" action={<Button variant="secondary" loading={draft.rereading === "reading"} onClick={() => void draft.refresh()}>{draft.rereading === "failed" ? EFFECTS_RETRY_LABEL : REGIME_REFRESH_LABEL}</Button>} />
      )}
      {state.error && !state.issued && !regimeOpen && !(state.formError !== true && writeOutcomeUnknown(state.status)) && (
        <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">{state.error}</p>
      )}
    </SettingsSection>
  );
}

/** «Посещаемость»: until when an excused absence can be confirmed.  Both rules stay: a center may still have old packages. */
function AttendanceSettingsSection({ draft }: { draft: PaymentSettingsDraft }) {
  const { form, saves } = draft;
  const state = saves.attendance;
  const patch = (next: Partial<PaymentSettings>) => draft.patch("attendance", next);

  return (
    <SettingsSection
      title="Посещаемость"
      description="До какого срока можно подтвердить уважительный пропуск, прежде чем у ученика закончится оплата."
      icon={ClipboardCheck}
      onSave={() => void draft.save("attendance")}
      saving={state.saving}
      saved={state.saved}
    >
      <div className="space-y-5 text-sm text-slate-700">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="payments-excuse-days" className="font-semibold text-slate-700">Оплата по месяцам: за</label>
            <NumberInput
              id="payments-excuse-days"
              min={EXCUSE_DEADLINE_DAYS_RANGE.min}
              max={EXCUSE_DEADLINE_DAYS_RANGE.max}
              value={Number.isNaN(form.excuse_deadline_days) ? "" : String(form.excuse_deadline_days)}
              onChange={(next) => patch({ excuse_deadline_days: next === "" ? NaN : Number(next) })}
              wrapperClassName="w-24"
              className={inputClasses}
            />
            <span>{daysWord(form.excuse_deadline_days)} до конца оплаты</span>
          </div>
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="payments-excuse-lessons" className="font-semibold text-slate-700">Пакет уроков: когда осталось</label>
            <NumberInput
              id="payments-excuse-lessons"
              min={EXCUSE_DEADLINE_LESSONS_RANGE.min}
              max={EXCUSE_DEADLINE_LESSONS_RANGE.max}
              value={Number.isNaN(form.excuse_deadline_lessons) ? "" : String(form.excuse_deadline_lessons)}
              onChange={(next) => patch({ excuse_deadline_lessons: next === "" ? NaN : Number(next) })}
              wrapperClassName="w-24"
              className={inputClasses}
            />
            <span>{lessonsWord(form.excuse_deadline_lessons)}</span>
          </div>
        </div>
        <p className="text-xs text-slate-500">Каждое правило действует для учеников со своим способом оплаты: по месяцам или пакетом уроков.</p>
      </div>

      {state.error && (
        <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">{state.error}</p>
      )}
    </SettingsSection>
  );
}

/** «Зарплата»: the divisor of the payroll formula, with the formula in words and a worked example. */
function PayrollSettingsSection({ draft }: { draft: PayrollSettingsDraft }) {
  const parsed = parseDivisor(draft.text);
  const divisor = parsed.value ?? draft.loaded.divisor;
  // The partner's own numbers: 450 000 per month, 50 %, 11 lessons.
  const example = lineAmount({ fee: 450_000, percentHundredths: 5000, divisor, lessons: 11 });
  // nothing to save: the same divisor from the month it already acts from (or from the current month, which is where it is now)
  const history = draft.loaded.history ?? [];
  const inForce = divisorFor(history, draft.validFrom, draft.loaded.divisor);
  const unchanged = parsed.value !== null && parsed.value === inForce;
  const rows = divisorHistoryRows(history);
  const months = rateMonthOptions(formatBusinessDate());

  return (
    <SettingsSection
      title="Зарплата"
      description="Как считается зарплата преподавателей. Настройка влияет на новые расчёты: сохранённые ведомости не меняются."
      icon={Banknote}
      onSave={() => void draft.submit()}
      saving={draft.save.saving}
      saved={draft.save.saved}
      disabledSave={draft.status !== "ready" || unchanged}
    >
      <PayrollBasisSetting />
      <PayrollPriceBaseSetting />
      {draft.status === "loading" || draft.status === "idle" ? (
        <div className="flex h-24 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary-500" /></div>
      ) : draft.status === "unavailable" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">
          Не удалось загрузить настройки зарплаты.
          <Button type="button" onClick={draft.retry} variant="secondary" size="sm" className="border-danger-200 text-danger-700 hover:bg-danger-50">Повторить</Button>
        </div>
      ) : (
        <>
          <div>
            <label htmlFor="payroll-divisor" className={labelClasses}>Делитель</label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                id="payroll-divisor"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={draft.text}
                aria-invalid={Boolean(draft.save.error) || parsed.value === null}
                aria-describedby="payroll-divisor-help"
                onChange={(event) => draft.change(event.target.value)}
                className={numberInputClasses}
              />
              <span className="text-sm text-slate-600">от {DIVISOR_RANGE.min} до {DIVISOR_RANGE.max}, по умолчанию {DEFAULT_DIVISOR}</span>
            </div>
          </div>

          <div>
            <label htmlFor="payroll-divisor-from" className={labelClasses}>{DIVISOR_FROM_LABEL}</label>
            <Select
              id="payroll-divisor-from"
              value={draft.validFrom}
              onChange={(event) => draft.setValidFrom(event.target.value)}
              options={months.map((option) => ({ value: option.value, label: option.value === draft.validFrom ? divisorMonthTitle(option.value) : option.label }))}
              className="!w-60"
              buttonClassName="py-2.5"
            />
            <p className="mt-1.5 text-xs text-slate-500" data-testid="divisor-change">{divisorChangeText(parsed.value, draft.validFrom, inForce)}</p>
            <p className="mt-0.5 text-xs text-slate-500">{DIVISOR_HELP}</p>
          </div>

          {rows.length > 0 && (
            <div>
              <p className={labelClasses}>История делителя</p>
              <ul className="space-y-1 text-sm text-slate-700" data-testid="divisor-history">
                {rows.map((row) => <li key={row.key} className="tabular-nums">{row.text}</li>)}
              </ul>
            </div>
          )}

          <div id="payroll-divisor-help" className="space-y-2 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
            <p className="font-semibold text-slate-900">{payrollFormulaText(divisor)}</p>
            <p>
              Например: {formatMoney(450_000)} × 50 % ÷ {divisor} × 11 уроков = <span className="font-semibold">{formatMoney(example)}</span>.
            </p>
            <p className="text-xs text-slate-500">{PAYROLL_PACKAGE_TEXT}</p>
            <p className="text-xs text-slate-500">Сумма строки округляется до целого сума (половина — вверх), итог — сумма строк.</p>
          </div>
        </>
      )}

      {draft.save.error && (
        <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">{draft.save.error}</p>
      )}
      <DivisorEffects lines={draft.effects} />
    </SettingsSection>
  );
}

/** Left menu on a computer, scrolling tabs on a phone; the section is in the address (`?section=`). */
function SectionNav({ sections, active, onSelect }: { sections: SectionKey[]; active: SectionKey; onSelect: (key: SectionKey) => void }) {
  const items = SETTINGS_SECTIONS.filter((section) => sections.includes(section.key));
  return (
    <nav aria-label="Разделы настроек" className="min-w-0 md:sticky md:top-6 md:self-start">
      <ul className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 md:flex-col md:overflow-visible md:bg-transparent md:p-0">
        {items.map(({ key, label }) => (
          <li key={key} className="shrink-0 md:shrink">
            <a
              href={settingsSectionHref(key)}
              aria-current={active === key ? "page" : undefined}
              onClick={(event) => { event.preventDefault(); onSelect(key); }}
              className={`block whitespace-nowrap rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors md:px-4 ${
                active === key
                  ? "bg-white text-slate-900 shadow-sm md:bg-slate-900 md:text-white"
                  : "text-slate-500 hover:text-slate-800 md:hover:bg-slate-100"
              }`}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function OwnerSettingsPage() {
  // The page reads `?section=`, so it needs a Suspense boundary above it.
  return (
    <Suspense fallback={<div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary-500" /></div>}>
      <OwnerSettingsContent />
    </Suspense>
  );
}

function OwnerSettingsContent() {
  const { showToast, toastNode } = useToast();
  const { org, user } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // /owner/* is for the owner only (N13 P1.5); the check stays as a second line behind the layout guard.
  const isOwner = effectiveRole(user) === "owner";
  const paymentSettings = usePaymentSettingsDraft(isOwner);

  // A section the user may not see is not offered; the payment sections wait for the server to confirm the right.
  const sections = visibleSettingsSections({ isOwner, paymentSettingsReadable: paymentSettings.status !== "unavailable" });
  const requestedSection = searchParams?.get("section");
  const section = parseSettingsSection(requestedSection, sections);
  const payrollSettings = usePayrollSettingsDraft(isOwner && section === "payroll");
  const waitingForPaymentSettings = isOwner
    && paymentSettings.status === "loading"
    && (requestedSection === "payments" || requestedSection === "attendance");
  const selectSection = (key: SectionKey) => {
    router.replace(`${pathname}${settingsSectionHref(key)}`, { scroll: false });
  };

  // Forms
  const [orgForm, setOrgForm] = useState({ name: "", city: "", phone: "" });
  const [profileForm, setProfileForm] = useState({ first_name: "", last_name: "", language: "ru" });
  const [passwordForm, setPasswordForm] = useState({ old_password: "", new_password: "", confirm: "" });

  // Loading States
  const [savingOrg, setSavingOrg] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  // Success States
  const [savedOrg, setSavedOrg] = useState(false);
  const [savedProfile, setSavedProfile] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  // A form is filled from the store, but never over unsaved typing: the session sync replaces `user` whenever
  // the tab gets focus, and saving one section changes only that section's record.
  // The organisation is stored at sign-in; a session restored from the cookies alone (cleared site data, another device, the e2e
  // sign-in) has `org: null`, and the form would stay empty — a blank name that a «Сохранить» would then try to write.  Read it once.
  useEffect(() => {
    if (org) return;
    let alive = true;
    orgApi.get().then((loaded) => {
      if (alive && loaded) useAuthStore.setState((state) => (state.org ? {} : { org: loaded }));
    }).catch(() => { /* the form stays empty; the next visit tries again */ });
    return () => { alive = false; };
  }, [org]);
  const orgBase = useRef<typeof orgForm | null>(null);
  const profileBase = useRef<typeof profileForm | null>(null);
  useEffect(() => {
    if (!org) return;
    const next = { name: org.name || "", city: org.city || "", phone: org.phone || "" };
    const base = orgBase.current;
    orgBase.current = next;
    setOrgForm((draft) => reconcileDraft(draft, base, next));
  }, [org]);
  useEffect(() => {
    if (!user) return;
    const next = { first_name: user.first_name || "", last_name: user.last_name || "", language: user.language || "ru" };
    const base = profileBase.current;
    profileBase.current = next;
    setProfileForm((draft) => reconcileDraft(draft, base, next));
  }, [user]);

  const handleSaveOrg = async () => {
    setSavingOrg(true);
    try {
      const updated = await orgApi.update(orgForm);
      useAuthStore.setState((state) => ({
        org: { ...state.org, ...(updated ?? orgForm) },
      }));
      setSavedOrg(true);
      setTimeout(() => setSavedOrg(false), 3000);
    } catch (e: any) {
      showToast(e.message || "Не удалось сохранить. Повторите попытку.", "error");
    } finally {
      setSavingOrg(false);
    }
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await authApi.updateProfile(profileUpdateBody(profileForm));
      useAuthStore.setState((state) => ({
        user: { ...state.user, ...(updated ?? profileForm) },
      }));
      setSavedProfile(true);
      setTimeout(() => setSavedProfile(false), 3000);
    } catch (e: any) {
      showToast(e.message || "Не удалось сохранить. Повторите попытку.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (passwordForm.new_password !== passwordForm.confirm) {
      setPasswordMsg({ type: 'error', text: "Новые пароли не совпадают" });
      return;
    }
    const problem = newPasswordProblem(passwordForm.new_password);
    if (problem) {
      setPasswordMsg({ type: 'error', text: problem });
      return;
    }
    setSavingPassword(true);
    setPasswordMsg(null);
    try {
      await authApi.changePassword(passwordForm.old_password, passwordForm.new_password);
      setPasswordMsg({ type: 'success', text: "Пароль успешно изменён" });
      setPasswordForm({ old_password: "", new_password: "", confirm: "" });
      setTimeout(() => setPasswordMsg(null), 4000);
    } catch (e: any) {
      setPasswordMsg({ type: 'error', text: e.message || "Ошибка смены пароля" });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="w-full max-w-[1400px] mx-auto pb-12">
      <div className="mb-6 md:mb-8">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 md:text-2xl">Настройки</h1>
        <p className="text-slate-500 mt-1 font-medium">Управляйте данными организации и вашим личным профилем</p>
      </div>

      <div className="flex flex-col gap-4 md:grid md:grid-cols-[220px_minmax(0,1fr)] md:items-start md:gap-8">
        <SectionNav sections={sections} active={section} onSelect={selectSection} />

        <div className="min-w-0 rounded-3xl border border-slate-200/50 bg-white/50 p-3 shadow-sm sm:p-6 lg:p-8">
          {waitingForPaymentSettings && (
            <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary-500" /></div>
          )}

          {!waitingForPaymentSettings && section === "organization" && (
            <SettingsSection
              title="Организация"
              description="Общие данные вашей организации. Они будут отображаться в приглашениях, отчетах и квитанциях."
              icon={Building2}
              onSave={handleSaveOrg}
              saving={savingOrg}
              saved={savedOrg}
            >
              <div>
                <label htmlFor="owner-settings-nazvanie-organizatsii" className={labelClasses}>Название организации</label>
                <input
                  id="owner-settings-nazvanie-organizatsii"
                  value={orgForm.name}
                  onChange={(e) => { const name = e.target.value; setOrgForm((prev) => ({ ...prev, name })); }}
                  className={inputClasses}
                  placeholder="Например, Школа Алгоритмики"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="owner-settings-gorod" className={labelClasses}>Город</label>
                  <input
                    id="owner-settings-gorod"
                    value={orgForm.city}
                    onChange={(e) => { const city = e.target.value; setOrgForm((prev) => ({ ...prev, city })); }}
                    className={inputClasses}
                    placeholder="Москва"
                  />
                </div>
                <div>
                  <label htmlFor="owner-settings-telefon" className={labelClasses}>Телефон</label>
                  <input
                    id="owner-settings-telefon"
                    value={orgForm.phone}
                    onChange={(e) => { const phone = e.target.value; setOrgForm((prev) => ({ ...prev, phone })); }}
                    className={inputClasses}
                    placeholder="+7 (999) 000-00-00"
                  />
                </div>
              </div>
            </SettingsSection>
          )}

          {!waitingForPaymentSettings && section === "payments" && <PaymentsSettingsSection draft={paymentSettings} onNotify={(text) => showToast(text)} />}
          {!waitingForPaymentSettings && section === "attendance" && <AttendanceSettingsSection draft={paymentSettings} />}
          {section === "days_off" && <DaysOffPanel />}
          {section === "lessons" && <LessonRulesSection />}
          {section === "payroll" && <PayrollSettingsSection draft={payrollSettings} />}

          {!waitingForPaymentSettings && section === "profile" && (
          <SettingsSection
            title="Профиль"
            description="Ваши личные данные. Имя и фамилия будут видны другим сотрудникам организации."
            icon={Settings}
            onSave={handleSaveProfile}
            saving={savingProfile}
            saved={savedProfile}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label htmlFor="owner-settings-imya" className={labelClasses}>Имя</label>
                <input
                  id="owner-settings-imya"
                  value={profileForm.first_name}
                  onChange={(e) => { const first_name = e.target.value; setProfileForm((prev) => ({ ...prev, first_name })); }}
                  className={inputClasses}
                />
              </div>
              <div>
                <label htmlFor="owner-settings-familiya" className={labelClasses}>Фамилия</label>
                <input
                  id="owner-settings-familiya"
                  value={profileForm.last_name}
                  onChange={(e) => { const last_name = e.target.value; setProfileForm((prev) => ({ ...prev, last_name })); }}
                  className={inputClasses}
                />
              </div>
            </div>
            <div>
              <label htmlFor="owner-settings-yazyk-interfeysa" className={labelClasses}>Язык интерфейса</label>
              <Select
                id="owner-settings-yazyk-interfeysa"
                value={profileForm.language}
                onChange={(e) => { const language = e.target.value; setProfileForm((prev) => ({ ...prev, language })); }}
                options={[{ value: "ru", label: "Русский" }, { value: "en", label: "English" }]}
                buttonClassName="py-2.5"
              />
            </div>
          </SettingsSection>
          )}

          {!waitingForPaymentSettings && section === "security" && (
          <SettingsSection
            title="Безопасность"
            description="Изменение пароля для доступа к вашей учетной записи. Используйте надежный пароль."
            icon={Key}
            onSave={handleChangePassword}
            saving={savingPassword}
            saved={passwordMsg?.type === 'success'}
            saveText="Обновить пароль"
            disabledSave={!passwordForm.old_password || !passwordForm.new_password}
          >
            <div className="space-y-6">
              <div>
                <label htmlFor="owner-settings-tekuschiy-parol" className={labelClasses}>Текущий пароль</label>
                <input
                  id="owner-settings-tekuschiy-parol"
                  type="password" autoComplete="current-password"
                  value={passwordForm.old_password}
                  onChange={(e) => setPasswordForm({ ...passwordForm, old_password: e.target.value })}
                  className={inputClasses}
                  placeholder="••••••••"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <label htmlFor="owner-settings-novyy-parol" className={labelClasses}>Новый пароль</label>
                  <input
                    id="owner-settings-novyy-parol"
                    type="password" autoComplete="new-password"
                    value={passwordForm.new_password}
                    onChange={(e) => setPasswordForm({ ...passwordForm, new_password: e.target.value })}
                    className={inputClasses}
                    placeholder={PASSWORD_HINT}
                  />
                </div>
                <div>
                  <label htmlFor="owner-settings-povtorite-parol" className={labelClasses}>Повторите пароль</label>
                  <input
                    id="owner-settings-povtorite-parol"
                    type="password" autoComplete="new-password"
                    value={passwordForm.confirm}
                    onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })}
                    className={inputClasses}
                    placeholder="••••••••"
                  />
                </div>
              </div>

              {/* Password Message */}
              {passwordMsg && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className={`flex items-center gap-2 p-3 rounded-xl text-sm font-medium ${
                    passwordMsg.type === 'success'
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                      : "bg-rose-50 text-rose-700 border border-rose-100"
                  }`}
                >
                  {passwordMsg.type === 'success' ? <CheckCircle className="w-4 h-4" /> : <Shield className="w-4 h-4" />}
                  {passwordMsg.text}
                </motion.div>
              )}
            </div>
          </SettingsSection>
          )}
        </div>
      </div>
      {toastNode}
    </div>
  );
}
