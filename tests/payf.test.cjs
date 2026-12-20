// PAY-F (payments): the forecast of a package, «Выходной день центра», the recalculation for the lessons the centre cancelled, the names of the ways to count.
// Spec: artifacts/payf/PAY_F_SPEC.md (parts 1-4, scenarios 1-17); the server side is tested in auth-service (tests/test_payf_*.py).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const compile = (jsx) => (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, ...(jsx ? { jsx: ts.JsxEmit.ReactJSX } : {}) },
  }).outputText, filename);
};
require.extensions[".ts"] = compile(false);
require.extensions[".tsx"] = compile(true);
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(__dirname, "..", "src", request.slice(2)) : request, ...rest);
};
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const F = require(path.join(root, "src/lib/payf.ts"));
const P = require(path.join(root, "src/lib/payments.ts"));
const L = require(path.join(root, "src/lib/payments-ledger.ts"));
const S = require(path.join(root, "src/lib/settings-sections.ts"));
const plain = (text) => text.replace(/\u2060/g, "").replace(/[\u00a0\u202f]/g, " ");

const PACKAGE = { status: "active", period_mode: "lessons", lessons_total: 12, lessons_left: 12, paid_until: null, paid_through_forecast: "2026-10-30" };

// ---- part 1: the forecast ---------------------------------------------------------------------------------------------------------------------------------

test("1. a package says «хватит до ~30.10 (по расписанию)»: the forecast is the package bar's (forecastText), the label is the server's", () => {
  assert.equal(F.forecastText(PACKAGE), "хватит до ~30.10 (по расписанию)");
  assert.equal(F.forecastText({ ...PACKAGE, paid_through_forecast: "2026-11-02" }), "хватит до ~02.11 (по расписанию)");      // scenario 2
  assert.equal(F.forecastText({ ...PACKAGE, paid_through_forecast: "2026-11-06" }), "хватит до ~06.11 (по расписанию)");      // scenario 3
  const progress = require(path.join(root, "src/lib/package-progress.ts")).packageProgress(PACKAGE);
  assert.equal(progress.leftText, "Осталось 12 из 12 уроков");
  assert.equal(progress.forecastLine, "Хватит примерно до 30.10 по расписанию");
  // PAY-DUE 151: a paid package has no label of the server - nothing is said in its place; the count, the bar and the forecast are `PackageProgress`
  assert.equal(require(path.join(root, "src/lib/pay-state.ts")).payLabel({ state: "paid", state_text: null }).text, null);
  assert.equal(P.statusDetail, undefined);
});

test("1. N = 0: «пакет закончился»; no forecast from an older server; a monthly mode never has one", () => {
  assert.equal(F.forecastText({ ...PACKAGE, lessons_left: 0, paid_through_forecast: null }), "пакет закончился");
  assert.equal(F.forecastText({ ...PACKAGE, paid_through_forecast: undefined }), "");
  assert.equal(F.forecastText({ status: "active", period_mode: "calendar", paid_through_forecast: "2026-10-30" }), "");
});

test("1. the amber label of a package that runs out is the server's («Осталось 2 урока»); its progress line is amber and carries the forecast", () => {
  const label = require(path.join(root, "src/lib/pay-state.ts")).payLabel({ state: "expiring", state_text: "Осталось 2 урока" });
  assert.deepEqual([label.text, label.tone], ["Осталось 2 урока", "warn"]);
  const p = require(path.join(root, "src/lib/package-progress.ts")).packageProgress({ ...PACKAGE, status: "expiring", lessons_left: 2, paid_through_forecast: "2026-10-23" });
  assert.deepEqual([p.tone, p.leftText, p.forecastLine, p.shortText, p.percent], ["warning", "Осталось 2 из 12 уроков", "Хватит примерно до 23.10 по расписанию", "2/12 уроков", 17]);
});

test("1. the forecast is on the list, the group tab and the student's block, and not on the receipt or the statement", () => {
  assert.match(read("src/components/payments/payments-page.tsx"), /<PackageProgress row=\{row\} variant="compact" bare=\{Boolean\(label\.text\)\} \/>/);
  assert.match(read("src/components/groups/group-payments-tab.tsx"), /<PackageProgress row=\{view\.row\} variant="compact" bare=\{Boolean\(view\.chip\.label\)\}/);
  assert.match(read("src/components/payments/membership-payments.tsx"), /<PackageProgress row=\{row\}/);
  for (const file of ["src/components/payments/receipt-view.tsx", "src/lib/payments-ledger.ts"]) assert.doesNotMatch(read(file), /paid_through_forecast|forecastText/, file);
});

// ---- part 4: the names -----------------------------------------------------------------------------------------------------------------------------------------

