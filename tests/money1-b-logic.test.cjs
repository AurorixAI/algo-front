// «Деньги-1 / Б» (front), the rules in pure functions: the window of a price / mode shows EVERY student the change moves (+ the next period), the banner and the counters count debtors only
// (not those who «ждём оплату»), «Оплата с» and the price of a new group do not exist without the money right, the journal, the repeated payment, the make-up sentence.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
require("./helpers/money1-env.cjs");
const root = path.join(__dirname, "..");
const W = require(path.join(root, "src/lib/whatif.ts"));
const P = require(path.join(root, "src/lib/payments.ts"));
const L = require(path.join(root, "src/lib/payments-ledger.ts"));
const S = require(path.join(root, "src/lib/payments-summary.ts"));
const F = require(path.join(root, "src/lib/pay-from.ts"));
const G = require(path.join(root, "src/lib/group-form.ts"));
const H = require(path.join(root, "src/lib/settings-history.ts"));
const RP = require(path.join(root, "src/lib/regime-preview.ts"));
const RF = require("./helpers/regime-preview-fixture.cjs");
const E = require(path.join(root, "src/lib/money-effects.ts"));
const N = (s) => s.replace(/ /g, " ");

const base = (o) => ({ membership_id: "m", student_name: "X", debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0, paid_until_before: null, paid_until_after: null, has_money: true,
  lessons_before: null, lessons_after: null, next_period: null, text: "", ...o });
const PRICE = {
  as_of: "2026-12-01", text: "Изменится у 3 учеников", items_total: 3, truncated: false, lessons_lost_total: 2, next_period_students: 1, next_period_delta_total: 100000, override_total: 1, override_truncated: false,
  items: [
    base({ membership_id: "a", student_name: "Каримова Алия", advance_before: 600000, advance_after: 600000, lessons_before: { covered: 12, used: 0, left: 12, package_size: 12 }, lessons_after: { covered: 10, used: 0, left: 10, package_size: 12 } }),
    base({ membership_id: "b", student_name: "Назаров Тимур", paid_until_before: "2026-12-04", paid_until_after: "2026-11-29", advance_before: 300000, advance_after: 250000 }),
    base({ membership_id: "c", student_name: "Юлдашев Рустам", next_period: { period_from: "2026-12-05", period_to: "2027-01-04", amount_before: 300000, amount_after: 400000, difference: 100000 } }),
    base({ membership_id: "d", student_name: "Ничего Неменяется" }),
  ],
  override_students: [{ membership_id: "o", student_name: "Юсупов Бек", price: 250000, group_price_before: 600000, group_price_after: 700000, difference_after: -450000, reason: "скидка" }],
};

test("Б3: the price window lists EVERY affected student in lessons, dates and the next period; the unaffected one is not listed", () => {
  const w = W.normalizeWhatIf(PRICE);
  const students = W.whatIfStudents(w);
  assert.deepEqual(students.map((s) => s.name), ["Каримова Алия", "Назаров Тимур", "Юлдашев Рустам"]);
  const rows = (name) => Object.fromEntries(students.find((s) => s.name === name).rows.map((r) => [r.key, r]));
  assert.deepEqual([rows("Каримова Алия").covered.before, rows("Каримова Алия").covered.after, rows("Каримова Алия").covered.delta], ["12", "10", "−2 урока"]);
  assert.equal(rows("Каримова Алия").left.after, "10");
  assert.deepEqual([rows("Назаров Тимур")["paid-until"].before, rows("Назаров Тимур")["paid-until"].after, rows("Назаров Тимур")["paid-until"].delta], ["04.12.2026", "29.11.2026", "−5 дней"]);
  assert.equal(N(rows("Назаров Тимур").advance.delta), "−50 000 сум");
  const next = rows("Юлдашев Рустам")["next-period"];
  assert.equal(next.label, "Следующий период с 05.12.2026");
  assert.deepEqual([N(next.before), N(next.after), N(next.delta)], ["300 000 сум", "400 000 сум", "+100 000 сум"]);
  assert.equal(students[0].when, undefined, "a price window has no «с … на …» under a student (the day is said once, over the table)");
  assert.equal(W.whatIfAsOfText(w), "Числа — на 01.12.2026, когда цена дойдёт до учеников");
});

