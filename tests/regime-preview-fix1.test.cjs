// REGIME-PREVIEW, the fix after the review (02.12): the logic of the screen over the REAL answers of the server (tests/fixtures/regime/*.json, the examples of the final contract):
// the words about money are the server's or the screen's fixed ones (never a month got from a date), the package is read from `price_amount` / `unit_*` / `per_lesson_*`, the parts of the list,
// the texts of the window live in `regime-preview.ts` and nowhere else.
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
const N = (text) => String(text).replace(/⁠/g, "").replace(/[\s  ]+/g, " ").trim();
const real = (name) => RP.normalizeRegimeImpact(F.read(name));

test("the examples of the final contract are read WHOLE: every field of a row, a special row and the answer is known to the screen (but the two counters the window does not draw)", () => {
  for (const name of ["preview-example.json", "preview-example-package.json", "preview-example-cancel.json"]) {
    const raw = F.read(name);
    const read = RP.normalizeRegimeImpact(raw);
    assert.ok(read, name);
    assert.deepEqual(Object.keys(raw).filter((k) => !(k in read)).sort(), ["no_forecast_students", "pending_package_students"], `${name}: fields of the answer the screen does not read`);
    for (const [i, row] of raw.sections.flatMap((s) => s.rows).entries()) assert.deepEqual(Object.keys(row).filter((k) => !(k in read.sections.flatMap((s) => s.rows)[i])), [], `${name}: row ${i}`);
    for (const [i, s] of raw.special.entries()) assert.deepEqual(Object.keys(s).filter((k) => !(k in read.special[i])), [], `${name}: special ${i}`);
  }
  assert.equal(F.read("journal-example-cancel.json").details.kind, "cancel");
  assert.equal(F.read("journal-example.json").details.kind, "change");
  assert.ok(!("names_more" in F.read("preview-example.json").sections[0].rows[0]), "the names are complete: the answer of the window has no `names_more`");
  assert.equal(real("preview-example.json").sections[0].rows[0].names_more, 0, "...and the screen reads it as 0 (the names are not cut)");
});

test("п.4 words of money: the real specials - «в счёт следующего периода» (no month from a date), the pause with its date, the paid-ahead phrase for ANY reason, the lessons paid for a package", () => {
  const sp = Object.fromEntries(real("preview-example.json").special.map((s) => [s.reason, s]));
  assert.equal(N(RP.specialText(sp.prepaid)), "485 000 сум · 11.12–31.12 · 9 уроков из 13. Оплачено до 28.02 вместо 10.03, остаток 215 000 сум — в счёт следующего периода");
  assert.ok(!/марта|в счёт [а-я]+а\b(?! следующего)/.test(RP.specialText(sp.prepaid)), "no month is derived from a date");
  assert.equal(N(RP.specialText(sp.prepaid, true)), "оплачено до 28.02 (вместо 10.03), остаток 215 000 сум", "under the header of the reason: only HIS difference");
  assert.equal(N(RP.specialText(sp.pause)), "Пауза до 20.12. Переход 31.12. Уроков до конца периода нет — начислений за него не будет. С 01.01 — 700 000 сум. Оплачено до 31.01 вместо 30.01", "the server gives the paid-ahead days for a pause too (its real example)");
  const bare = { ...sp.pause, paid_until_before: null, paid_until_after: null, advance_after: null };
  assert.equal(N(RP.specialText(bare)), "Пауза до 20.12. Переход 31.12. Уроков до конца периода нет — начислений за него не будет. С 01.01 — 700 000 сум");
  assert.equal(N(RP.specialText({ ...bare, switch_on: null, after_first: null, after_next: null })), "Пауза до 20.12", "no day of the switch - no word «Переход»");
  assert.equal(N(RP.specialText({ ...bare, pause_until: null })), "Переход 31.12. Уроков до конца периода нет — начислений за него не будет. С 01.01 — 700 000 сум");
  assert.equal(N(RP.specialText(sp.no_price)), "Переход 11.12. Начислений нет, пока не задана цена");
  assert.equal(RP.specialText(sp.no_price, true), "", "the header says «нет цены»: nothing of his own to add");
  assert.equal(N(RP.specialText(sp.override_price)), "415 000 сум · 11.12–31.12 · 9 уроков из 13; с 01.01 — 600 000 сум");
  // the paid-ahead phrase is an addition to ANY reason
  assert.match(N(RP.specialText({ ...sp.override_price, paid_until_before: "2027-03-10", paid_until_after: "2027-02-28", advance_after: 215000 })), /; с 01\.01 — 600 000 сум\. Оплачено до 28\.02 вместо 10\.03, остаток 215 000 сум — в счёт следующего периода$/);
  // a package: the lessons paid, the rest of the money
  const pk = real("preview-example-package.json").special[0];
  assert.equal(pk.reason, "prepaid");
  assert.equal(N(RP.specialText(pk)), "Оплачено уроков: 26, остаток 33 000 сум");
  assert.equal(N(RP.specialText({ ...pk, advance_after: 0 })), "Оплачено уроков: 26");
});