test("4. ONE dictionary of the names: settings, hints and the statement read the same words", () => {
  assert.deepEqual(P.PAYMENT_MODELS.map((m) => [m.key, m.title]), [
    ["payment_date", "Свой месяц у каждого ученика"], ["fixed_day", "Общий месяц для всех"], ["lessons", "Пакет уроков"]]);
  assert.equal(P.PAYMENT_MODELS[0].hint, "Месяц считается с даты «Оплата с» — по умолчанию это первое занятие ученика в группе: 05.10 → 04.11");
  assert.equal(P.PAYMENT_MODELS[1].hint, "У всех один период, например с 1-го по последнее число; первый неполный месяц и месяц, в котором группа открылась, — по урокам");
  assert.match(P.PAYMENT_MODELS[2].hint, /отменённые уроки не списываются/);
  assert.equal(P.paymentModelTitle("fixed_day"), "Общий месяц для всех");
  // the statement's title of a package is taken from the dictionary, not typed again
  const words = L.chargeWords({ kind: "package", period_from: "2026-09-25", period_to: "2026-10-21", price: { amount: 500000, source: "group" }, days_text: null, lessons: { in_part: 12, in_period: 12 }, basis: "lessons" });
  assert.equal(words.title, `${P.paymentModelTitle("lessons")} 25.09–21.10 (12 из 12 уроков)`);
  // the old names are gone from every screen text
  const screens = ["src/lib/payments.ts", "src/lib/payments-ledger.ts", "src/app/owner/settings/page.tsx", "src/components/payments/centre-cancel-setting.tsx"].map(read).join("\n");
  assert.doesNotMatch(screens, /От даты оплаты|Единый день оплаты/);
  assert.match(P.validatePaymentSettings({ ...P.DEFAULT_PAYMENT_SETTINGS, billing_day: 40 }), /^День, с которого начинается общий месяц/);
});

// ---- part 3: the setting, the kind of a cancellation, the deduction -----------------------------------------------------------------------------

test("3. the setting «Уроки, отменённые центром» belongs to the monthly modes only, off by default, sent as a PATCH", () => {
  assert.equal(P.DEFAULT_PAYMENT_SETTINGS.centre_cancel_recalc, false);
  assert.ok(P.paymentsScopeKeys("payment_date").includes("centre_cancel_recalc") && P.paymentsScopeKeys("fixed_day").includes("centre_cancel_recalc"));
  assert.ok(!P.paymentsScopeKeys("lessons").includes("centre_cancel_recalc"));                     // a package never charges a cancelled lesson
  const on = { ...P.DEFAULT_PAYMENT_SETTINGS, centre_cancel_recalc: true };
  assert.deepEqual(P.diffPaymentSettings(P.DEFAULT_PAYMENT_SETTINGS, on, P.paymentsScopeKeys("payment_date")), { centre_cancel_recalc: true });
  const settings = read("src/lib/payf-settings.ts");
  assert.match(settings, /Уроки, отменённые центром, при помесячной оплате/);
  assert.match(settings, /label: "Не пересчитывать"/);
  assert.match(settings, /label: "Уменьшать долг сразу"/);
  assert.match(read("src/app/owner/settings/page.tsx"), /model === "lessons" \? <PackageCancelHint \/> : <CentreCancelSetting/);
});

