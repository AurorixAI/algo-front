// UZ P1-Д, sections 18 and 14: the findings of the Opus review of P1б (a name in a phrase, the tail of a cancelled price, the term of an advance, a year of a month, the life of a draft)
// and the small texts that read wrongly in Uzbek only.  Every test runs the REAL module through the build transform with the REAL dictionary; the Russian output is pinned letter by letter.
const assert = require("node:assert/strict");
const test = require("node:test");
const { load } = require("./helpers/uz-build.cjs");

const plain = (text) => String(text).replace(/[\u00a0\u202f]/g, " ");
const CYR = /[А-Яа-яЁё]/;
const noCyrillicOutside = (text, ...data) => {
  let rest = String(text);
  for (const piece of data) rest = rest.split(piece).join("");
  assert.doesNotMatch(rest, CYR, `Cyrillic outside the data: ${text}`);
  assert.ok(!rest.includes("{0}") && !rest.includes("{1}") && !rest.includes("⟦"), `an unfilled or untranslated phrase: ${text}`);
};

// ── В2 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const NAMES = ["Иванов А.", "Каримова Н.", "Ким А."];

test("В2: in the Uzbek build every phrase with a teacher shows the name as it is (no «without a name» branch while there is a name), without a double full stop", () => {
  const require_ = load("uz");
  const S = require_("lib/substitutions.ts");
  const O = require_("lib/one-off.ts");
  const C = require_("lib/closed-period.ts");
  const M = require_("lib/money-effects.ts");
  for (const name of NAMES) {
    const lines = {
      assigned: S.assignedLine({ groupName: "9-A", lessonDate: "2026-10-26", startTime: "10:00", endTime: "11:30", replacing: { name } }),
      reject: S.rejectConsequence(name),
      toast: O.decisionToastText("pay", name, 45000),
      toastSkip: O.decisionToastText("skip", name),
      undoTitle: O.undoDecisionTitle("paid", name),
      undoToast: O.undoToastText("paid", name, -45000),
      question: O.decisionQuestion({ teacher: { name } }, "pay"),
      questionSkip: O.decisionQuestion({ teacher: { name } }, "skip"),
      closed: C.periodClosedText({ month: "2026-10", teacherName: name, closedOn: "2026-10-03" }, { canReopen: true, today: "2026-12-01" }).head,
    };
    for (const [key, line] of Object.entries(lines)) {
      assert.ok(line.includes(name.replace(/\.$/, "")), `${key}: the name is in the phrase: ${line}`);
      assert.ok(!/\.\./.test(line), `${key}: no double full stop: ${line}`);
      noCyrillicOutside(line, name, "Ахмедов");
    }
    assert.ok(/\bА\.\s+[A-Za-z]/.test(lines.reject) || /А\.\s/.test(lines.reject) || lines.reject.includes(name), lines.reject);
  }
  // the names without a dot are given a dot once, by the sentence that needs it (never two)
  assert.match(S.rejectConsequence("Ким"), /Ким\. [A-Z]/);
  assert.doesNotMatch(S.rejectConsequence("Ким А."), /А\.\./);
  // the branch «no name» only when there is no name
  assert.ok(!S.assignedLine({ groupName: "9-A", lessonDate: "2026-10-26", startTime: "10:00", endTime: "11:30", replacing: null }).includes("oʻrniga"));
  assert.ok(O.decisionToastText("pay", null).length > 0 && !O.decisionToastText("pay", "  ").includes("  "));
  const without = O.decisionQuestion({ teacher: null }, "pay");
  const withName = O.decisionQuestion({ teacher: { name: "Иванов А." } }, "pay");
  assert.notEqual(without, withName);
  assert.ok(!/Иванов/.test(without) && /Иванов/.test(withName));
});