test("Б3: the totals of the server, individual prices apart, a truncated list says how many are left", () => {
  const w = W.normalizeWhatIf({ ...PRICE, truncated: true, items_total: 9 }, "price");
  assert.equal(W.whatIfMoreText(w), "и ещё 5 учеников");
  assert.equal(w.lessonsLostTotal, 2);
  assert.equal(w.nextPeriodDeltaTotal, 100000);
  assert.equal(w.nextPeriodStudents, 1);
  assert.equal(w.overrides.length, 1);
  assert.equal(N(W.overrideLine(w.overrides[0], "price")), "Юсупов Бек · 250 000 сум · цена группы 600 000 сум → 700 000 сум");
  assert.equal(W.overrideMoreText(W.normalizeWhatIf({ ...PRICE, override_truncated: true, override_total: 5 }, "price")), "и ещё 4");
});

test("Б3 (REGIME-PREVIEW): the kind of the window; the answer is read into sections / rows / special; an old record has no outcome; the numbers of a lesson and the words are the server's", () => {
  assert.equal(RP.regimeChangeKind({ billing_day: 10 }), "day");
  assert.equal(RP.regimeChangeKind({ period_mode: "lessons" }), "mode");
  assert.equal(RP.regimeChangeKind({ lessons_per_payment: 8 }), "package");
  const real = RP.normalizeRegimeImpact(RF.read("preview-example.json"));
  assert.ok(real && real.sections.length === 2 && real.sections[0].rows[0].after_first.amount === 485000, "the real answer of the server is read");
  assert.equal(RP.normalizeRegimeImpact({ text: "old", items: [] }), null, "no `sections` - an old record keeps its old look");
  const m = RP.normalizeRegimeImpact(RF.MAIN);
  assert.equal(RP.sectionTitle(m.sections[0]), "Переход 11.12 · 9 учеников");
  assert.deepEqual(RP.splitRows(Array.from({ length: 15 }, (_, i) => ({ students: i + 1 }))).rest.map((r) => r.students), [1, 2, 3], "12 biggest groups are drawn");
  const pk = RP.normalizeRegimeImpact(RF.PACK12).sections[0].rows[0];
  const v = RP.lessonVerdict(pk);
  assert.deepEqual([N(v.title), N(v.delta), v.rise], ["Урок подорожает: ≈ 53 846 → 58 333 сум", "+4 487 сум, +8 %", true]);
  assert.equal(RP.lessonVerdict({ ...pk, per_lesson_after: 53846 }), null);
});

test("А5 (front): the window of a price says «Следующий пакет (≈ с ДД.ММ)» for a student on packages, «Следующий период с …» for the others", () => {
  const pack = W.whatIfStudentOf(W.normalizeWhatIfItem(base({ student_name: "П", next_period: { period_from: "2026-12-20", period_to: "2026-12-31", amount_before: 700000, amount_after: 800000, difference: 100000, package: true } })));
  const row = pack.rows.find((r) => r.key === "next-period");
  assert.equal(N(row.label), "Следующий пакет (≈ с 20.12)");
  assert.deepEqual([N(row.before), N(row.after), N(row.delta)], ["700 000 сум", "800 000 сум", "+100 000 сум"]);
  const month = W.whatIfStudentOf(W.normalizeWhatIfItem(base({ student_name: "М", next_period: { period_from: "2026-12-05", period_to: "2027-01-04", amount_before: 300000, amount_after: 400000, difference: 100000 } })));
  assert.equal(month.rows.find((r) => r.key === "next-period").label, "Следующий период с 05.12.2026");
});