test("3. the dialog of a cancellation asks «По вине центра» (default) or «Праздник, выходной» and sends it", () => {
  assert.deepEqual(F.CANCELLATION_KINDS.map((k) => [k.key, k.label]), [["centre", "По вине центра"], ["holiday", "Праздник, выходной"]]);
  assert.equal(F.DEFAULT_CANCELLATION_KIND, "centre");
  for (const file of ["src/components/groups/lesson-action-sheet.tsx", "src/components/attendance/cancel-missed-lesson-modal.tsx"]) {
    const source = read(file);
    assert.match(source, /<CancellationKindField canChooseKind=\{(canChooseKind|moneyRight)\}/, file);          // the field gets the right to choose
    assert.match(source, /cancellationKindBody\(/, file);                                            // and what is sent goes through the one rule below
  }
  // W1 F4: the decision about a request and the pack decision choose the kind too (administrator / owner only: the page is theirs), and send it
  for (const file of ["src/components/substitutions/decision-dialog.tsx", "src/components/substitutions/bulk-dialog.tsx"]) assert.match(read(file), /<CancellationKindField canChooseKind=\{(canChooseKind|moneyRight)\} value=\{cancelKind\}/, file);
  // W1 F1: the teacher's pages (teacher only: the layout lets nobody else in) never ask for a kind - a teacher does not cancel, «Урока не было» is always «по вине центра»
  for (const file of ["src/app/teacher/schedule/page.tsx", "src/app/teacher/dashboard/page.tsx"]) assert.doesNotMatch(read(file), /CancellationKindField/, file);
  const api = read("src/lib/api.ts");
  assert.equal((api.match(/cancellationKind\?: CancellationKind/g) || []).length, 2);              // the lesson cancel and «Урока не было»
});

test("3. only the money right chooses the kind (Г-16); without it nothing is sent", () => {
  assert.equal(F.canChooseCancellationKind, undefined, "the role-based rule is gone: the one function is canManageMoney");
  assert.deepEqual(F.cancellationKindBody("holiday", true), { cancellationKind: "holiday" });
  assert.deepEqual(F.cancellationKindBody("holiday", false), {});                                    // never «holiday» without the right: the server would answer 403
  assert.deepEqual(F.cancellationKindBody("centre", false), {});
  assert.equal(F.canChangeKind(true, "centre"), true);
  assert.equal(F.canChangeKind(true, "holiday"), true);
  assert.equal(F.canChangeKind(true, "day_off"), false);                                             // a day off: change the day off
  assert.equal(F.canChangeKind(true, null), false);                                                  // an old cancellation or a move has no kind
  assert.equal(F.canChangeKind(false, "centre"), false);
});

test("2. the lesson sheet: every step starts clean (the reducer the sheet runs on)", () => {
  const { sheetReducer, FRESH_DRAFT } = require(path.join(root, "src/lib/cancel-sheet.ts"));
  let draft = FRESH_DRAFT;
  const run = (action) => { draft = sheetReducer(draft, action); return draft; };
  run({ type: "open", mode: "cancel" });
  run({ type: "reason", reason: "Нет света" });
  run({ type: "kind", kind: "holiday" });
  assert.deepEqual(draft, { mode: "cancel", reason: "Нет света", kind: "holiday" });
  run({ type: "mode", mode: "menu" });                                                               // «Назад»: only the step changes
  assert.deepEqual(draft, { mode: "menu", reason: "Нет света", kind: "holiday" });
  run({ type: "open", mode: "cancel" });                                                             // the next time the dialog opens it is clean
  assert.deepEqual(draft, { mode: "cancel", reason: "", kind: "centre" });
  run({ type: "kind", kind: "holiday" });
  run({ type: "close" });                                                                            // closing forgets everything
  assert.deepEqual(draft, FRESH_DRAFT);
  assert.equal(FRESH_DRAFT.kind, "centre");
  run({ type: "open", mode: "cancel" });
  run({ type: "kind", kind: "holiday" });
  run({ type: "reset" });                                                                            // after a save
  assert.deepEqual(draft, { mode: "cancel", reason: "", kind: "centre" });
  run({ type: "open", mode: "kind", kind: "holiday" });                                              // «Изменить причину» starts from the kind it is changed to
  assert.deepEqual(draft, { mode: "kind", reason: "", kind: "holiday" });
  assert.match(read("src/components/groups/lesson-action-sheet.tsx"), /useReducer\(sheetReducer, FRESH_DRAFT\)/);
});

test("3. the deduction: «−46 000 сум: урок 21.10 отменён центром»; the statement row, the tile and the identity know it", () => {
  const line = { lesson_date: "2026-10-21", lesson_id: "lesson-wed", amount: 46000, text: "−46 000 сум: урок 21.10 отменён центром" };
  assert.equal(F.recalcText(line), line.text);
  assert.equal(plain(F.recalcText({ lesson_date: "2026-10-21", amount: 46000 })), "−46 000 сум: урок 21.10 отменён центром");        // built here when an older answer has no text
  assert.deepEqual(F.recalcLines([line, { ...line, lesson_id: "x", lesson_date: "2026-10-23", amount: 46000, text: "" }]).total, 92000);
  assert.deepEqual(F.recalcLines(undefined), { texts: [], total: 0 });
  const summary = { charged: 600000, paid: 0, transferred_in: 0, written_off: 0, recalculated: 46000, refunded: 0, transferred_out: 0, unpaid: 554000, advance: 0, paid_until: null, status: "none", reconciles: true };
  assert.equal(L.statementDiff(summary), 0);                                                         // charged - recalculated = debt
  assert.equal(L.statementReconciles({ summary, rows: [] }), true);
  assert.equal(L.statementReconciles({ summary: { ...summary, recalculated: 0 }, rows: [] }), false);
  const tiles = L.statementTotals(summary);
  assert.deepEqual(tiles.map((t) => t.key), ["charged", "paid", "recalculated"]);          // 14Б.7: the state is on the right of the summary, not a tile
  assert.equal(tiles.find((t) => t.key === "recalculated").label, "Перерасчёт");
  assert.equal(L.statementTotals({ ...summary, recalculated: 0 }).some((t) => t.key === "recalculated"), false);       // only when there is something
  const row = { seq: 2, date: "2026-10-21", type: "recalc", title: "Перерасчёт: урок 21.10 отменён центром", debit: 0, credit: 46000, outflow: 0, balance_after: -554000, balance_text: "Долг 554 000",
    details: { allocations: [], recalc: line }, voided_at: null, voided_by_name: null, void_reason: null };
  assert.equal(L.STATEMENT_TYPE_LABEL.recalc, "Перерасчёт");
  assert.equal(plain(L.effectText(row)), "+46 000");
  const norm = L.normalizeStatement({ membership: {}, as_of: "2026-10-25", mode: "calendar", accounting_start: "2026-09-01", summary, rows: [row], voided: [], upcoming: [] });
  assert.equal(norm.summary.recalculated, 46000);
  assert.equal(norm.rows[0].details.recalc.text, line.text);
  const entries = L.buildStatementItems(norm, null).filter((item) => item.kind === "row");
  assert.equal(entries[0].title, "Перерасчёт: урок 21.10 отменён центром");
  assert.equal(entries[0].tag, "перерасчёт");
  assert.equal(plain(entries[0].sub), "−46 000 сум");                                                 // the title names the lesson, the quiet line carries the amount only
  assert.deepEqual(L.statementRowNotes(row).map(plain), ["−46 000 сум"]);
  assert.equal(entries[0].paid, 46000);
  assert.equal(L.statementIconKind({ type: "recalc", cancelled: false, replaced: null }), "writeoff");
});

test("3. the preview keeps the deductions; the dialog and the receipt show them", () => {
  const raw = { as_of: "2026-10-25", mode: "calendar", price: {}, due: {}, suggested_amount: 554000, amount: null, result: null, warnings: [],
    recalc: [{ lesson_date: "2026-10-21", lesson_id: "lesson-wed", amount: 46000, text: "−46 000 сум: урок 21.10 отменён центром" }] };
  assert.equal(L.normalizePreview(raw).recalc.length, 1);
  assert.deepEqual(L.normalizePreview({ ...raw, recalc: undefined }).recalc, []);                    // an older server
  assert.match(read("src/components/payments/payment-dialog.tsx"), /<RecalcNote lines=\{latest\?\.recalc\}/);
  assert.match(read("src/components/payments/receipt-view.tsx"), /<RecalcNote lines=\{receipt\.recalc\}/);
  const note = read("src/components/payments/recalc-note.tsx");
  assert.match(note, /RECALC_HEADING/);
  assert.equal(F.RECALC_HEADING, "Перерасчёт за уроки, отменённые центром");
});

// ---- part 2: «Выходной день центра» ---------------------------------------------------------------------------------------------------------------------

test("2. the form: a date or a range of up to 14 days, a reason of 3 characters", () => {
  const ok = { dateFrom: "2026-10-21", dateTo: "", reason: "Хайит" };
  assert.equal(F.dayOffError(ok), null);
  assert.deepEqual(F.dayOffBody(ok), { dateFrom: "2026-10-21", dateTo: "2026-10-21", reason: "Хайит" });
  assert.deepEqual(F.dayOffBody({ ...ok, reason: "  Новый   год " }), { dateFrom: "2026-10-21", dateTo: "2026-10-21", reason: "Новый год" });
  assert.equal(F.dayOffError({ ...ok, dateTo: "2026-11-03" }), null);                                // 14 days
  assert.equal(F.dayOffError({ ...ok, dateTo: "2026-11-04" }), "Выходной — не больше 14 дней подряд");
  assert.equal(F.dayOffError({ ...ok, dateTo: "2026-10-20" }), "Конец выходного раньше его начала");
  assert.equal(F.dayOffError({ ...ok, reason: "ab" }), "Укажите причину — не менее 3 символов");
  assert.equal(F.dayOffError({ ...ok, dateFrom: "" }), "Укажите дату");
  assert.equal(F.dayOffError({ dateFrom: "2026-12-25", dateTo: "2027-01-07", reason: "Каникулы" }), null);                 // over a new year: 14 days
});

test("2. the words: the span, the line of the journal, the warning of a new lesson", () => {
  assert.equal(F.dayOffSpan({ dateFrom: "2026-10-21", dateTo: "2026-10-21" }), "21.10.2026");
  assert.equal(F.dayOffSpan({ dateFrom: "2026-10-21", dateTo: "2026-10-23" }), "21.10.2026–23.10.2026");
  assert.equal(F.dayOffLine({ id: "d", dateFrom: "2026-10-21", dateTo: "2026-10-21", reason: "Хайит", createdAt: null, createdByName: null, voidedAt: null, active: true }), "Хайит · 21.10.2026");
  assert.equal(F.dayOffLine({ id: "d", dateFrom: "2026-10-21", dateTo: "2026-10-21", reason: "Хайит", createdAt: null, createdByName: null, voidedAt: "x", active: false }), "Хайит · 21.10.2026", "DAYOFF-2А Э7: the line carries no state; «Отменённые» / «Прошедшие» are the sections of the list (dom-dayoff1-screens)");
  assert.equal(F.dayOffWarning({ reason: "Хайит" }), "Это выходной день центра («Хайит»). Урок всё равно можно добавить.");
  assert.equal(F.dayOffWarning(null), null);
  assert.equal(plain(F.dayOffLessonLine({ groupId: "g", groupName: "Группа 5", lessonId: "l", date: "2026-10-21", startTime: "10:00", endTime: "11:00", reason: "У урока идёт экзамен" })), "ср, 21 октября · 10:00–11:00 · Группа 5 — У урока идёт экзамен");
  assert.equal(F.dayOffSummary, undefined, "LESSON-TAILS Э2: the sentence over the list is the server's `title`; the screen does not cut the text by the colon");
});

test("2. the student's card says «Урок отменён: выходной (Хайит)»; any other cancellation still has no reason", () => {
  const SUB = require(path.join(root, "src/lib/substitutions.ts"));
  assert.equal(SUB.studentNoticeLabel({ kind: "cancelled", holiday: "Хайит" }), "Урок отменён: выходной (Хайит)");
  assert.equal(SUB.studentNoticeLabel({ kind: "cancelled" }), "Урок отменён");
  assert.equal(SUB.studentNoticeLabel({ kind: "cancelled", holiday: null }), "Урок отменён");
  const rows = SUB.studentLessonRows([], [{ lessonId: "lesson-wed", date: "2026-10-21", groupId: "g", groupName: "Группа 1", kind: "cancelled", holiday: "Хайит" }], () => null);
  assert.equal(rows[0].noticeText, "Урок отменён: выходной (Хайит)");
});

test("2. where it lives: the owner's settings (a section), the administrator's settings, the hint under the date of a new lesson", () => {
  assert.ok(S.SETTINGS_SECTIONS.some((s) => s.key === "days_off" && s.label === "Выходные дни"));
  assert.ok(S.visibleSettingsSections({ isOwner: true, paymentSettingsReadable: true }).includes("days_off"));
  assert.ok(!S.visibleSettingsSections({ isOwner: false, paymentSettingsReadable: true }).includes("days_off"));
  assert.match(read("src/app/owner/settings/page.tsx"), /section === "days_off" && <DaysOffPanel/);
  assert.match(read("src/app/admin/settings/page.tsx"), /<DaysOffPanel \/>/);
  assert.match(read("src/components/schedule/lesson-slot-fields.tsx"), /<DayOffWarning date=\{date\} \/>/);
  const dialog = read("src/components/schedule/day-off-dialog.tsx");
  assert.match(dialog, /Назначить выходной/);                                                         // UX pack №12: the button names the action
  assert.match(dialog, /previewDayOff/);
  assert.match(dialog, /Не будут отменены/);
  const panel = read("src/components/schedule/days-off-panel.tsx");
  assert.match(panel, /Отменить выходной/);
  assert.match(panel, /voidDayOff\(day\.id, true\)/);                                                 // the lists first (dry run), then the action
  const api = read("src/lib/api.ts");
  for (const route of ["/auth/org/days-off/preview", "/auth/org/days-off\"", "/auth/org/days-off/for-date", "/void"]) assert.ok(api.includes(route), route);
});

test("the pages grew by an import and a field each: the new screens are components", () => {
  const lines = (file) => read(file).split("\n").length;
  // measured on the production commit 7c616a1 (before PAY-F)
  const limits = { "src/app/owner/settings/page.tsx": 951 + 8 + 8 /* PAY-DUE: «Срок оплаты» is a component; the page grew by an import, the adopt of the draft and one line */, "src/app/teacher/schedule/page.tsx": 3210 + 8, "src/app/teacher/dashboard/page.tsx": 2841 + 12,
    "src/app/admin/settings/page.tsx": 107 + 6 + 1 + 5 + 3 /* PAY-DUE: the read-only term is a component */ /* WAVE E: the read-only e-mail component, the password check; UX pack №7: the card of the days off goes below for an administrator without the money access */, "src/components/payments/payment-dialog.tsx": 22 + 459 + 3 + 5 + 8 + 2 /* Money-1 V: the reason of a correction, the cheque line, the already-voided note, a ref against a double press */ /* re-audit В3 + the flat «Готово» */ /* UX pack §5.1: the rows of the student, the folded line of the teachers, the footer */ /* WB-P5 R3: the text of a 409 after a lost answer */ + 8 /* Money-1 R3 #15: the dry run of the payment - one hook (`use-payment-effects`) and one block */ + 1 /* Money-1 B9: the repeated-payment note is a component */ + 2 /* Money-1 B9 R3 №3: the warnings after a save without the repeat */ + 5 /* Money-1 Г-4б: the dry run of a correction is a hook (`use-replace-effects`): its import, the call, the block of the server's sentence, the wait of the button */ + 6 /* ALGO-82: the refusal «сумма изменилась» is a hook (`use-stale-refresh`): its import and call, the numbers of the calculation in the request, the button without a calculation, the notice */, "src/components/payments/receipt-view.tsx": 297 + 3,
    "src/components/groups/lesson-action-sheet.tsx": 4 /* К3 круг 3: «Назначить того, кто провёл» is off with the reason on the card */ + 3 /* G3M Ф3: the reason «Отметить посещаемость» is off */ + 338 + 12 + 26 + 17 + 8 + 40 + 4 + 2 /* owner 11.11: the end «later than the start» says why (an import and a line) */ /* Money-1 R3 K2: the preview of «Вернуть урок» (one hook, one block) and `onReload` */ + 1 /* LESSON-RULES: the waiting cancellation is a component (`SheetWaitingNotice`): one line */ + 2 /* LESSON-RULES пачка 3: the double import is two lines, one import of the words of the toast */ + 32 /* DAYOFF-2А: the dry run of the change of the kind and the block «выдано» (`kindChangeView`, `IssuedDebtBlock`), the confirmed list of debts on the two saves, the note of a lesson under a day off is a component (`SheetDayOffNote`) */ + 3 /* S-Y1: `unreadable` - the words and the off button of a block that cannot be read */ + 3 /* ALGO-95: the sentence of a lesson before the students (a prop and its box) */ };   // + 12: the sheet of P1.1 (moveOnly), counted after the merge of 25.10; + 17: «Вернуть урок» (W1 F3); + 40: Money-1 A2/A3 - three buttons and the three windows (own components) of «Вернуть урок» (held), «Вернуть на отметку», «Отменить решение»
  for (const [file, limit] of Object.entries(limits)) assert.ok(lines(file) <= limit, `${file}: ${lines(file)} > ${limit}`);
});

// ---- the new components render (server-side render: no browser, no network) ----------------------------------------------------------------------------

test("the small components render their words", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const html = (element) => renderToStaticMarkup(element).replace(/<!-- -->/g, "");
  const { RecalcNote } = require(path.join(root, "src/components/payments/recalc-note.tsx"));
  const line = { lesson_date: "2026-10-21", lesson_id: "l", amount: 46000, text: "−46 000 сум: урок 21.10 отменён центром" };
  const note = html(React.createElement(RecalcNote, { lines: [line] }));
  assert.match(note, /Перерасчёт за уроки, отменённые центром/);
  assert.match(note, /−46 000 сум: урок 21\.10 отменён центром/);
  assert.equal(html(React.createElement(RecalcNote, { lines: [] })), "");
  assert.equal(html(React.createElement(RecalcNote, { lines: undefined })), "");

  const { CancellationKindField } = require(path.join(root, "src/components/attendance/cancellation-kind-field.tsx"));
  const field = html(React.createElement(CancellationKindField, { value: "centre", onChange() {}, canChooseKind: true }));
  assert.match(field, /По вине центра/);
  assert.match(field, /Праздник, выходной/);
  assert.match(field, /Ученикам: влияние на оплату уточняется/);
  assert.match(field, /Ученикам: без перерасчёта/);
  assert.equal((field.match(/Преподавателю: урок не входит в зарплату/g) ?? []).length, 1, "the teacher is said ONCE under both options (re-audit С3)");
  assert.match(field, /aria-describedby="[^"]+"/);                                                   // the hint is tied to the field and to its radios
  assert.match(html(React.createElement(CancellationKindField, { value: "holiday", onChange() {}, canChooseKind: true })), /Вид отмены/);
  assert.equal(html(React.createElement(CancellationKindField, { value: "centre", onChange() {}, canChooseKind: false })), "");     // a teacher sees no choice

  const { CentreCancelSetting } = require(path.join(root, "src/components/payments/centre-cancel-setting.tsx"));
  const setting = html(React.createElement(CentreCancelSetting, { value: false, onChange() {} }));
  assert.match(setting, /Уроки, отменённые центром, при помесячной оплате/);
  assert.match(setting, /Не пересчитывать/);
  assert.match(setting, /Уменьшать долг сразу/);
  assert.equal((setting.match(/checked=""/g) || []).length, 1);

  const { DayOffWarning } = require(path.join(root, "src/components/schedule/day-off-warning.tsx"));
  assert.equal(html(React.createElement(DayOffWarning, { date: "2026-10-21" })), "");                      // nothing until the server says it is a day off
});

