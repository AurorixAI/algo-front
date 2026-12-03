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
  assert.equal(plain(s.advance_text), "если урок 04.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум");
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
  const advance = "если урок 04.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум";
  // after a full stop the sentence of the server begins with a capital letter (the words are the server's); alone at the start of a line under a header it stays as it came
  assert.ok(plain(RP.specialText(impact.special[0])).includes(`. ${advance[0].toUpperCase()}${advance.slice(1)}`), plain(RP.specialText(impact.special[0])));
  assert.equal(plain(RP.specialText(impact.special[0], true)), advance);
  // the caution of the advance is already in the sentence: the note «уточнится после отметки» is not said twice
  assert.equal(RP.marksNoteFor(impact.special[0]), false);
  // the caution is a part of the text of the server whenever there is a text: the screen does not read the words of the server with a pattern (п.5)
  assert.equal(RP.marksNoteFor({ ...impact.special[0], advance_text: "оплата пакета 650 000 сум" }), false);
  assert.equal(RP.marksNoteFor({ ...impact.special[0], advance_text: null }), true);
  assert.equal(RP.marksNoteFor({ depends_on_marks: true, advance_text: "" }), true);
  assert.equal(RP.marksNoteFor({ ...impact.special[0], depends_on_marks: false }), false);
});

test("п.3 the capital letter after a full stop: one helper for the sentences put together by the screen", () => {
  assert.equal(RP.sentences(["550 000 сум", "если урок 04.12 не отметят: оплата"]), "550 000 сум. Если урок 04.12 не отметят: оплата");
  assert.equal(RP.sentences(["оплачено до 28.02"]), "оплачено до 28.02", "the first piece is not touched");
  assert.equal(RP.sentences(["a", "", "b"]), "a. B");
});

test("п.2 a side of the return: the sum first, the dates and the part under it; a package is the words of the server and never the sum charged (`amount`) instead of the price", () => {
  const [a, b] = RP.normalizeRegimeImpact(cancel3).cancel_rows;
  const now = RP.cancelSideCells(a.now);
  assert.equal(plain(now.sum), "550 000 сум");
  assert.deepEqual(now.parts.map(plain), ["07.12 – 31.12", "11 уроков из 13"]);
  assert.equal(now.words, null);
  const after = RP.cancelSideCells(b.after_cancel);
  assert.equal(after.sum, null);
  assert.deepEqual(after.parts, []);
  assert.equal(plain(after.words), "пакет из 10 уроков — 500 000 сум, начнётся с первого урока");
  const running = RP.normalizeRegimeImpact(F.read("preview-example-cancel-package-fix3.json")).cancel_rows[0].after_cancel;
  assert.equal(running.amount, 65000);
  assert.equal(plain(RP.cancelSideCells(running).words), "пакет из 10 уроков — 650 000 сум, идёт, 1 из 10");
  // without the words of the server: the dash (the screen does not write «пакет из … уроков» itself, п.6)
  const bare = RP.cancelSideCells({ ...a.after_cancel, text: "", amount: null });
  assert.equal(bare.words, "—");
  assert.equal(RP.cancelSideCells({ ...a.after_cancel, text: "  ", amount: null }).words, "—");
});