test("Б7 → PAY-DUE: the cards and the badge count the DEBTORS (the term has passed); the sum within its term is apart and named «К оплате»", () => {
  // 1 debtor owes 600 000; 1 student is within his term: 300 000 (the server's `debtors` / `due_students`)
  const state = S.summaryToState({
    expiring: 0, active: 1, period_mode: "calendar", debt_total: 600000, debtors: 1, due_total: 300000, due_students: 1,
    due_nearest: { date: "2026-11-07", text: "07.11" }, buckets: { debtors: 1, to_pay: 1, expiring: 0, active: 1, paused: 0 },
  });
  assert.equal(state.debtTotal, 600000);
  assert.equal(state.debtors, 1);
  assert.equal(state.dueTotal, 300000);
  assert.equal(state.dueStudents, 1);
  assert.deepEqual([state.tabs.debtors, state.tabs.to_pay], [1, 1]);
  const cards = P.positionCards({ debt_total: state.debtTotal, debtors: state.debtors, due_total: state.dueTotal, due_students: state.dueStudents, due_nearest: state.dueNearest });
  assert.equal(N(cards[0].amount), "600 000 сум");
  assert.equal(N(cards[1].amount), "300 000 сум");
  assert.equal(N(cards[1].sub), "1 ученик · ближайший срок 07.11");
  // an answer without the new fields does not fall back to the old ones (the server drops them): no debt, nobody to pay
  const old = S.summaryToState({ due: 2, expired: 1, debt_total: undefined, students_with_debt: 2, debt_split: { debtors: 2, debtors_debt_total: 500000 } });
  assert.equal(old.debtTotal, 0);
  assert.equal(old.debtors, null);
  assert.equal(old.dueStudents, null);
});

test("Б7 → PAY-DUE: the tab «К оплате» stands next to «Должники» always; the row within its term is calm blue, never the red", () => {
  const PS = require(path.join(root, "src/lib/pay-state.ts"));
  const keys = (summary, open = "debtors") => P.visibleBuckets(summary, open).map((b) => b.key);
  assert.deepEqual(keys({ students_paused: 0 }), ["debtors", "to_pay", "expiring", "active", "advance"]);
  assert.deepEqual(keys({ students_paused: 2 }), ["debtors", "to_pay", "expiring", "active", "advance", "paused"]);
  assert.equal(P.bucketCount({ to_pay: 2, debtors: 7 }, "to_pay"), 2);
  assert.equal(P.bucketCount({ to_pay: 2, debtors: 7 }, "debtors"), 7);
  const row = { state: "to_pay", state_text: "К оплате 300 000 сум", due_amount: 300000, due_text: "К оплате 300 000 сум", due_sub: "до 07.11", debt: 300000 };
  assert.deepEqual([PS.payLabel(row, "to_pay").text, PS.payLabel(row, "to_pay").tone, PS.payLabel(row, "to_pay").sub], ["К оплате 300 000 сум", "due", "до 07.11"]);
  assert.match(L.balanceView({ debt: 300000, advance: 0 }).className, /rose/);
  assert.equal(PS.payLabel({ ...row, state: "debt", state_text: "Долг 300 000 сум" }).tone, "danger");
  assert.equal(P.parseBucket("to_pay"), "to_pay");
  assert.equal(P.parseBucket("waiting"), "debtors");
  assert.equal(P.parseBucket("debt"), "debtors");
});