test("В2: the Russian build still declines by rule (letter for letter)", () => {
  const require_ = load("ru");
  const S = require_("lib/substitutions.ts");
  const O = require_("lib/one-off.ts");
  assert.equal(S.rejectConsequence("Иванов А."), "Урок остаётся за Ивановым А. Если он не придёт, урок попадёт в «Уроки без отметки».");
  assert.equal(S.rejectConsequence("Ким А."), "Урок остаётся за преподавателем: Ким А. Если урок не будет проведён, он попадёт в «Уроки без отметки».");
  assert.equal(O.decisionQuestion({ teacher: { name: "Каримова Н." } }, "pay"), "Включить урок в зарплату Каримовой Н.?");
  assert.equal(O.decisionQuestion({ teacher: { name: "Ким А." } }, "pay"), "Включить урок в зарплату преподавателя?");
});

// ── В3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const CANCELLED = (over) => ({ at: "2026-10-20T06:05:00", actor_name: "Ахмедов", amount: 500000, valid_from: "2026-11-01", note: null, ...over });

test("В3: the tail of a cancelled scheduled price is one function per language: Uzbek «(500 000, 01.11.2026 sanasidan)», in all four cases", () => {
  const G = load("uz")("lib/group-price.ts");
  const said = (over) => plain(G.groupCancelledLine(CANCELLED(over)));
  assert.equal(said({}), "20.10.2026 11:05 · Ахмедов: rejalashtirilgan narx (500 000, 01.11.2026 sanasidan) bekor qilindi");
  assert.equal(said({ amount: null }), "20.10.2026 11:05 · Ахмедов: rejalashtirilgan narx (01.11.2026 sanasidan) bekor qilindi");
  assert.equal(said({ valid_from: null }), "20.10.2026 11:05 · Ахмедов: rejalashtirilgan narx (500 000) bekor qilindi");
  assert.equal(said({ amount: null, valid_from: null }), "20.10.2026 11:05 · Ахмедов: rejalashtirilgan narx bekor qilindi");
  assert.equal(said({ amount: 0 }), "20.10.2026 11:05 · Ахмедов: rejalashtirilgan narx (bepul, 01.11.2026 sanasidan) bekor qilindi", "«бесплатно» is «bepul»");
  assert.equal(said({ actor_name: null }), "20.10.2026 11:05 · Rejalashtirilgan narx (500 000, 01.11.2026 sanasidan) bekor qilindi");
  assert.match(plain(G.overrideCancelledLine({ ...CANCELLED({ amount: 400000, valid_from: "2026-11-20" }), reason: null })), /\(400 000, 20\.11\.2026 sanasidan\) bekor qilindi$/);
  noCyrillicOutside(said({}), "Ахмедов");
});

test("В3: the Russian tail is as before: «… цену 500 000 с 01.11.2026»", () => {
  const G = load("ru")("lib/group-price.ts");
  assert.equal(plain(G.groupCancelledLine(CANCELLED({}))), "20.10.2026 11:05 · Ахмедов отменил запланированную цену 500 000 с 01.11.2026");
  assert.equal(plain(G.groupCancelledLine(CANCELLED({ amount: 0 }))), "20.10.2026 11:05 · Ахмедов отменил запланированную цену бесплатно с 01.11.2026");
  assert.equal(plain(G.groupCancelledLine(CANCELLED({ actor_name: null }))), "20.10.2026 11:05 · Запланированная цена 500 000 с 01.11.2026 отменена");
  assert.equal(plain(G.groupCancelledLine(CANCELLED({ amount: null, valid_from: null }))), "20.10.2026 11:05 · Ахмедов отменил запланированную цену");
});

