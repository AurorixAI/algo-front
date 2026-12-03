// REGIME-PREVIEW fix3 (03.12), the logic of the screens: the contract of the server of the day of the switch (`without` as a period or a package, `depends_on_marks`, `unmarked_before_students`,
// the paid-but-not-begun package with the advance sentence, `cancel_rows`), ONE function for the body of the saving and of the window (Б5).  Pure (no browser); the window is in dom-regime-preview.test.cjs.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");

require("./helpers/money1-env.cjs");
const root = path.join(__dirname, "..");
const RP = require(path.join(root, "src/lib/regime-preview.ts"));
const G = require(path.join(root, "src/lib/payments-logica.ts"));
const H = require(path.join(root, "src/lib/settings-history.ts"));
const F = require("./helpers/regime-preview-fixture.cjs");

const plain = (t) => (t ?? "").replace(/[\s\u00a0\u202f\u2060]+/g, " ").trim();   // the server writes its sums with a no-break space
const fix3 = F.read("preview-example-fix3.json");
const cancel3 = F.read("preview-example-cancel-fix3.json");
const BASE = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12, pay_due_days: 10, pay_due_lessons: 3 };

test("Б1/Б3 the answer of the server is read whole: `without` is a period or a package, `depends_on_marks`, the paid-package fields of a special student, the count of unmarked", () => {
  const impact = RP.normalizeRegimeImpact(fix3);
  const row = impact.sections[0].rows[0];
  assert.equal(row.without.kind, "package");
  assert.equal(plain(row.without.text), "пакет из 10 уроков — 650 000 сум, начнётся с первого урока");
  assert.equal(row.depends_on_marks, true);
  assert.equal(impact.unmarked_before_students, 4);
  const s = impact.special[0];
  assert.equal(s.reason, "prepaid");
  assert.deepEqual([s.lessons_paid_before, s.advance_before, s.debt_after, s.depends_on_marks], [10, 650000, 0, true]);
  assert.equal(plain(s.advance_text), "оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум");
  // an old answer (a period, no new fields) still reads
  const old = RP.normalizeRegimeImpact(F.MAIN);
  assert.equal(old.sections[0].rows[0].without.kind, "period");
  assert.equal(old.sections[0].rows[0].depends_on_marks, false);
  assert.equal(old.unmarked_before_students, 0);
  assert.deepEqual(old.cancel_rows, []);
});

test("Б3 a package that is not begun: the cell «Без смены» is the text of the server (never «—»), the sentence of the advance is the server's, shown as it is", () => {
  const impact = RP.normalizeRegimeImpact(fix3);
  const cells = RP.rowCells(impact.sections[0].rows[0]);
  assert.equal(plain(cells.withoutSum), "пакет из 10 уроков — 650 000 сум, начнётся с первого урока");
  assert.equal(cells.withoutDates, "");
  assert.equal(cells.afterSum.replace(/\s/g, " "), "550 000 сум");
  assert.ok(plain(RP.specialText(impact.special[0])).includes("оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум"));
  assert.ok(plain(RP.specialText(impact.special[0], true)).includes("оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум"));
});

test("Б1 the words: the quiet line of the unmarked lessons and the note beside the day", () => {
  assert.equal(RP.unmarkedLine(4), "У 4 учеников есть неотмеченные уроки до сегодня — после отметки день перехода может уточниться");
  assert.equal(RP.unmarkedLine(1), "У 1 ученика есть неотмеченные уроки до сегодня — после отметки день перехода может уточниться");
  assert.equal(RP.MARKS_NOTE, "уточнится после отметки");
  assert.match(RP.UNMARKED_HINT, /Начат ли пакет, решают уроки до дня смены\. Если урок отметят позже, книга пересчитается/);
});