test("Б1: «Оплата с» - without the money right there is no date and nothing is sent; the shown day is ALWAYS sent (also the default); the range", () => {
  const def = F.normalizePayFromDefault({ today: "2026-10-21", first_lesson: "2026-11-06", default_pay_from: "2026-11-06" });
  assert.equal(F.payFromRequest("2026-10-01", def, false), null, "no money right: nothing");
  assert.equal(F.payFromRequest("2026-11-06", def, true), "2026-11-06", "the shown day goes also when it equals the default (the server counts its default anew at saving)");
  assert.equal(F.payFromRequest("2026-10-01", def, true), "2026-10-01");
  assert.equal(F.payFromRequest("", def, true), null);
  assert.deepEqual(F.payFromRange("2026-10-21", "2026-09-01"), { min: "2026-09-01", max: "2026-12-22" });
  assert.equal(F.payFromProblem("2026-12-23", def, F.payFromRange("2026-10-21", null)), "«Оплата с» — от 01.01.2020 до 22.12.2026");
  const bulk = F.normalizeBulkImmediate({ students: [{ student_id: "a", billing: { pay_from: "2026-10-01", immediate: { amount: 300000, lessons: 14, text: "К оплате до 24.11: 300 000 сум (за 14 уроков)" } } }, { student_id: "b", billing: { pay_from: "2026-10-01" } }], immediate_total: { amount: 300000, lessons: 14, students: 1, text: "Всего к оплате до 24.11: 300 000 сум (за 14 уроков)" } });
  assert.deepEqual(bulk.students.map((x) => x.studentId), ["a"]);
  assert.equal(N(bulk.total), "Всего к оплате до 24.11: 300 000 сум (за 14 уроков)");
  assert.deepEqual(F.normalizeBulkImmediate({ students: [{ student_id: "a", billing: { pay_from: "2026-10-01" } }], immediate_total: null }), { students: [], rows: [{ studentId: "a", amount: null, parts: [], lines: [], captions: [] }], total: null, totalLines: [], totalCaptions: [] }, "no money right: no sums");
  assert.equal(F.payFromDefaultLine, undefined, "the sentence of the server is shown by the window as the muted reason of the day (enrol-terms.payFromReason), not rebuilt here");
  assert.equal(F.payFromIsPast("2026-10-01", def), true);
  assert.equal(F.payFromIsPast("2026-10-21", def), false);
  assert.equal(F.payFromErrorText({ code: "PAY_FROM_RANGE", message: "" }), F.PAY_FROM_RANGE_TEXT);
  assert.equal(F.payFromErrorText({ code: "PAY_FROM_NOT_APPLICABLE", message: "Только при добавлении" }), "Только при добавлении");
  assert.equal(F.payFromErrorText({ code: "X", message: "m" }), null);
  const billing = F.normalizeBilling({ pay_from: "2026-10-01", explicit: true, default_pay_from: "2026-11-06", first_lesson: "2026-11-06", text: "Оплата считается с 01.10.2026: так выбрал сотрудник", day_reason: "так выбрал сотрудник", immediate: { amount: 300000, lessons: 14, text: "К оплате до 24.11: 300 000 сум (за 14 уроков)" } });
  assert.equal(N(billing.immediate.text), "К оплате до 24.11: 300 000 сум (за 14 уроков)");
});

test("Б2: the price of a new group exists only with the money right", () => {
  assert.deepEqual(G.groupCreatePrice("450 000", false), { error: null, request: null });
  assert.deepEqual(G.groupCreatePrice("450 000", true), { error: null, request: 450000 });
  assert.deepEqual(G.groupCreatePrice("0", true), { error: null, request: 0 }, "0 is a price: free lessons");
  assert.deepEqual(G.groupCreatePrice("", true), { error: null, request: null });
});