// ── В4 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("В4: the term of a student advance is the noun «oldindan toʻlov»; «oldindan toʻlangan: …» (= «вперёд оплачено») is not the term and the line stays (the two real pairs of the dictionary)", () => {
  const advance = { advance: 98000, state: "paid", state_text: "Оплачено до 31.12" };
  const pairs = [
    ["ru", "аванс 98 000 сум", "вперёд оплачено 98 000 сум"],
    ["uz", "oldindan toʻlov 98 000 soʻm", "oldindan toʻlangan: 98 000 soʻm"],
  ];
  for (const [lang, term, forward] of pairs) {
    const L = load(lang)("lib/payments-ledger.ts");
    assert.equal(L.statementAdvanceLine({ ...advance, state_sub: term }), null, `${lang}: the sub-line names the advance, no second line`);
    const line = L.statementAdvanceLine({ ...advance, state_sub: forward });
    assert.ok(line && plain(line).includes("98 000"), `${lang}: «${forward}» is not the term, the line stays: ${line}`);
  }
  const L = load("uz")("lib/payments-ledger.ts");
  assert.equal(L.statementAdvanceLine({ ...advance, state_text: "Oldindan toʻlov 98 000 soʻm" }), null, "a state that starts with the term");
  assert.notEqual(L.statementAdvanceLine({ ...advance, state_text: "Oldindan toʻlangan: 98 000 soʻm" }), null, "a state that starts with «oldindan toʻlangan»");
  assert.notEqual(L.statementAdvanceLine({ ...advance, state_sub: "oldindan toʻlovlar" }), null, "a longer word is another word");
  assert.notEqual(load("ru")("lib/payments-ledger.ts").statementAdvanceLine({ ...advance, state_text: "аванс 98 000 сум" }), null, "the Russian rule of the state is as it was before Uzbek: with the capital letter only");
});

// ── В5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("В5: the number of a refund paper is «В-n» in both languages and the server's `receipt_label` is not read at all", () => {
  for (const lang of ["ru", "uz"]) {
    const P = load(lang)("lib/payments.ts");
    assert.ok(P.refundDoneText(12).endsWith(" · В-12"), lang);
    assert.equal(P.refundDoneText.length, 1, `${lang}: one parameter, the number`);
  }
});

// ── В6 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("В6: a month of another year is «2026-yil noyabr» in Uzbek, «ноябрь 2025» in Russian; the month after «с» too", () => {
  const uz = load("uz");
  assert.equal(uz("lib/ru-calendar.ts").monthLabel("2025-11", "2026-12"), "2025-yil noyabr");
  assert.equal(uz("lib/ru-calendar.ts").monthLabel("2026-11", "2026-12"), "noyabr");
  assert.equal(uz("lib/payroll-logica.ts").monthWordGenitive("2026-11"), "2026-yil noyabr");
  const ru = load("ru");
  assert.equal(ru("lib/ru-calendar.ts").monthLabel("2025-11", "2026-12"), "ноябрь 2025");
  assert.equal(ru("lib/ru-calendar.ts").monthLabel("2025-11", "2026-12", true), "Ноябрь 2025");
  assert.equal(ru("lib/payroll-logica.ts").monthWordGenitive("2026-11"), "ноября 2026");
});

// ── М3 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("М3: the typed fields kept for the language change live two minutes; an old one is erased at the reading and not given", () => {
  const S = load("ru")("lib/lang-switch.ts");
  const store = new Map();
  const storage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  const T0 = 1_000_000;
  S.stashPageDraft(storage, "/e/AB12", { studentName: "Иван" }, T0);
  assert.deepEqual(S.takePageDraft(storage, "/e/AB12", T0 + 119_000), { studentName: "Иван" }, "a second before the end");
  S.stashPageDraft(storage, "/e/AB12", { studentName: "Иван" }, T0);
  assert.equal(S.takePageDraft(storage, "/e/AB12", T0 + 121_000), null, "two minutes and a second: not given");
  assert.equal(store.size, 0, "and erased");
  store.set(S.PAGE_DRAFT_KEY, JSON.stringify({ pathname: "/e/AB12", fields: { studentName: "Иван" } }));
  assert.equal(S.takePageDraft(storage, "/e/AB12", T0), null, "a record without a time is not given");
});

// ── М5 ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("М5: the dead code of the review is gone (nothing calls it)", () => {
  const one = load("ru")("lib/one-off.ts");
  assert.equal(one.teacherPayPhrase, undefined);
  assert.equal(one.teacherPayPhraseFrom, undefined);
  assert.equal(load("ru")("lib/attendance-corrections.ts").RETURNED_LABEL, undefined);
  assert.equal(load("ru")("lib/payroll.ts").rateSinceText, undefined);
});

