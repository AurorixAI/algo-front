// TEACHER-PAYROLL step 1 (screens), the reader of the answer: `lib/my-payroll-profile.ts` (the profile of a month) and `lib/my-payroll.ts` (the list) on the REAL answer of the server
// (tests/fixtures/myPayroll/profile-example.json) and its variants.  Expectations are counted by hand from the world of the mock (November 2026, Камол Эргашев) before the run.
const assert = require("node:assert/strict");
const test = require("node:test");
const env = require("./helpers/money1-env.cjs");
const { example, variants, months, clone, monthLine } = require("./helpers/my-payroll-answers.cjs");

const P = env.lib("my-payroll-profile.ts");
const L = env.lib("my-payroll.ts");
const money = (value) => env.plain(env.lib("payments.ts").formatMoney(value));

test("the real answer is read whole: the month, the sum, the three groups, the eleven lessons, the four lessons that did not get in", () => {
  const profile = P.normalizeProfile(example());
  assert.equal(profile.month, "2026-11");
  assert.equal(profile.title, "Ноябрь 2026");
  assert.equal(profile.state, "going");
  assert.equal(profile.total, 1175000);
  assert.equal(profile.lessonsHeld, 11);
  assert.equal(profile.lessonsInPay, 11);
  assert.equal(profile.notCountedCount, 4);
  assert.deepEqual(profile.groups.map((group) => [group.name, group.lessons.length, group.total]), [["Математика 7", 6, 975000], ["Азизов", 4, 100000], ["Физика 9", 1, 100000]]);
  assert.deepEqual(profile.notCounted.map((item) => item.reasonCode), ["replaced", "unmarked", "cancel_pending", "moved"]);
  assert.equal(profile.paid, null);   // no sheet: no paid, no balance - never 0
  assert.equal(profile.balance, null);
  assert.equal(profile.advanceTaken, null);
});

test("convergence by the numbers of the answer: the lessons of a group add up to its sum, the groups add up to the month (975 000 + 100 000 + 100 000 = 1 175 000)", () => {
  for (const make of [variants.example, variants.paidBasis, variants.unitRange]) {
    const profile = P.normalizeProfile(make());
    for (const group of profile.groups) assert.equal(group.lessons.reduce((sum, lesson) => sum + lesson.amount, 0), group.total, group.name);
    assert.equal(profile.groups.reduce((sum, group) => sum + group.total, 0), profile.total);
  }
  const profile = P.normalizeProfile(example());
  assert.equal(profile.groups.reduce((sum, group) => sum + group.lessons.length, 0), profile.lessonsInPay);
});

test("the rule of a lesson in the real answer: present + (unexcused, excuse_pending) - (unpaid, not_in_calc) = counted - for every lesson of the example and of the variants", () => {
  for (const make of [variants.example, variants.paidBasis]) {
    for (const group of P.normalizeProfile(make()).groups) {
      for (const lesson of group.lessons) {
        const plus = lesson.extra.filter((e) => ["unexcused", "excuse_pending"].includes(e.kind)).reduce((sum, e) => sum + e.count, 0);
        const minus = lesson.extra.filter((e) => ["unpaid", "not_in_calc"].includes(e.kind)).reduce((sum, e) => sum + e.count, 0);
        assert.equal(lesson.present + plus - minus, lesson.counted, `${group.name} ${lesson.date}`);
      }
    }
  }
});