test("the panel of the days off renders (before the list arrives) and the dialog of a cancellation field is the same in every place", () => {
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { DaysOffPanel } = require(path.join(root, "src/components/schedule/days-off-panel.tsx"));
  const html = renderToStaticMarkup(React.createElement(DaysOffPanel));
  assert.match(html, /Выходной день центра/);
  // R3 #1 (I-6): giving or cancelling a day off cancels the lessons of the whole centre - the money right only; nobody signed in = no right, the journal stays
  assert.doesNotMatch(html, /Назначить выходной/);
  assert.match(html, /data-testid="day-off-no-right"/);
  assert.match(html, /Загрузка…/);
  assert.match(html, /Назначает и отменяет владелец или администратор с доступом к деньгам\. Список выходных виден вам, менять его нельзя\./, "UX pack №7: ONE short line for who cannot give a day off");
  assert.doesNotMatch(html, /уроки всех групп отменяются сразу/);
  const { DayOffDialog } = require(path.join(root, "src/components/schedule/day-off-dialog.tsx"));
  assert.equal(renderToStaticMarkup(React.createElement(DayOffDialog, { open: false, onClose() {}, onDone() {} })), "");              // closed: nothing
});


test("1. the forecast says «прогноз недоступен» when the server sent an empty day for a package that is not over", () => {
  assert.equal(F.forecastText({ ...PACKAGE, paid_through_forecast: null }), "прогноз недоступен");
  assert.equal(require(path.join(root, "src/lib/package-progress.ts")).packageProgress({ ...PACKAGE, paid_through_forecast: null }).forecastLine, "Прогноз недоступен");
  assert.equal(F.forecastText({ ...PACKAGE, paid_through_forecast: undefined }), "");                  // an older server: no field, no word
  assert.equal(F.forecastText({ ...PACKAGE, lessons_left: 0, paid_through_forecast: null }), "пакет закончился");
});

