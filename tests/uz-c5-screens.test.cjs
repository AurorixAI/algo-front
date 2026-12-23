// UZ-С5 (LESSONS 352, 355): the two money windows show the parts the SERVER gives apart; nothing is cut out of a sentence by its signs.
// The samples in `fixtures/uz-c5/<name>.<lang>.json` are the REAL answers of the routes of the server (tests/test_uz_c5_pg.py writes them with C5_DUMP): the words differ, the structure does not.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
require.extensions[".ts"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
require.extensions[".tsx"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
const Module = require("node:module");
const resolveFilename = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return resolveFilename.call(this, request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request, ...rest);
};
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const lib = (name) => require(path.join(root, "src/lib", name));
const sample = (name, lang, pack = "uz-c5") => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", pack, `${name}.${lang}.json`), "utf8"));
const LANGS = ["ru", "uz"];
const CYR = /[А-Яа-яЁё]/;
const plain = (text) => text.replace(/[\u00a0\u202f]/g, " ");
const textOf = (html) => plain(html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim());
const tag = (html, testId) => { const m = new RegExp(`<(\\w+)[^>]*data-testid="${testId}"[^>]*>([\\s\\S]*?)</\\1>`).exec(html); return m ? textOf(m[2]) : null; };
const testIds = (html) => [...html.matchAll(/data-testid="([^"]+)"/g)].map((m) => m[1]).sort().join(",");

const render = (block) => {
  const { IssuedDebtBlock } = require(path.join(root, "src/components/money/issued-debt-block.tsx"));
  return renderToStaticMarkup(React.createElement(IssuedDebtBlock, { block }));
};

// ── 1. the window of the consent to a debt ───────────────────────────────────────────────────────────────────────

test("С5 1: the bold head says the SUM in both languages, the cause is under it with a capital letter; the answer is the same shape", () => {
  const I = lib("issued-debt.ts");
  const CASES = [
    ["issued_today", { head: { ru: "Появится долг 300 000 сум", uz: "Qarz paydo boʻladi: 300 000 soʻm" }, cause: null }],
    ["issued_pause", { head: { ru: "Появится долг 144 000 сум", uz: "Qarz paydo boʻladi: 144 000 soʻm" }, cause: { ru: "Деньги уже возвращены (возврат 12.11).", uz: "Pul allaqachon qaytarilgan (12.11)." } }],
    ["issued_two", { head: { ru: "Появится долг 200 000 сум у 2 учеников", uz: "Qarz paydo boʻladi: 200 000 soʻm (2 ta oʻquvchi)" }, cause: { ru: "Деньги уже возвращены (возврат 12.11)", uz: "Pul allaqachon qaytarilgan (12.11)" } }],
    ["issued_transfer", { head: { ru: "Появится долг 200 000 сум", uz: "Qarz paydo boʻladi: 200 000 soʻm" }, cause: { ru: "Деньги уже переведены (перевод 12.11).", uz: "Pul allaqachon boshqa guruhga oʻtkazilgan (12.11)." } }],
  ];
  for (const [name, want] of CASES) {
    const shapes = {};
    for (const lang of LANGS) {
      const block = I.issuedOf(sample(name, lang));
      assert.ok(block, `${name} ${lang}`);
      const html = render(block);
      const head = tag(html, "issued-debt-title");
      assert.ok(head.startsWith(want.head[lang]), `${name} ${lang}: the head with the sum «${head}»`);
      assert.ok(/\d{3}/.test(head), `${name} ${lang}: the sum is IN the bold head`);
      const cause = tag(html, "issued-debt-title-rest");
      if (want.cause === null) assert.equal(cause, null, `${name} ${lang}: nothing is held - no cause line`);
      else {
        assert.ok(cause && cause.startsWith(want.cause[lang]), `${name} ${lang}: the cause «${cause}»`);
        assert.equal(cause.charAt(0), cause.charAt(0).toUpperCase(), `${name} ${lang}: a capital letter`);
      }
      if (lang === "uz") assert.ok(!CYR.test(head + (cause ?? "")), `${name}: the Uzbek words are Uzbek`);
      shapes[lang] = testIds(html);
    }
    assert.equal(shapes.ru, shapes.uz, `${name}: the same blocks in both languages`);
  }
});

test("С5 1: one student, one line: a REFUND named by the cause is not said twice; a TRANSFER keeps its line - only it names the group of the debt; no cause - the line stays (both languages)", () => {
  const I = lib("issued-debt.ts");
  // the whole lines, as a person reads them (the real answers of the server, `test_uz_c5_pg.py`)
  const WANT = {
    issued_pause: { ru: null, uz: null },
    issued_today: { ru: "Возврат 12.11 больше, чем положено после изменения", uz: "12.11 kuni qaytarilgan pul oʻzgarishdan keyin qaytarish mumkin boʻlgan summadan koʻp" },
    issued_transfer: { ru: "Перевод 12.11 в «6Б» больше, чем положено после изменения", uz: "12.11 kuni «6Б» guruhiga oʻtgan pul oʻzgarishdan keyin oʻtishi mumkin boʻlgan summadan koʻp" },
  };
  for (const [name, want] of Object.entries(WANT)) for (const lang of LANGS) {
    const block = I.issuedOf(sample(name, lang));
    const html = render(block);
    assert.equal(tag(html, "issued-debt-kind"), want[lang], `${name} ${lang}`);
    assert.ok(plain(html).includes(`aria-label="${plain(block.titleHead)}"`), `${name} ${lang}: a screen reader hears the head in the language of the window`);
  }
});

test("С5 1: the 409 `REQUIRED` carries the same two parts (the window and the 409 say the same words), in both languages", () => {
  const I = lib("issued-debt.ts");
  for (const lang of LANGS) {
    const window = I.issuedOf(sample("issued_pause", lang));
    const body = sample("issued_pause_required", lang);
    const block = I.issuedOf(body.detail.issued);
    assert.deepEqual([block.titleHead, block.titleCause], [window.titleHead, window.titleCause], lang);
    assert.ok(block.titleCause && block.title === `${block.titleHead}${lang === "ru" ? ": " : " — "}${block.titleCause}`, `${lang}: the title is the two parts joined by the server`);
  }
});

test("С5 1: an answer WITHOUT the new fields shows the whole title and does not break (the server and the screens go out together; nothing is cut)", () => {
  const I = lib("issued-debt.ts");
  const raw = sample("issued_pause", "ru");
  delete raw.titleHead;
  delete raw.titleCause;
  const block = I.issuedOf(raw);
  assert.equal(block.titleHead, raw.title);
  assert.equal(block.titleCause, null);
  const html = render(block);
  assert.ok(tag(html, "issued-debt-title").includes("когда кончится пауза"), "the whole title stands in the head");
  assert.equal(tag(html, "issued-debt-title-rest"), null);
});

// ── 2. the window «Зачислить» ────────────────────────────────────────────────────────────────────────────────────

/** What the screen used to cut out of the Russian line (the expression of `captionOf` before UZ-С5, here only as the reference of «was = is»). */
const OLD_SENTENCE = /^(.+?): [\d\s]+\s?сум(?: \(за [^)]*\))?(.*)$/;
const oldCaption = (line) => { const m = OLD_SENTENCE.exec(plain(line).trim()); return m ? `${m[1]}${m[2]}` : plain(line).trim(); };