test("Б9: the repeated payment is the server's sentence, not a ban; the journal of the settings", () => {
  const preview = { warnings: [{ code: "payment_repeated", message: "Такая же оплата уже внесена сегодня в 10:15 — внести ещё одну?" }, { code: "large_overpay", message: "Большая переплата" }], result: { allocations: [], debt_after: 0, advance_after: 0 } };
  const view = L.previewView(preview);
  assert.equal(view.repeated, "Такая же оплата уже внесена сегодня в 10:15 — внести ещё одну?");
  assert.deepEqual(view.warnings, ["Большая переплата"], "the repeat is not a plain bullet");
  assert.ok(!/Внести ещё одну\?$/.test(require("fs").readFileSync(path.join(root, "src/components/payments/payment-repeated-note.tsx"), "utf8").replace(/\s+/g, " ").match(/<p>.*?<\/p>/)[0].replace("</p>", "")), "nothing of ours is appended to the server's sentence");
  const list = H.settingsHistoryOf({ items: [{ id: "1", at: "2026-11-06T05:15:00", actor_name: "Owner Иван", action: "billing_regime_changed", text: "Изменён способ оплаты: способ «Свой месяц» → «Пакет уроков»", details: { items_total: 60, items: [{ text: "Алия: долг 0 → 1" }] } }] });
  assert.equal(list[0].when, "06.11.2026 10:15");
  assert.equal(list[0].kind, "Способ оплаты");
  assert.equal(list[0].linesMore, 59);
  assert.deepEqual(H.settingsHistoryOf(null), []);
});

test("Б8: the make-up sentence of a confirmed excuse is a line of «Что изменится», not «Деньги не изменятся»", () => {
  const effects = E.moneyEffectsOf({ moneyEffects: { students: [], payroll: [], dryRun: true, text: "Ученик может отработать пропущенный урок на дополнительном уроке или в другой группе", makeup: { studentId: "s", name: "Алия", text: "Ученик может отработать пропущенный урок на дополнительном уроке или в другой группе" } } });
  assert.equal(E.effectsEmpty(effects), false);
  const lines = E.effectLines(effects);
  assert.equal(lines.length, 1);
  assert.match(lines[0].text, /Ученик может отработать пропущенный урок/);
  assert.equal(E.effectsEmpty(E.moneyEffectsOf({ moneyEffects: { students: [], payroll: [] } })), true);
});

test("Б5/Б6: the statement shows «Период продлён на N дней: ученик возвращался в группу» and «Оплаченные дни перешли…» in the words of the server; nothing is made up", () => {
  const row = (seq, date, type, title) => ({ seq, date, type, title, debit: 0, credit: 0, outflow: 0, balance_after: 0, balance_text: null, details: {}, voided_at: null, voided_by_name: null, void_reason: null });
  const statement = {
    as_of: "2026-10-20", upcoming: [], summary: {}, membership: {},
    rows: [
      row(1, "2026-10-16", "pause", "Период продлён на 2 дня: ученик возвращался в группу (14.10–15.10)"),
      row(2, "2026-10-25", "opening_paid_until", "Оплаченные дни перешли вместе с учеником: оплачено до 20.11"),
    ],
  };
  const items = L.buildStatementItems(statement, "2026-10");
  const titles = items.map((item) => item.title).filter(Boolean);
  assert.ok(titles.includes("Период продлён на 2 дня: ученик возвращался в группу (14.10–15.10)"), JSON.stringify(titles));
  assert.ok(titles.includes("Оплаченные дни перешли вместе с учеником: оплачено до 20.11"), JSON.stringify(titles));
  assert.ok(items.filter((item) => item.title && /Период продлён/.test(item.title)).every((item) => item.charged === null && item.paid === null), "an information row: no money");
});

test("Б7 → PAY-DUE: the header of a group says «К оплате M сум · N ученика» from the server's students and sum; nobody to pay - nothing", () => {
  const W2 = require(path.join(root, "src/lib/group-workspace.ts"));
  const summary = W2.groupDebtSummary({ students: 2, amount_total: 500000 });
  assert.equal(N(W2.groupDueChipText(summary)), "К оплате 500 000 сум · 2 ученика");
  assert.equal(W2.groupDueChipText(W2.groupDebtSummary({ students: 0, amount_total: 0 })), null);
  assert.equal(W2.groupDueChipText(null), null);
});