test("the words of the reasons: ONE dictionary, a test per code, several through a comma, an unknown code is not shown and breaks nothing", () => {
  const words = (kind, count) => P.extraText([{ kind, count }]);
  assert.equal(words("unexcused", 1), "+1 пропуск без причины");
  assert.equal(words("unexcused", 2), "+2 пропуска без причины");
  assert.equal(words("unexcused", 5), "+5 пропусков без причины");
  assert.equal(words("excuse_pending", 1), "+1 пропуск ждёт решения");
  assert.equal(words("excuse_pending", 3), "+3 пропуска ждут решения");
  assert.equal(words("excuse_pending", 11), "+11 пропусков ждут решения");
  assert.equal(words("unpaid", 1), "1 не оплачен");
  assert.equal(words("unpaid", 2), "2 не оплачено");
  assert.equal(words("not_in_calc", 1), "1 вне расчёта");
  assert.equal(words("not_in_calc", 4), "4 вне расчёта");
  assert.deepEqual(Object.keys(P.EXTRA_WORDS).sort(), ["excuse_pending", "not_in_calc", "unexcused", "unpaid"]);
  assert.equal(P.extraText([{ kind: "unexcused", count: 1 }, { kind: "unpaid", count: 1 }]), "+1 пропуск без причины, 1 не оплачен");
  assert.equal(P.extraText([{ kind: "a_future_reason", count: 2 }]), "");
  assert.equal(P.extraText([{ kind: "a_future_reason", count: 2 }, { kind: "not_in_calc", count: 1 }]), "1 вне расчёта");
  assert.equal(P.extraText([{ kind: "unexcused", count: 0 }]), "");
  assert.equal(P.extraText([]), "");
  // the real lessons: 06.11 (+1 без причины), 09.11 (ждёт решения), the rest say nothing
  const math = P.normalizeProfile(example()).groups[0];
  assert.deepEqual(math.lessons.map((lesson) => [lesson.date.slice(5), P.extraText(lesson.extra)]).filter(([, text]) => text), [["11-06", "+1 пропуск без причины"], ["11-09", "+1 пропуск ждёт решения"]]);
  // an unknown code survives the reader and is dropped by the words
  const unknown = P.normalizeProfile(variants.unknownExtra());
  assert.equal(P.extraText(unknown.groups[0].lessons.find((lesson) => lesson.date === "2026-11-06").extra), "+1 пропуск без причины");
});

test("attendance of a group in whole percent, by hand: 50 из 54 = 93 %, 3 из 4 = 75 %, 5 из 5 = 100 %, a list of nobody = no percent", () => {
  const groups = P.normalizeProfile(example()).groups;
  assert.deepEqual(groups.map((group) => P.attendancePercent(group)), [93, 75, 100]);
  assert.equal(P.attendancePercent({ attended: 0, roster: 0 }), null);
  assert.equal(P.attendancePercent({ attended: 51, roster: 54 }), 94);   // the mock P2о
});

test("the unit of the calculation: equal - «… — 18 750 сум» / «За урок — 25 000 сум»; different - «от … до …»; none - no line", () => {
  const [math, individual, physics] = P.normalizeProfile(example()).groups;
  assert.equal(P.unitLine(math.unit, money), "За ученика на уроке — 18 750 сум");
  assert.equal(P.unitLine(individual.unit, money), "За урок — 25 000 сум");
  assert.equal(P.unitLine(physics.unit, money), "За ученика на уроке — 20 000 сум");
  const range = P.normalizeProfile(variants.unitRange()).groups[0];
  assert.equal(P.unitLine(range.unit, money), "За ученика на уроке — от 15 000 до 18 750 сум");
  assert.equal(P.unitLine(null, money), null);
  const none = clone(example());
  none.groups[0].unit = null;
  assert.equal(P.normalizeProfile(none).groups[0].unit, null);
});

test("the title of a group: an individual one says so, once", () => {
  const [, individual] = P.normalizeProfile(example()).groups;
  assert.equal(P.groupTitle(individual), "Индивидуально: Азизов");
  assert.equal(P.groupTitle({ name: "Математика 7 · индивидуально", kind: "individual", kindLabel: "Индивидуально" }), "Математика 7 · индивидуально");
  assert.equal(P.groupTitle({ name: "Математика 7", kind: "group", kindLabel: "Группа" }), "Математика 7");
});

test("the day of a lesson: «пн, 30.11 · 17:00» - the weekday is the real one (30.11.2026 is Monday), no time - no «·»", () => {
  assert.equal(P.lessonStamp("2026-11-30", "17:00"), "пн, 30.11 · 17:00");
  assert.equal(P.lessonStamp("2026-11-06", "17:00"), "пт, 06.11 · 17:00");
  assert.equal(P.lessonStamp("2026-11-25", null), "ср, 25.11");
  assert.equal(P.shortDate, undefined);                              // the one «ДД.ММ» is formatDayMonthRu of lib/business-time (DUP-4)
  assert.deepEqual(P.newestFirst([{ date: "2026-11-04", start: "17:00" }, { date: "2026-11-18", start: "17:00" }, { date: "2026-11-04", start: "19:00" }]).map((item) => `${item.date}${item.start}`), ["2026-11-1817:00", "2026-11-0419:00", "2026-11-0417:00"]);
});