test("С5 2: the Russian caption is the one of before on every case of the samples; the Uzbek one has no sum and no lessons", () => {
  const P = lib("pay-from.ts");
  for (const name of ["immediate_single_07", "immediate_single_21", "immediate_two_lines"]) {
    const ru = P.normalizeBilling(sample(name, "ru")).immediate;
    const uz = P.normalizeBilling(sample(name, "uz")).immediate;
    assert.deepEqual(ru.captions.map(plain), ru.lines.map(oldCaption), `${name}: was = is`);
    assert.equal(uz.captions.length, uz.lines.length, name);
    assert.ok(!uz.captions.some((c) => CYR.test(c)), `${name}: Uzbek captions`);
    if (ru.lines.length === 1) for (const imm of [ru, uz]) assert.ok(!/\d{3}\s?\d{3}/.test(plain(imm.captions[0])) && !imm.captions[0].includes("("), `${name}: no sum, no lessons in «${imm.captions[0]}»`);
    else assert.deepEqual(uz.captions, uz.lines, `${name}: two lines are their own captions`);
  }
});

test("С5 2: the bar over the big sum says the caption of the server once — one student, two students with one term and different sums, a debt and a sum in term", () => {
  const P = lib("pay-from.ts");
  const E = lib("enrol-bar.ts");
  for (const lang of LANGS) {
    // one student
    const one = P.normalizeBulkImmediate({ billing: sample("immediate_single_21", lang) });
    const oneBar = E.enrolBarOf(one.rows.map((row) => ({ id: row.studentId || "x", name: "Ученик", amount: row.amount, parts: row.parts, lines: row.lines, captions: row.captions })), one.totalLines, one.totalCaptions);
    assert.equal(oneBar.captions.length, 1, lang);
    assert.ok(!/\d{3}\s?\d{3}/.test(plain(oneBar.captions[0])), `${lang}: the sum is not said twice «${oneBar.captions[0]}»`);
    // two students: one term, different sums
    const two = P.normalizeBulkImmediate(sample("immediate_two_students", lang));
    assert.equal(two.rows.length, 2);
    assert.notEqual(two.rows[0].amount, two.rows[1].amount, "the sums differ");
    const rows = two.rows.map((row, i) => ({ id: `s${i}`, name: `Ученик ${i}`, amount: row.amount, parts: row.parts, lines: row.lines, captions: row.captions }));
    assert.equal(E.captionsDiffer(rows), false, `${lang}: ONE term for both: the list «По ученикам» does not repeat it under every name`);
    const twoBar = E.enrolBarOf(rows, two.totalLines, two.totalCaptions);
    assert.equal(twoBar.captions.length, 1);
    assert.ok(!/\d{3}\s?\d{3}/.test(plain(twoBar.captions[0])), `${lang}: «${twoBar.captions[0]}»`);
    assert.ok(plain(twoBar.words[0]).includes(plain(twoBar.captions[0]).split(" ")[0]), "the words after the action are the whole sentences of the server");
    // a debt and a sum in term: two lines, each its own caption
    const mixed = P.normalizeBulkImmediate({ billing: sample("immediate_two_lines", lang) });
    const mixedBar = E.enrolBarOf(mixed.rows.map((row) => ({ id: "x", name: "Ученик", amount: row.amount, parts: row.parts, lines: row.lines, captions: row.captions })), mixed.totalLines, mixed.totalCaptions);
    assert.deepEqual(mixedBar.captions, mixedBar.words, `${lang}: the two lines stand whole`);
    assert.equal(mixedBar.captions.length, 2);
  }
});