test("п.4 a student who came today: the sums when there are two, the fact when there are none - never «→ —»", () => {
  const base = F.JOINED_TODAY.special[0];
  const norm = RP.normalizeRegimeImpact(F.JOINED_TODAY).special[0];
  assert.equal(N(RP.specialText(norm)), "Период, начатый сегодня, будет пересчитан: 560 000 сум → 700 000 сум");
  assert.equal(N(RP.specialText({ ...norm, without: null, after_first: null })), "Период, начатый сегодня, будет пересчитан");
  assert.equal(N(RP.specialText({ ...norm, without: null })), "Период, начатый сегодня, будет пересчитан: новая сумма 700 000 сум");
  assert.ok(!/→\s*—|—\s*→/.test(RP.specialText({ ...norm, after_first: null })));
  assert.equal(base.reason, "joined_today");
});

test("п.1 a package is read from the server: the cells «Было / Станет», the verdict (the percent of 0 is not written, a cheaper lesson is calm), one verdict per lesson price", () => {
  const row = real("preview-example-package.json").sections[0].rows[0];
  assert.equal(RP.isPackageRow, undefined, "fix2 п.4: a row is a package row because the owner chose a package (`newIsPackage`), not by its empty cells");
  assert.deepEqual(RP.packageCells(row), { price: "700 000 сум", before: "месяц, 13 уроков", after: "пакет, 12 уроков" });
  const v = RP.lessonVerdict(row);
  assert.deepEqual([N(v.title), N(v.delta), v.rise], ["Урок подорожает: ≈ 53 846 → 58 333 сум", "+4 487 сум, +8 %", true]);
  const tiny = RP.lessonVerdict({ ...row, per_lesson_after: 53900, per_lesson_delta: 54, per_lesson_percent: 0 });
  assert.equal(N(tiny.delta), "+54 сум", "a percent of 0 is not written");
  const cheaper = RP.lessonVerdict({ ...row, per_lesson_after: 50000, per_lesson_delta: -3846, per_lesson_percent: -7 });
  assert.deepEqual([N(cheaper.title), N(cheaper.delta), cheaper.rise], ["Урок подешевеет: ≈ 53 846 → 50 000 сум", "−3 846 сум, −7 %", false]);
  assert.equal(RP.lessonVerdict({ ...row, per_lesson_after: 53846 }), null);
  const blocks = RP.packageBlocks(RP.normalizeRegimeImpact(F.PACK_TWO).sections[0].rows);
  assert.equal(blocks.length, 2, "two lesson prices - two verdict lines, each over its own columns");
  assert.deepEqual(blocks.map((b) => b.rows.length), [1, 1]);
  assert.ok(row.price_amount === 700000 && row.unit_after === "пакет, 12 уроков", "the screen counts nothing: the price and the words are the server's");
});

test("п.8 the quiet line: «mixed» says the lessons, the detail «в группах без расписания — по дням» is in the «?»; a package says how it is closed and when it starts", () => {
  const impact = real("preview-example.json");
  assert.equal(impact.partial_basis, "mixed");
  const line = RP.basisLine(impact, false);
  assert.equal(line.text, "За неполный период — по доле уроков; цена урока прежняя");
  assert.match(line.hint, /^В группах без расписания — по дням\. В день перехода начислят за неполный период, 1-го числа — за первый полный месяц/);
  const pack = RP.basisLine(real("preview-example-package.json"), true);
  assert.equal(pack.text, "Пакет закрывается проведёнными уроками, а не датами; начнётся с первого урока после 10.12");
});