test("a lesson with no price keeps `amount: null` (the cell says «—»); `total`, `paid`, `balance` null stay null - never 0", () => {
  const profile = P.normalizeProfile(variants.nullAmount());
  assert.equal(profile.groups[0].lessons.find((lesson) => lesson.date === "2026-11-18").amount, null);
  const noRate = P.normalizeProfile(variants.noRate());
  assert.deepEqual([noRate.total, noRate.paid, noRate.balance, noRate.noTotalReason, noRate.lessonsInPay], [null, null, null, "no_rate", null]);
  assert.equal(P.normalizeProfile({ ...example(), paid: "", balance: undefined }).paid, null);
});

test("the white list: a field the server must not send does not reach the screen (a student, a price, a debt, a percent of another teacher), and the old synonym of `lessons_in_pay` is not read (the server dropped it)", () => {
  const OLD = ["lessons", "counted"].join("_");   // the name is built: no file of the screens carries the old key (Э-9)
  const dirty = clone(example());
  Object.assign(dirty, { students: ["Иванов"], debt: 5, price: 450000, percent: 50, [OLD]: 99 });
  dirty.groups[0].students = [{ name: "Иванов" }];
  dirty.groups[0].price = 450000;
  dirty.groups[0].lessons[0].student_names = ["Иванов"];
  dirty.groups[0].lessons[0].price = 450000;
  dirty.not_counted[0].decided_by = "Админ";
  dirty.payouts.push({ date: "2026-11-03", amount: 5, method: "cash", note: "заметка владельца", paid_by: "Админ" });
  const profile = P.normalizeProfile(dirty);
  const keys = (value, path = "") => (value && typeof value === "object" ? Object.entries(value).flatMap(([key, inner]) => [`${path}${key}`, ...keys(inner, `${path}${key}.`)]) : []);
  const allowed = /^(month|title|state|preliminary|text|summaryLine|payBasis|ruleText|total|noTotalReason|lessonsHeld|lessonsInPay|notCountedCount|paid|balance|advanceTaken|note|groups|notCounted|waitingOwner|payouts|remarks|remarksLeftToday)(\.|$)/;   // step 2: the remarks of the teacher; their own white list is tested in lesson-remarks.test.cjs
  const names = keys(profile).filter((key) => !/^(groups|notCounted|payouts|remarks)\.\d/.test(key));
  assert.deepEqual(names.filter((key) => !allowed.test(key)), []);
  const group = Object.keys(profile.groups[0]).sort();
  assert.deepEqual(group, ["attended", "groupId", "kind", "kindLabel", "lessons", "lessonsCount", "name", "roster", "substitution", "total", "unit"]);
  assert.deepEqual(Object.keys(profile.groups[0].lessons[0]).sort(), ["amount", "canRemark", "counted", "date", "end", "extra", "lessonId", "oneOff", "present", "remarkBlockedText", "roster", "start"]);
  assert.deepEqual(Object.keys(profile.notCounted[0]).sort(), ["canMark", "canRemark", "date", "end", "groupId", "groupName", "kind", "kindLabel", "lessonId", "nextText", "reasonCode", "reasonText", "remarkBlockedText", "start"]);
  assert.deepEqual(Object.keys(profile.payouts[0]).sort(), ["amount", "date", "method"]);
  assert.equal(JSON.stringify(profile).includes("Иванов"), false);
  assert.equal(JSON.stringify(profile).includes("заметка"), false);
  assert.equal(profile.lessonsInPay, 11);   // not the old synonym
  const onlyOld = clone(example());
  delete onlyOld.lessons_in_pay;
  onlyOld[OLD] = 7;
  assert.equal(P.normalizeProfile(onlyOld).lessonsInPay, null);
});

test("garbage is dropped, not made up: no month / an unknown state - not a profile; a broken group, lesson, row of «Не вошли» or payout is dropped, the rest stays", () => {
  assert.equal(P.normalizeProfile(null), null);
  assert.equal(P.normalizeProfile("x"), null);
  assert.equal(P.normalizeProfile({ ...example(), month: "ноябрь" }), null);
  assert.equal(P.normalizeProfile({ ...example(), state: "open_preliminary" }), null);
  const broken = clone(example());
  broken.groups.push({ total: 5 }, null, "x");
  broken.groups[0].lessons.push({ date: "вчера" }, null);
  broken.not_counted.push({ date: "2026-11-30" }, { reason_text: "нет даты" });
  broken.payouts = [{ date: "2026-11-03", amount: "много" }, { date: "2026-11-03", amount: 100, method: "cash" }];
  const profile = P.normalizeProfile(broken);
  assert.equal(profile.groups.length, 3);
  assert.equal(profile.groups[0].lessons.length, 6);
  assert.equal(profile.notCounted.length, 4);
  assert.equal(profile.payouts.length, 1);
  const noLists = P.normalizeProfile({ ...example(), groups: "x", payouts: null, not_counted: "x" });
  assert.deepEqual([noLists.groups, noLists.payouts, noLists.notCounted], [[], [], null]);
});