test("С5 2: terms that DIFFER are still told apart by the captions (the list names each student's own term)", () => {
  const E = lib("enrol-bar.ts");
  const a = { id: "a", name: "А", amount: 100000, parts: [], lines: ["К оплате до 24.11: 100 000 сум"], captions: ["К оплате до 24.11"] };
  const b = { id: "b", name: "Б", amount: 100000, parts: [], lines: ["К оплате до 25.11: 100 000 сум"], captions: ["К оплате до 25.11"] };
  assert.equal(E.captionsDiffer([a, b]), true);
  assert.equal(E.captionsDiffer([a, { ...b, captions: ["К оплате до 24.11"], lines: b.lines }]), false);
});

test("С5 2: an answer WITHOUT captions shows the whole sentences and does not break", () => {
  const P = lib("pay-from.ts");
  const E = lib("enrol-bar.ts");
  const raw = sample("immediate_single_21", "ru");
  delete raw.immediate.captions;
  const imm = P.normalizeBilling(raw).immediate;
  assert.deepEqual(imm.captions, imm.lines);
  const bar = E.enrolBarOf([{ id: "x", name: "А", amount: imm.amount, parts: imm.parts, lines: imm.lines, captions: imm.captions }]);
  assert.deepEqual(bar.captions, imm.lines);
  assert.equal(typeof E.captionOf, "undefined", "nothing cuts a sentence any more");
});

test("С5 2: the lines of the server are Uzbek in an Uzbek answer (they were Russian: the words after the action)", () => {
  const P = lib("pay-from.ts");
  for (const name of ["immediate_single_07", "immediate_single_21", "immediate_two_lines"]) {
    const imm = P.normalizeBilling(sample(name, "uz")).immediate;
    assert.ok(!imm.lines.some((line) => CYR.test(line)), name);
  }
  const bulk = P.normalizeBulkImmediate(sample("immediate_bulk", "uz"));
  assert.ok(!bulk.totalLines.some((line) => CYR.test(line)) && !bulk.totalCaptions.some((line) => CYR.test(line)));
});

// ── 3. small things ──────────────────────────────────────────────────────────────────────────────────────────────