test("п.5 the line of the day of the calculation: the window counts by the schedule of TODAY, the journal says THAT day", () => {
  const impact = real("preview-example.json");
  assert.equal(RP.computedLine(impact), "Расчёт на 02.12 по расписанию на сегодня");
  assert.equal(RP.computedLine(impact, "window"), "Расчёт на 02.12 по расписанию на сегодня");
  assert.equal(RP.computedLine(impact, "journal"), "Расчёт на 02.12 по расписанию на тот день");
});

test("п.7 the students on the new way already: «их строки ниже считаются от следующего периода каждого» (no term «переход»); one student has his own form; п.19 the plural is the common one", () => {
  assert.equal(RP.alreadyNewLine(6), "У 6 учеников новый способ уже действует — их строки ниже считаются от следующего периода каждого");
  assert.equal(RP.alreadyNewLine(1), "У 1 ученика новый способ уже действует — его строка ниже считается от следующего периода");
  assert.ok(!/переход/i.test(RP.alreadyNewLine(6)));
  for (const [n, words] of [[1, "1 ученика"], [2, "2 учеников"], [5, "5 учеников"], [11, "11 учеников"], [21, "21 ученика"], [22, "22 учеников"]]) assert.equal(RP.unchangedLine(n), `У ${words} суммы и дни начисления те же`, String(n));
  assert.ok(!/studentsOf = \(n: number\): string => `\$\{n\} \$\{n % 10/.test(fs.readFileSync(path.join(root, "src/lib/regime-preview.ts"), "utf8")), "studentsOf goes through the common pluralRu");
});

test("п.2 a package that is still running: ONE line per group with the same facts, parts by the day (a forecast «≈ с», none: «Когда закончится пакет»), no «Не по общему правилу» for them", () => {
  const impact = RP.normalizeRegimeImpact(F.ALL_PACKAGES);
  const parts = RP.pendingParts(impact, true);
  assert.deepEqual(parts.map((p) => `${p.heading.main} · ${p.heading.count}`).map(N), ["Переход ≈ с 20.12 · 4 ученика", "Когда закончится пакет · 2 ученика"]);
  assert.deepEqual(parts[0].groups.map((g) => [g.group_name, g.names]), [["Математика 7", ["Абдуллаев Бехруз", "Азизов Хожиакбар", "Джемилев Арслан"]], ["Физика 9", ["Каримова Севара"]]], "the names stay in the order of the server");
  assert.equal(N(parts[0].groups[0].words), "Новый способ начнётся ≈ с 20.12, после последнего урока пакета по расписанию.");
  assert.equal(parts[1].groups[0].words, "Сумм пока нет: день перехода зависит от последнего урока пакета.");
  assert.equal(N(parts[0].groups[0].verdict.title), "Урок подорожает: ≈ 53 846 → 58 333 сум");
  assert.equal(RP.specialCount(impact), 0, "nobody is «not by the general rule» when only packages run");
  assert.deepEqual(RP.specialGroups(impact), []);
  assert.equal(RP.pendingMore({ ...impact, special_by_reason: { package_running: 9 } }), 3, "the rest the server counted beyond its cut");
});

test("п.3 the counters of the reasons are the server's (`special_by_reason`), the rows are the ones that came; п.5 the order of the reasons: no_price, joined_today, package_running, pause, prepaid, override_price", () => {
  const impact = real("preview-example.json");
  assert.equal(RP.specialCount(impact), 4);
  assert.equal(RP.specialTitle(impact), "Не по общему правилу · 4");
  const cut = { ...impact, special: impact.special.slice(0, 2), special_by_reason: { no_price: 3, pause: 5, prepaid: 12 }, special_total: 20, special_truncated: true };
  assert.equal(RP.specialCount(cut), 20, "the count is the server's, not the number of the rows");
  assert.deepEqual(RP.specialGroups(cut).map((g) => [g.reason, g.count, g.rows.length]), [["no_price", 3, 1], ["pause", 5, 1], ["prepaid", 12, 0]]);
  assert.deepEqual(RP.REASON_ORDER, ["no_price", "joined_today", "package_running", "pause", "prepaid", "override_price"]);
});

test("п.18 «Ещё N групп» never hides a group whose lesson gets dearer or a group with nothing to charge", () => {
  const mk = (i, o = {}) => ({ group_id: `g${i}`, students: 100 - i, after_first: { amount: 100 }, per_lesson_before: null, per_lesson_after: null, per_lesson_delta: null, per_lesson_percent: null, ...o });
  const rows = Array.from({ length: 15 }, (_, i) => mk(i));
  rows[13] = mk(13, { students: 1, after_first: { amount: 0 } });
  rows[14] = mk(14, { students: 2, after_first: null, per_lesson_before: 50000, per_lesson_after: 60000, per_lesson_delta: 10000, per_lesson_percent: 20 });
  const { shown, rest } = RP.splitRows(rows);
  assert.equal(shown.length, 12);
  assert.ok(shown.includes(rows[13]) && shown.includes(rows[14]), "the zero charge and the dearer lesson are on view although they are the smallest");
  assert.equal(rest.length, 3);
  // a lesson that gets CHEAPER is an ordinary row
  const cheaper = [...Array.from({ length: 13 }, (_, i) => mk(i)), mk(13, { students: 1, after_first: null, per_lesson_before: 60000, per_lesson_after: 50000 })];
  assert.ok(RP.splitRows(cheaper).rest.includes(cheaper[13]));
});

test("п.14 the headings: the name and the quiet count are two parts of one string", () => {
  const impact = real("preview-example.json");
  assert.deepEqual(RP.sectionHeading(impact.sections[0]), { main: "Переход 11.12", count: "4 ученика" });
  assert.equal(RP.sectionTitle(impact.sections[0]), "Переход 11.12 · 4 ученика");
  assert.deepEqual(RP.specialHeading(impact), { main: "Не по общему правилу", count: "4" });
});

test("п.19 the texts of the window live in regime-preview.ts, one rule - one text: whatif.ts has none, the hint of the page is the subtitle of the window, the cancel and the saved words are there", () => {
  const whatif = fs.readFileSync(path.join(root, "src/lib/whatif.ts"), "utf8");
  assert.ok(!/REGIME_|regimeChangeKind|RegimeChangeKind/.test(whatif), "no text of the window of the way of payment in whatif.ts");
  assert.equal(G.REGIME_HINT, RP.REGIME_HINT_LINE);
  assert.equal(RP.REGIME_HINT_LINE, "Идущий период ученика не меняется — новый способ начнётся со следующего.");
  assert.deepEqual(Object.values(RP.REGIME_WINDOW).map((w) => w.saved), ["Способ оплаты изменён", "День общего месяца изменён", "Размер пакета изменён"]);
  assert.equal(RP.REGIME_CANCEL_COPY.saved, "Смена способа оплаты отменена");
  assert.equal(RP.REGIME_NEUTRAL_TITLE, "Способ оплаты");
  assert.equal(RP.REGIME_WAIT_WHY, undefined, "п.9 the line «Кнопка включится, когда…» is gone");
  assert.equal(RP.regimeChangeKind({ billing_day: 10 }), "day");
  assert.equal(RP.regimeChangeKind({ period_mode: "lessons" }), "mode");
  assert.equal(RP.regimeChangeKind({ lessons_per_payment: 8 }), "package");
});

test("п.5 the journal: a record of a return has `kind: cancel` in `details` (no `from`), a record of a change has the sentence of the server and the outcome; an old record has no outcome", () => {
  const entries = H.settingsHistoryOf({ items: [F.read("journal-example.json"), F.read("journal-example-cancel.json"), { id: "old", at: "2026-11-06T05:15:00", action: "billing_regime_changed", text: "old", details: { items: [{ text: "x" }], items_total: 1 } }] });
  assert.deepEqual(entries.map((e) => [e.cancelled, e.regime !== null]), [[false, true], [true, true], [false, false]]);
  assert.equal(entries[0].text, "Способ оплаты: «Свой месяц у каждого ученика» → «Общий месяц для всех». Смена коснётся 9 учеников, 11.12–31.12. С 01.01.2027 все платят 1-го числа.");
  assert.equal(entries[1].text, "Смена способа оплаты, сохранённая сегодня, отменена");
  assert.ok(!("from" in F.read("journal-example-cancel.json").details));
  assert.equal(RP.specialCount(entries[0].regime), 4);
});

test("the fixtures of the tests are the examples of the final contract: the old phrase of the window of the price is gone", () => {
  const fixture = fs.readFileSync(path.join(__dirname, "helpers", "money-b-fixture.cjs"), "utf8");
  assert.ok(!/следующий период дороже/.test(fixture) && /следующий период или пакет дороже/.test(fixture));
  const names = F.MATH;
  assert.deepEqual([...names], [...names].sort((a, b) => a.localeCompare(b, "ru")), "the names of the fixtures are alphabetical, as the server gives them");
});