test("`not_counted: null` is not an empty list: null stays null (no block); the payouts are told oldest first (15.10, then 03.11)", () => {
  assert.equal(P.normalizeProfile(variants.notCountedNull()).notCounted, null);
  assert.deepEqual(P.normalizeProfile(variants.saved()).payouts.map((payout) => payout.date), ["2026-10-15", "2026-11-03"]);
  assert.deepEqual(P.normalizeProfile(variants.saved()).payouts.map((payout) => P.payoutWords(payout.method)), ["Наличные", "Перевод"]);
  assert.equal(P.payoutWords("something_new"), "Способ не указан");
});

test("the chip and the line under the sum: «Сохранена» / «Предварительно» (a state, never a task); no sum - no chip; the server's `note` is shown as it is, without it the state's own words without «Предварительно:»", () => {
  const chip = (make) => P.profileChip(P.normalizeProfile(make()));
  assert.deepEqual(chip(variants.example), { label: "Предварительно", tone: "info" });
  assert.deepEqual(chip(variants.saved), { label: "Сохранена", tone: "ok" });
  assert.equal(chip(variants.noRate), null);
  assert.equal(chip(variants.beforeAccounting), null);
  assert.equal(P.summaryLine(P.normalizeProfile(example())), "Сумма может измениться: 1 урок без отметки, 1 отменённый урок ждёт подтверждения центра, 1 пропуск ждёт решения.");
  assert.equal(P.summaryLine(P.normalizeProfile(variants.endedUnsaved())), "Зарплата за месяц ещё не сохранена. Сумма может измениться: 1 урок без отметки, 1 отменённый урок ждёт подтверждения центра, 1 пропуск ждёт решения.");
  assert.equal(P.summaryLine(P.normalizeProfile(variants.goingOne())), "Сумма может измениться до сохранения зарплаты");
  assert.equal(P.summaryLine(P.normalizeProfile(variants.saved())), null);
  assert.equal(P.hasNothing(P.normalizeProfile(variants.noLessons())), true);
  assert.equal(P.hasNothing(P.normalizeProfile(variants.noRate())), false);   // no sum is not «no lessons»
  assert.equal(P.hasNothing(P.normalizeProfile(example())), false);
  assert.equal(P.hasNothing(P.normalizeProfile({ ...variants.noLessons(), total: 300000 })), false);   // a saved sheet with money and no lines still shows its sum
});

// ── the list of months ──────────────────────────────────────────────────────────────────────

test("the list: a row is «N уроков · сумма» (`lessons_in_pay`, `total`) and the state under it; a month with no sum says the server's words instead", () => {
  const list = L.normalizeMyMonths(months());
  assert.deepEqual(list.map((month) => month.month), ["2026-12", "2026-11", "2026-10"]);
  assert.deepEqual(list.map((month) => env.plain(L.listLine(month))), ["1 урок · 25 000 сум", "11 уроков · 1 175 000 сум", "12 уроков · 1 050 000 сум"]);
  assert.deepEqual(list.map((month) => L.listState(month)), ["Предварительно", "Предварительно", "Выплачено полностью"]);
  const none = L.normalizeMyMonth(monthLine({ month: "2026-09", state: "before_accounting", preliminary: false, total: null, lessons_in_pay: null, text: "Учёт в центре ещё не вёлся" }));
  assert.equal(L.listLine(none), "Учёт в центре ещё не вёлся");
  assert.equal(L.listState(none), "");
});