test("Б2 the return: the rows are read with both sides (a period, a package that waits for its first lesson), the names and the cut of the names", () => {
  const impact = RP.normalizeRegimeImpact(cancel3);
  assert.equal(impact.cancel_today, true);
  assert.deepEqual(impact.sections, []);
  assert.deepEqual(impact.special, []);
  assert.equal(impact.cancel_rows.length, 2);
  const [a, b] = impact.cancel_rows;
  assert.equal(a.students, 5);
  assert.equal(a.student_names.length, 5);
  assert.equal(a.now.kind, "period");
  assert.equal(plain(a.now.text), "07.12–31.12: 550 000 сум (11 уроков из 13)");
  assert.equal(a.after_cancel.kind, "package");
  assert.equal(a.after_cancel.state, "not_begun");
  assert.equal(plain(RP.cancelSideText(b.after_cancel)), "пакет из 10 уроков — 500 000 сум, начнётся с первого урока");
  assert.equal(RP.cancelSideText({ kind: "nothing", from: null, to: null, amount: null, price: null, part_text: "", package_size: null, state: null, text: "" }), "—");
  assert.equal(plain(impact.text), "Смена, сохранённая сегодня, отменяется. У 6 учеников изменятся начисления после смены");
});

test("Б2 the journal keeps the rows of a return (`details.cancel_rows`, the names up to 50 and `names_more`)", () => {
  const entry = F.read("journal-example-cancel-fix3.json");
  entry.details.cancel_rows[0].names_more = 7;
  const [item] = H.settingsHistoryOf({ items: [entry] });
  assert.equal(item.cancelled, true);
  assert.ok(item.regime, "the record of the return is read as an outcome");
  assert.equal(item.regime.cancel_rows.length, 2);
  assert.equal(item.regime.cancel_rows[0].names_more, 7);
  assert.equal(item.regime.cancel_rows[1].after_cancel.amount, 500000);
});

test("Б5 «Пакеты → Общий месяц → Пакеты» + a new term of payment: the body is {pay_due_lessons} and there is no window; both bodies are ONE function", () => {
  const loaded = { ...BASE, period_mode: "lessons" };
  const back = { ...loaded, period_mode: "lessons", billing_anchor: "fixed_day", pay_due_lessons: 5 };       // the click through «Общий месяц» left the anchor
  const plan = G.paymentsSavePlan(loaded, back);
  assert.deepEqual(plan.body, { pay_due_lessons: 5 }, "no field of the way goes to the server");
  assert.equal(plan.regimeChanged, false);
  assert.deepEqual(plan.regimeDiff, {});
  assert.equal(plan.termChanged, true);
});

test("Б5 a change of the way by meaning carries the fields of the way; the term is a part of the same body; a leftover of the other way is not", () => {
  const pack = { ...BASE, period_mode: "lessons" };
  assert.deepEqual(G.paymentsSavePlan(pack, { ...pack, lessons_per_payment: 8 }).body, { lessons_per_payment: 8 });
  const toShared = G.paymentsSavePlan(BASE, { ...BASE, billing_anchor: "fixed_day", pay_due_days: 7 });
  assert.deepEqual(toShared.body, { billing_anchor: "fixed_day", pay_due_days: 7 });
  assert.deepEqual(toShared.regimeDiff, { billing_anchor: "fixed_day" });
  assert.equal(toShared.regimeChanged, true);
  assert.equal(toShared.termChanged, true);
  // the same day of the shared month: a leftover of the size of a package is not sent
  const shared = { ...BASE, billing_anchor: "fixed_day" };
  const plan = G.paymentsSavePlan(shared, { ...shared, lessons_per_payment: 8, admin_can_manage: false });
  assert.equal("lessons_per_payment" in plan.body, false);
  assert.equal(plan.body.admin_can_manage, false);
  assert.equal(plan.regimeChanged, false);
  assert.equal(plan.termChanged, false);
});

test("Б5 the page builds the body in ONE place: the saving and the window both read `paymentsSavePlan`, no second `diffPaymentSettings` of the payments scope", () => {
  const src = fs.readFileSync(path.join(root, "src/app/owner/settings/page.tsx"), "utf8");
  assert.equal((src.match(/paymentsSavePlan\(/g) || []).length, 2, "the saving and the section");
  assert.ok(!/diffPaymentSettings\(loaded, form, paymentsScopeKeys/.test(src), "no body of the payments section is put together by hand");
  assert.ok(!/regimeChangesByMeaning\(/.test(src), "the decision of the window lives in the function of the lib");
});