test("С5 3: the empty journal after a click on a bar: the WIDTH of the range decides (a day or a month), not the first character of the label", () => {
  const V = lib("payments-income-v2.ts");
  const e = (label, from, to, kind = "month") => V.journalEmptyText({ kind, focusLabel: label, focusRange: { from, to }, narrowed: false, year: "2026" });
  assert.equal(e("Октябрь 2026 г.", "2026-10-01", "2026-10-31"), "В октябре оплат не было");
  assert.equal(e("2026-yil oktabr", "2026-10-01", "2026-10-31"), "За этот месяц оплат не было", "an Uzbek month starts with its year - and is a month all the same");
  assert.equal(e("21 октября", "2026-10-21", "2026-10-21"), "В этот день оплат не было");
  assert.equal(e("21-oktabr", "2026-10-21", "2026-10-21"), "В этот день оплат не было");
  assert.equal(e("2026-yil 21-oktabr", "2026-10-21", "2026-10-21"), "В этот день оплат не было", "a day label that starts with a digit or not: the range is one day");
  assert.equal(e("что-то своё", "2026-10-05", "2026-10-11"), "За этот месяц оплат не было", "a week is not a day or a month: the words of the period");
  assert.equal(e("что-то своё", "2026-10-05", "2026-10-11", "custom"), "За этот период оплат не было");
  assert.equal(e("Декабрь 2025 г.", "2025-12-01", "2025-12-31"), "В декабре 2025 оплат не было");
  // the real answers: a bar of a month of the real overview, in both languages; the real answer of a month in which nobody paid has no rows
  for (const lang of LANGS) {
    const overview = V.normalizeOverview(sample("income_overview_year", lang));
    const bar = V.chartBars(overview, "2026-12-15").find((b) => b.range && b.range.from === "2026-09-01");
    assert.ok(bar, `${lang}: the bar of September`);
    assert.equal(sample("income_journal_empty", lang).rows.length, 0);
    const text = V.journalEmptyText({ kind: "custom", focusLabel: bar.range.label, focusRange: { from: bar.range.from, to: bar.range.to }, narrowed: false, year: "2026" });
    assert.equal(text, "В сентябре оплат не было", lang);
    // the same bar with the label of the Uzbek build («2026-yil sentabr», it starts with a digit): the month all the same
    assert.equal(V.journalEmptyText({ kind: "custom", focusLabel: "2026-yil sentabr", focusRange: { from: bar.range.from, to: bar.range.to }, narrowed: false, year: "2026" }), "За этот месяц оплат не было", lang);
  }
});

test("С5 3: the screen reads the CODE of a refusal and the KIND of a line / a fact - no word of a sentence of an older server", () => {
  const W = lib("weekly-lessons.ts");
  assert.equal(W.isNoChanges(Object.assign(new Error("Укажите хотя бы одно изменение постоянного расписания"), { status: 400 })), false);
  const C = lib("paytails-contract.ts");
  assert.equal(C.recalcOf({ recalc: { lines: [{ label: "Прощено", text: "x" }] } }).lines[0].isForgiven, false);
  assert.equal(C.recalcOf({ recalc: { lines: [{ label: "x", text: "x", kind: "forgiven" }] } }).lines[0].isForgiven, true);
  const L = lib("payroll-logica.ts");
  const split = L.splitSavedFacts([{ kind: "rate", text: "Ставка: Группа 50%" }, { kind: "counted", text: "засчитано 3 посещения" }, { kind: "unpaid", text: "без оплаты 1 посещение" }]);
  assert.deepEqual(split, { counted: ["засчитано 3 посещения", "без оплаты 1 посещение"], rest: ["Ставка: Группа 50%"] });
});

// ── 5. the sentence of the DAY and the sentence of a RETURN ──────────────────────────────────────────────────────

test("С5 5: only an EXPLICIT `day_reason: null` makes a sentence a return; no field at all - it is not a return (both cases, both languages)", () => {
  const P = lib("pay-from.ts");
  for (const lang of LANGS) {
    const real = sample("pay_from_add", lang, "uz-c4");               // the real answer of the day of the charge: it has `day_reason`
    const withReason = { students: [{ student_id: "s1", billing: real }] };
    assert.equal(P.returnSentencesOfBulk(withReason).size, 0, `${lang}: the sentence about the day is not a return`);
    const explicitNull = { students: [{ student_id: "s1", billing: { ...real, day_reason: null } }] };
    assert.equal(P.returnSentencesOfBulk(explicitNull).get("s1"), P.normalizeBilling(real).text, `${lang}: an explicit null is a return - the sentence is shown`);
    const noField = { ...real };
    delete noField.day_reason;
    assert.equal(P.returnSentencesOfBulk({ students: [{ student_id: "s1", billing: noField }] }).size, 0, `${lang}: the field is not there at all - not a return, the sentence is shown whole elsewhere`);
    assert.equal(P.normalizeBilling(noField).day_reason, undefined, lang);
  }
});