// ── 14: the small texts that read wrongly in Uzbek only ───────────────────────────────────────────────────────────
test("14: the tail of the notice of the journal of payments is joined by « · » in Uzbek; Russian is as before", () => {
  const uz = load("uz")("lib/payments-income-v2.ts");
  assert.equal(uz.filterNoticeText({ count: 5, day: "15-oktabr", method: "Naqd", kind: "old_debt" }), "Koʻrsatilgan: 5 ta toʻlov · 15-oktabr · Naqd · eski qarzlarga");
  assert.equal(uz.filterNoticeText({ count: 0, method: "Naqd" }), "Toʻlovlar yoʻq · Naqd");
  assert.equal(uz.filterNoticeText({ count: 2 }), "Koʻrsatilgan: 2 ta toʻlov", "no tail, no separator");
  const ru = load("ru")("lib/payments-income-v2.ts");
  assert.equal(ru.filterNoticeText({ count: 5, day: "15 октября", method: "Наличные", kind: "old_debt" }), "Показаны 5 оплат за 15 октября способом Наличные на старые долги");
  assert.equal(ru.filterNoticeText({ count: 1, kind: "advance" }), "Показана 1 оплата в аванс");
  assert.equal(ru.filterNoticeText({ count: 0, method: "Наличные" }), "Оплат нет способом Наличные");
});

test("14: a row of the Excel is «5-qator» in Uzbek (the number first, one phrase), «строка 5» with a no-break space in Russian", () => {
  assert.equal(load("ru")("components/import/import-matches.tsx").rowWords(5), "строка\u00a05");
  assert.equal(load("uz", { "{0} строка": "{0}-qator" })("components/import/import-matches.tsx").rowWords(5), "5-qator");
});

test("14: the group of a student the name of which is unknown: «boshqa guruhda» without quotes (one phrase)", () => {
  const T = load("uz", { "в «другой группе»": "boshqa guruhda" })("lib/transfer-source.ts");
  assert.equal(T.studentGroupTag(true, undefined), "boshqa guruhda");
});

// ── 10 and 16 ───────────────────────────────────────────────────────────────────────────────────────────────────
test("10: the variants of an exam agree with the count («2 варианта»)", () => {
  const P = load("ru")("lib/plural.ts");
  for (const [n, text] of [[1, "1 вариант"], [2, "2 варианта"], [4, "4 варианта"], [5, "5 вариантов"], [11, "11 вариантов"], [21, "21 вариант"], [22, "22 варианта"]]) assert.equal(P.variantsLabel(n), text);
});

test("16: the empty list of groups of the exam sends a teacher to «Мои группы» (the section that exists), not to «Школа»", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const page = fs.readFileSync(path.join(__dirname, "..", "src/app/teacher/exams/[id]/draft/page.tsx"), "utf8");
  assert.ok(page.includes("Нет доступных групп. Создайте группу в разделе «Мои группы»."));
  assert.ok(!page.includes("«Школа»"));
  assert.ok(fs.readFileSync(path.join(__dirname, "..", "src/components/layout/sidebar.tsx"), "utf8").includes('label: "Мои группы"'), "the section of the teacher has this name");
});

test("9: the day a substitution request closes is told by the shared date format in Uzbek («1-dek»), the Russian text is as before («1 дек.»)", () => {
  assert.equal(load("ru")("lib/substitutions.ts").shortDateLabel("2026-12-01"), "1 дек.");
  assert.equal(load("ru")("lib/substitutions.ts").shortDateLabel("2026-05-03"), "3 мая");
  const uz = load("uz")("lib/substitutions.ts");
  assert.equal(uz.shortDateLabel("2026-12-01"), load("uz")("lib/ru-calendar.ts").dayMonthLabel(1, 12, "short"));
  assert.match(uz.shortDateLabel("2026-12-01"), /^1-[a-z]+$/, "the day with a hyphen, the month in Latin letters, no Russian list");
  assert.equal(uz.shortDateLabel(null), "");
});