test("the list reads `lessons_in_pay`, not the old synonym (the server dropped it); an unknown state drops the month; a month twice is one; a list that is not a list is a failure (null)", () => {
  const OLD = ["lessons", "counted"].join("_");
  assert.equal(L.normalizeMyMonth(monthLine({ lessons_in_pay: 4, [OLD]: 99 })).lessonsInPay, 4);
  assert.equal(L.normalizeMyMonth(monthLine({ lessons_in_pay: null, [OLD]: 99 })).lessonsInPay, null);
  assert.equal(L.normalizeMyMonth(monthLine({ state: "open_preliminary" })), null);
  assert.equal(L.normalizeMyMonth({ month: "ноябрь" }), null);
  assert.equal(L.normalizeMyMonths({ items: "x" }), null);
  assert.deepEqual(L.normalizeMyMonths({ items: [monthLine({ month: "2026-09" }), monthLine({}), monthLine({}), { month: "bad" }] }).map((month) => month.month), ["2026-11", "2026-09"]);
  const keys = Object.keys(L.normalizeMyMonth(monthLine({ price: 1, debt: 2, students: ["Иванов"] }))).sort();
  assert.deepEqual(keys, ["lessonsHeld", "lessonsInPay", "month", "preliminary", "state", "text", "title", "total"]);   // no price, no debt, no student can reach the screen
});

test("the list is empty only when no month has a lesson or a sum; a month with no sum but with words is not «nothing»; the address: a valid month not after the current one, otherwise the list", () => {
  assert.equal(L.isEmptyList([]), true);
  assert.equal(L.isEmptyList(L.normalizeMyMonths({ items: [monthLine({ total: 0, lessons_held: 0, lessons_in_pay: 0 })] })), true);
  assert.equal(L.isEmptyList(L.normalizeMyMonths({ items: [monthLine({ total: null, lessons_held: 0, lessons_in_pay: null, text: "Сумма появится, когда владелец задаст ставку" })] })), false);
  assert.equal(L.isEmptyList(L.normalizeMyMonths(months())), false);
  assert.equal(L.myMonthParam("2026-11", "2026-12-02"), "2026-11");
  assert.equal(L.myMonthParam("2026-12", "2026-12-02"), "2026-12");
  assert.equal(L.myMonthParam("2027-01", "2026-12-02"), null);
  assert.equal(L.myMonthParam("abc", "2026-12-02"), null);
  assert.equal(L.myMonthParam(null, "2026-12-02"), null);
  assert.equal(L.lessonsText(1) + "|" + L.lessonsText(2) + "|" + L.lessonsText(5) + "|" + L.lessonsText(21), "1 урок|2 урока|5 уроков|21 урок");
});

test("Э-8: `not_counted[]` carries the kind of the group (`kind`, `kind_label`) read as the groups' are, and the name of the row is told by the SAME function as the title of the block of groups; without the fields (the answer before С-1) the name is as it is", () => {
  const profile = P.normalizeProfile(variants.withKinds());
  const rows = profile.notCounted.slice(-3);
  assert.deepEqual(rows.map((row) => [row.groupName, row.kind, row.kindLabel]), [["Азизов", "individual", "Индивидуально"], ["Математика 7 · индивидуально", "individual", "Индивидуально"], ["Физика 9", "group", "Группа"]]);
  assert.deepEqual(rows.map((row) => P.groupTitle({ name: row.groupName, kind: row.kind, kindLabel: row.kindLabel })), ["Индивидуально: Азизов", "Математика 7 · индивидуально", "Физика 9"]);
  const old = profile.notCounted[0];   // a row of the real answer: no fields
  assert.deepEqual([old.kind, old.kindLabel], ["group", ""]);
  assert.equal(P.groupTitle({ name: old.groupName, kind: old.kind, kindLabel: old.kindLabel }), "Математика 7");
  const bare = P.normalizeProfile({ ...example(), not_counted: [{ ...example().not_counted[1], group_name: "Азизов" }] });
  assert.equal(P.groupTitle({ name: bare.notCounted[0].groupName, kind: bare.notCounted[0].kind, kindLabel: bare.notCounted[0].kindLabel }), "Азизов");   // no field - no break, no invented kind
});

test("Э-9: the old synonym of `lessons_in_pay` is nowhere in the screens, the readers, the tests, the helpers and the fixtures of «Моя зарплата»", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const root = path.join(__dirname, "..");
  const OLD = ["lessons", "counted"].join("_");
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx|cjs|js|json|md)$/.test(entry.name) && fs.readFileSync(full, "utf8").includes(OLD)) found.push(path.relative(root, full));
    }
  };
  for (const dir of ["src", "tests", "e2e"]) walk(path.join(root, dir));
  assert.deepEqual(found, []);   // the tests that say «it is not read» build the name, they do not spell it
});