test("2. the dry run of a day off asks for the dates only; the dialog's lists and notes", () => {
  assert.deepEqual(F.dayOffPreviewBody({ dateFrom: "2026-10-21", dateTo: "" }), { dateFrom: "2026-10-21", dateTo: "2026-10-21" });
  assert.equal(F.dayOffDatesError({ dateFrom: "2026-10-21", dateTo: "2026-11-04" }), "Выходной — не больше 14 дней подряд");
  assert.equal(F.dayOffDatesError({ dateFrom: "2026-10-21", dateTo: "" }), null);                    // no reason is needed to look
  assert.equal(F.dayOffError({ dateFrom: "2026-10-21", dateTo: "", reason: "" }), "Укажите причину — не менее 3 символов");
  const dialog = read("src/components/schedule/day-off-dialog.tsx");
  assert.match(dialog, /\[open, datesProblem, key\]/);                                                // the effect does not depend on the reason
  assert.match(dialog, /orgApi\.previewDayOff\(dayOffPreviewBody\(form\)\)/);
  assert.match(dialog, /aria-label=\{title\}/);                                                     // the list is named; a long one is folded («Показать все N»), not scrolled
  assert.equal(F.EXAMS_NOTE, "Экзамены, снятые с уроков, при отмене выходного не вернутся — назначьте заново");
  assert.match(dialog, /day-off-exams-note/);
  assert.match(read("src/components/schedule/days-off-panel.tsx"), /day-off-void-exams-note/);
  assert.match(read("src/components/schedule/days-off-panel.tsx"), /orgApi\.applyDayOff\(unfinished\.id\)/);          // «Продолжить» finishes a day off the exam-service stopped
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { DayOffLessonList } = require(path.join(root, "src/components/schedule/day-off-dialog.tsx"));
  const list = renderToStaticMarkup(React.createElement(DayOffLessonList, { title: "Не будут отменены", tone: "warn", testId: "x", lessons: [{ groupId: "g", groupName: "Группа 5", lessonId: "l", date: "2026-10-21", startTime: "10:00", endTime: "11:00", reason: "У урока идёт экзамен" }] }));
  assert.doesNotMatch(list, /tabindex|overflow-y-auto/, "W1 round 2: no hidden scrolling inside the window");
  assert.match(list, /aria-label="Не будут отменены"/);
  const flat = list.replace(/\u2060/g, "").replace(/\u00a0/g, " ");
  assert.match(flat, /<span class="block">ср, 21 октября · 10:00(–11:00)? · Группа 5<\/span>/, "ЭФ2: the head is a line of its own");
  assert.match(flat, /data-testid="day-off-lesson-reason">У урока идёт экзамен<\/span>/, "ЭФ2: the reason is under it, not glued with a dash");          // the date and the time are held together by non-breaking spaces
});