test("Б1 the words: the quiet line of the unmarked lessons and the note beside the day", () => {
  assert.equal(RP.unmarkedLine(4), "У 4 учеников есть неотмеченные прошедшие уроки — после отметки день перехода может уточниться");
  assert.equal(RP.unmarkedLine(1), "У 1 ученика есть неотмеченные прошедшие уроки — после отметки день перехода может уточниться");
  assert.equal(RP.MARKS_NOTE, "уточнится после отметки");
  assert.equal(RP.UNMARKED_HINT, "Начат ли пакет, решают уроки, начавшиеся до сохранения смены. Если урок отметят позже, книга пересчитается.");
  // the rule (а′): the lessons that decide are those that began before the SAVING, not «до сегодня» / «до дня смены»
  assert.ok(!/до сегодня|до дня смены/.test(`${RP.unmarkedLine(2)} ${RP.UNMARKED_HINT}`));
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
  assert.equal(plain(RP.cancelSideCells(b.after_cancel).words), "пакет из 10 уроков — 500 000 сум, начнётся с первого урока");
  assert.equal(RP.cancelSideCells({ kind: "nothing", from: null, to: null, amount: null, price: null, part_text: "", package_size: null, state: null, text: "" }).words, "—");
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
  assert.equal(item.regime.cancel_rows[1].after_cancel.price, 500000, "the price of the package is `price`");
  assert.equal(item.regime.cancel_rows[1].after_cancel.amount, null, "a package that is not begun has charged nothing");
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

// ── fix4 (03.12): the tails of the check of Opus ──────────────────────────────────────────────────────────────────────────────

const pendingOf = (rows) => RP.normalizeRegimeImpact(F.summary({
  students_affected: rows.length, pending_package_students: rows.length, unmarked_before_students: rows.filter((r) => r.depends_on_marks).length, text: "У всех учеников идёт пакет",
  special_total: rows.length, special: rows.map((r) => F.special({ reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, ...r })),
}));

test("п.2 a running package with `depends_on_marks`: the sign is in the key of the group (the rows of the same group with and without it are TWO), the note is on the row of the group", () => {
  const impact = pendingOf([
    { student_name: "Абдуллаев Бехруз", depends_on_marks: true },
    { student_name: "Азизов Хожиакбар", depends_on_marks: true },
    { student_name: "Джемилев Арслан", depends_on_marks: false },
  ]);
  const [part] = RP.pendingParts(impact, true);
  assert.equal(part.groups.length, 2, "the same facts, a different sign: two lines");
  const [marked, plainOne] = part.groups.sort((a, b) => b.names.length - a.names.length);
  assert.deepEqual([marked.names.length, marked.marks], [2, true]);
  assert.deepEqual([plainOne.names.length, plainOne.marks], [1, false]);
  // the students with the note = `unmarked_before_students` of the server
  assert.equal(part.groups.filter((g) => g.marks).reduce((n, g) => n + g.names.length, 0), impact.unmarked_before_students);
});

test("п.2 a running package whose advance sentence already holds the caution has no second note (the sign is `depends_on_marks && !advance_text`)", () => {
  const impact = pendingOf([
    { student_name: "Абдуллаев Бехруз", depends_on_marks: true, advance_text: "если урок 04.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум" },
    { student_name: "Азизов Хожиакбар", depends_on_marks: true },
  ]);
  const [part] = RP.pendingParts(impact, true);
  assert.deepEqual(part.groups.map((g) => g.marks).sort(), [false, true]);
  const withText = part.groups.find((g) => g.names[0] === "Абдуллаев Бехруз");
  assert.match(plain(withText.paid), /^Если урок 04\.12 не отметят: оплата пакета 650 000 сум/);
});

test("п.5 the screen does not read the words of the server with a pattern", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/regime-preview.ts"), "utf8");
  assert.ok(!/\^если урок/i.test(src), "no regular expression over the sentence of the advance");
});

test("п.7 the dead branch of the return is gone: no `cancelRows`, no `cancelGroups`, no `regime-cancel-rows`; the rows of the return are `impact.cancel_rows`", () => {
  assert.equal(RP.cancelRows, undefined);
  assert.equal(RP.cancelGroups, undefined);
  for (const file of ["src/lib/regime-preview.ts", "src/components/money/regime-outcome.tsx"]) {
    const src = fs.readFileSync(path.join(root, file), "utf8");
    assert.ok(!/regime-cancel-rows|cancelRows\(|cancelGroups/.test(src), file);
  }
});

test("п.8 a row of a part of the list keeps `names_more` (the journal cuts the names at 50): read as a number, 0 when the answer has none", () => {
  const raw = JSON.parse(JSON.stringify(F.read("journal-example.json").details));
  raw.sections[0].rows[0].names_more = 7;
  const impact = RP.normalizeRegimeImpact(raw);
  assert.equal(impact.sections[0].rows[0].names_more, 7);
  assert.equal(impact.sections[1].rows[0].names_more, 0);
  assert.equal(RP.normalizeRegimeImpact(F.MAIN).sections[0].rows[0].names_more, 0, "the window has the complete names: nothing is added");
});

test("п.9 package to package: «Оплачено уроков: N» first, then the sentence of the advance - both when both came; each alone as before", () => {
  const base = RP.normalizeRegimeImpact(fix3).special[0];
  const advance = "если урок 04.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум";
  const both = { ...base, lessons_paid_after: 10, advance_after: 100000 };
  assert.equal(plain(RP.specialText(both)).includes(`Оплачено уроков: 10. Если урок 04.12 не отметят: оплата пакета 650 000 сум`), true, plain(RP.specialText(both)));
  assert.equal(plain(RP.specialText(both, true)), `оплачено уроков: 10. Если урок 04.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум`);
  assert.ok(!/остаток 100 000 сум.*остаток 100 000 сум/.test(plain(RP.specialText(both))), "the rest is not said twice");
  assert.equal(plain(RP.specialText({ ...base, lessons_paid_after: null }, true)), advance);
  assert.equal(plain(RP.specialText({ ...base, advance_text: null, lessons_paid_after: 10, advance_after: 100000 }, true)), "оплачено уроков: 10, остаток 100 000 сум");
});