test("R3 №1/2/6/23 → PAY-DUE: ONE label of a student for the list, the tab of a group, the header and the card - the server's worst state", () => {
  const GP = require(path.join(root, "src/lib/group-payments.ts"));
  const SC = require(path.join(root, "src/lib/student-card.ts"));
  const PS = require(path.join(root, "src/lib/pay-state.ts"));
  const base = { is_active: true, status: "active", advance: 0, paid_until: null, period_mode: "calendar", price: { amount: 300000, source: "group" }, is_primary: true };
  const debtor = { ...base, membership_id: "d", student_id: "sd", student_name: "Должников", debt: 600000, debt_amount: 600000, due_amount: 0, state: "debt", state_text: "Долг 600 000 сум", debt_text: "Долг 600 000 сум", debt_sub: "просрочено 3 дня" };
  const due = { ...base, membership_id: "w", student_id: "sw", student_name: "Ждущий", debt: 300000, debt_amount: 0, due_amount: 300000, state: "to_pay", state_text: "К оплате 300 000 сум", due_text: "К оплате 300 000 сум", due_sub: "до 07.11" };
  // the tab of the group: «С долгом» holds the debtor only; the student within his term has his own filter and count
  const views = GP.paymentRowViews([debtor, due], { periodMode: "calendar", today: "2026-11-06" });
  assert.deepEqual(GP.paymentsCounts(views), { all: 2, individual: 0, debt: 1, due: 1 });
  assert.deepEqual(GP.filterPaymentRows(views, "debt").map((v) => v.name), ["Должников"]);
  assert.deepEqual(GP.filterPaymentRows(views, "due").map((v) => v.name), ["Ждущий"]);
  assert.equal(GP.filterChipLabel("due", GP.paymentsCounts(views)), "К оплате (1)");
  assert.equal(GP.parsePaymentsFilter("due"), "due");
  // the same row, the same word and tone in the list label, the tab label and the card label
  assert.equal(PS.payLabel(due, "to_pay").tone, "due");
  assert.equal(views[1].chip.tone, "due");
  assert.match(views[1].chip.label, /^К оплате/);
  assert.equal(views[0].chip.tone, "danger");
  // the card of a student: the group within its term is not «Долг», only the debtor's debt is
  const both = SC.studentMoneyChip([debtor, due]);
  assert.deepEqual([N(both.label), both.tone, both.debtGroups], ["Долг 600 000 сум", "danger", 1]);
  const card = SC.studentMoneyChip([due]);
  assert.equal(N(card.label), "К оплате 300 000 сум");
  assert.equal(card.tone, "due");
  assert.equal(card.sub, "до 07.11");
  assert.equal(card.debtGroups, 0);
});

test("R3 №3: after a SAVED payment the warning «payment_repeated» is dropped (the question is for the preview); other warnings stay", () => {
  const answer = [{ code: "payment_repeated", message: "Такая же оплата уже внесена сегодня в 10:15 — внести ещё одну?" }, { code: "large_overpay", message: "Большая переплата" }];
  assert.deepEqual(L.warningsAfterSave(answer).map((w) => w.code), ["large_overpay"]);
  assert.deepEqual(L.warningsAfterSave([answer[0]]), [], "only the repeat: the window closes with the toast");
  assert.deepEqual(L.warningsAfterSave(undefined), []);
});