test("4. the names are the frozen contract with the server: PAYMENT_MODELS = tests/fixtures/payf-mode-names.json (a copy of auth's mode_names.json)", () => {
  const contract = JSON.parse(read("tests/fixtures/payf-mode-names.json"));
  assert.deepEqual(P.PAYMENT_MODELS.map((m) => ({ key: m.key, title: m.title, hint: m.hint })), contract);
});

test("3. the sheet of a cancelled lesson offers «Изменить причину отмены» by the kind the journal sends", () => {
  assert.equal(F.CHANGE_KIND_LABEL, "Изменить причину отмены");
  assert.match(read("src/components/groups/group-schedule-overview.tsx"), /cancellationKind=\{lessonState === "cancelled" \? attendance\?\.cancellationKinds\?\.\[key\] \?\? null : null\}/);
  const sheet = read("src/components/groups/lesson-action-sheet.tsx");
  assert.match(sheet, /orgApi\.changeCancellationKind\(groupId/);
  assert.match(sheet, /data-testid="sheet-change-kind"/);
  assert.match(read("src/lib/api.ts"), /\/attendance\/cancellation-kind\$\{options\.dryRun \? "\?dry_run=true" : ""\}`, \{ method: "PUT"/);
});

test("the package as a progress line: the text, the share used, the forecast line, the tone of the state, the bar for the screen reader", () => {
  const { packageProgress } = require(path.join(root, "src/lib/package-progress.ts"));
  const p = packageProgress({ ...PACKAGE, lessons_left: 8, paid_through_forecast: "2026-11-21" });
  assert.deepEqual([p.leftText, p.percent, p.tone, p.forecastLine, p.forecastDay, p.shortText], ["Осталось 8 из 12 уроков", 67, "ok", "Хватит примерно до 21.11 по расписанию", "21.11", "8/12 уроков"]);
  assert.equal(packageProgress({ ...PACKAGE, lessons_left: 1 }).leftText, "Остался 1 из 12 уроков");
  const over = packageProgress({ ...PACKAGE, status: "expired", lessons_left: 0, paid_through_forecast: null });
  assert.deepEqual([over.tone, over.forecastLine, over.percent, over.forecastDay, over.forecastNote], ["danger", "Пакет закончился", 0, null, "Пакет закончился"]);
  assert.equal(packageProgress({ ...PACKAGE, paid_through_forecast: null }).forecastLine, "Прогноз недоступен");
  assert.equal(packageProgress({ ...PACKAGE, paid_through_forecast: undefined }).forecastLine, null);          // an older server: no line
  assert.equal(packageProgress({ ...PACKAGE, period_mode: "calendar" }), null);                                  // a monthly mode: nothing changes
  assert.equal(packageProgress({ ...PACKAGE, lessons_total: null, lessons_left: null }), null);                  // nothing is paid yet
  assert.equal(packageProgress({ ...PACKAGE, status: "expiring", lessons_left: 2 }).tone, "warning");
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { PackageProgress } = require(path.join(root, "src/components/payments/package-progress.tsx"));
  const card = renderToStaticMarkup(React.createElement(PackageProgress, { row: { ...PACKAGE, lessons_left: 8, paid_through_forecast: "2026-11-21" } }));
  assert.match(card, /role="progressbar"/);
  assert.match(card, /aria-valuenow="8"/);
  assert.match(card, /aria-valuemax="12"/);
  assert.match(card, /aria-label="Пакет уроков: осталось 8 из 12"/);
  assert.match(card, /Осталось 8 из 12 уроков/);
  assert.match(card, /до ~21\.11/);                                                                       // the date on the right of the count
  assert.match(card, />по расписанию</);                                                                  // the small line under the bar
  assert.equal((card.match(/data-filled="1"/g) || []).length, 8);                                        // one segment per lesson: 8 left are filled, 4 used are quiet
  assert.equal((card.match(/data-filled="0"/g) || []).length, 4);
  const big = renderToStaticMarkup(React.createElement(PackageProgress, { row: { ...PACKAGE, lessons_total: 30, lessons_left: 15 } }));
  assert.doesNotMatch(big, /data-filled/);                                                               // a bigger package (> 24): a solid bar
  assert.match(big, /width:50%/);
  const small = renderToStaticMarkup(React.createElement(PackageProgress, { row: { ...PACKAGE, lessons_left: 8, paid_through_forecast: "2026-11-21" }, variant: "compact" }));
  assert.match(small, /8\/12 уроков/);
  assert.match(small, /до 21\.11/);
  assert.equal(renderToStaticMarkup(React.createElement(PackageProgress, { row: { ...PACKAGE, period_mode: "calendar" } })), "");
  // one component in all four places, no copy
  for (const file of ["src/components/payments/membership-payments.tsx", "src/components/payments/payments-page.tsx", "src/components/groups/group-payments-tab.tsx"]) assert.match(read(file), /<PackageProgress /, file);
});