test("R3 №7/8/10/12/17/18: the window says a fact once, one date format, the meaning of the price as a line, nobody is dropped silently, its own words for one student", () => {
  const w = W.normalizeWhatIf(PRICE);
  assert.equal(W.whatIfCaption(w), "Изменится у 3 учеников", "a count over the table, not the sentence of the server again");
  const GPr = require(path.join(root, "src/lib/group-price.ts"));
  assert.equal(GPr.impactStudentsText({ students_following: 4, students_with_override: 1 }, { overridesListed: true }), "Цену получат 4 ученика", "the individual price is said under the table only");
  assert.match(GPr.impactStudentsText({ students_following: 4, students_with_override: 1 }), /индивидуальная цена/, "without the list the clause stays");
  // №17: a student the server counted but whose rows are empty is not dropped
  const lone = W.normalizeWhatIf({ items: [base({ membership_id: "z", student_name: "Зубов", text: "Зубов: оплачено уроков 12 → 10" })], items_total: 1, override_students: [] }, "price");
  assert.deepEqual(W.whatIfStudents(lone).map((x) => [x.name, x.fallback]), [["Зубов", "Зубов: оплачено уроков 12 → 10"]]);
  // №18: ONE student's individual price has its own words
  assert.equal(W.whatIfAsOfText(w, true), "Числа — на 01.12.2026, когда начнёт действовать цена ученика");
  assert.equal(W.whatIfAsOfText(w), "Числа — на 01.12.2026, когда цена дойдёт до учеников");
  const R = require(path.join(root, "src/lib/pay-from.ts"));
  assert.equal(typeof R.normalizeBulkImmediate, "function");
});

// ── Обход stage «Деньги-1 / Б» (RB): Д1, Д2, замечание З4 ───────────────────────────────────────────────────────────────
const SC = require(path.join(root, "src/lib/student-card.ts"));
test("RB З4: the card of a student with an advance says the advance next to «Оплачено до» - the number of the statement", () => {
  // PAY-DUE: the label «Оплачено до 22.12» is the server's `state_text` of a paid row; the advance is added by the card with the statement's number
  const row = (o) => ({ debt: 0, advance: 0, is_active: true, paid_until: "2026-12-22", status: "active", state: "paid", state_text: "Оплачено до 22.12", ...o });
  const chip = SC.studentMoneyChip([row({ advance: 290000 })]);
  assert.equal(N(chip.label), "Оплачено до 22.12 · Аванс 290 000 сум");
  assert.equal(chip.tone, "ok");
  assert.equal(N(SC.studentMoneyChip([row({})]).label), "Оплачено до 22.12");
  // a student who left with an advance: the server's words already are the advance, the sum is said once; a debt of the closed group is never replaced by an advance
  assert.equal(N(SC.studentMoneyChip([row({ is_active: false, advance: 800000, state_text: "Аванс 800 000 сум" })]).label), "Аванс 800 000 сум");
  // the same for a student who learns: the advance pays for no day yet, the server answers with the advance; two groups - the sum of both, said once
  assert.equal(N(SC.studentMoneyChip([row({ advance: 100000, paid_until: null, state_text: "Аванс 100\u00a0000 сум" })]).label), "Аванс 100 000 сум");
  assert.equal(N(SC.studentMoneyChip([row({ is_active: false, advance: 800000, state_text: "Аванс 800\u00a0000 сум" }), row({ advance: 100000, paid_until: null, state_text: "Аванс 100\u00a0000 сум" })]).label), "Аванс 900 000 сум");
  // the group he learns in speaks first, in any order of the server: the day it is paid to is not hidden by the advance of the group he left
  const gone = row({ is_active: false, advance: 800000, state_text: "Аванс 800 000 сум", paid_until: null });
  for (const rows of [[gone, row({ advance: 100000 })], [row({ advance: 100000 }), gone]]) assert.equal(N(SC.studentMoneyChip(rows).label), "Оплачено до 22.12 · Аванс 900 000 сум");
  assert.equal(N(SC.studentMoneyChip([row({ is_active: false, state: "debt", debt_amount: 100000, state_text: "Долг 100 000 сум" }), row({ advance: 290000 })]).label), "Долг 100 000 сум");
  assert.equal(N(SC.studentMoneyChip([row({ advance: 100, paid_until: null, state_text: null, state: "none" }), row({ advance: 200, paid_until: null, state_text: null, state: "none" })]).label), "Аванс 300 сум", "the sum of the groups; no date - the advance alone");
});
