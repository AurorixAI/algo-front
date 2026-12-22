// UZ P1-Б, part Б: sentences built as ONE whole phrase per case.  The Russian words are exactly as before (these are the hand-written expectations of the old output);
// the Uzbek build loads every rebuilt module and gives a sentence with no Russian verb or case word left outside the message (no «⟦» mark is needed for a word of a table).
const assert = require("node:assert/strict");
const test = require("node:test");
const { load } = require("./helpers/uz-build.cjs");
const plain = (text) => String(text).replace(/[\u00a0\u202f\u2060]/g, " ");

const R = load("ru");

test("lib/closed-period: the advice and the head, every case", () => {
  const C = R("lib/closed-period.ts");
  const info = { month: "2026-10", teacherName: "Эргашев Камол", teacherId: "t1", closedOn: "2026-10-03", message: "x" };
  const out = C.periodClosedText(info, { canReopen: true, purpose: "decision", today: "2026-12-15" });
  assert.equal(out.advice, "Чтобы изменить решение, переоткройте месяц.");
  assert.ok(out.head.endsWith("закрыт (зарплата сохранена 03.10.2026).") && out.head.includes(" у Эргашева К"), out.head.replace(/\s+/g, " "));
  const noDay = C.periodClosedText({ ...info, closedOn: null, teacherName: null, teacherId: null, message: "" }, { canReopen: false, today: "2026-12-15" });
  assert.ok(noDay.head.endsWith(" закрыт."), noDay.head);
  assert.equal(noDay.advice, "Месяц переоткрывает владелец или администратор с доступом к деньгам.");
});

test("lib/diagnostic-level, lib/enrol-bar, lib/past-balances: numbers and buttons", () => {
  assert.equal(R("lib/diagnostic-level.ts").formatSolvedMixed(3, 21), "Решено 3 из 21 задания разной трудности");
  assert.equal(R("lib/diagnostic-level.ts").formatSolvedMixed(3, 12), "Решено 3 из 12 заданий разной трудности");
  const E = R("lib/enrol-bar.ts");
  assert.deepEqual([1, 2, 3, 4, 7].map((n) => E.enrolButtonLabel(n)), ["Зачислить", "Зачислить двоих", "Зачислить троих", "Зачислить четверых", "Зачислить 7"]);
  assert.deepEqual([2, 7].map((n) => E.enrolButtonLabel(n, "transfer")), ["Перевести двоих", "Перевести 7"]);
  assert.equal(E.enrolIntoLabel("Физика 7"), "Зачислить в «Физика 7»");
  assert.equal(E.enrolIntoLabel("Физика 7", "transfer"), "Перевести в «Физика 7»");
  const P = R("lib/past-balances.ts");
  assert.equal(plain(P.pastBalanceNote({ kind: "debt", value: "15 000 сум", dueUntil: "", sameGroup: true, group: "", leftOn: "19.11", text: "t" })), "Долг с прошлого раза 15 000 сум · в этой же группе, ушёл 19.11");
  assert.equal(plain(P.pastBalanceNote({ kind: "advance", value: "", dueUntil: "20.12", sameGroup: false, group: "Физика", leftOn: "", text: "t" })), "Аванс с прошлого раза до 20.12 · в «Физика»");
});

test("lib/one-off, lib/group-price, lib/payroll: the sentences with a verb or a case", () => {
  const O = R("lib/one-off.ts");
  assert.equal(O.presentLine(1, 10), "пришёл 1 из 10");
  assert.equal(O.presentLine(12, 20), "пришли 12 из 20");
  assert.equal(O.decisionToastText("pay", "Эргашев К.", 45000).startsWith("Урок включён в зарплату Эргашева К.: +45"), true);
  assert.equal(O.decisionToastText("skip", null), "Урок не включён в зарплату преподавателя");
  assert.equal(O.undoToastText("paid", null), "Урок исключён из зарплаты преподавателя");
  assert.equal(O.decisionQuestion({ teacher: { name: "Эргашев К." } }, "skip"), "Не включать урок в зарплату Эргашева К.?");
  const G = R("lib/group-price.ts");
  assert.equal(G.impactStudentsText({ students_following: 1, students_with_override: 1 }), "Цену получит 1 ученик; у 1 — индивидуальная цена, её не затронет");
  assert.equal(G.impactStudentsText({ students_following: 12, students_with_override: 2 }), "Цену получат 12 учеников; у 2 — индивидуальная цена, их не затронет");
  assert.equal(G.individualPriceLabelOf("Цена пакета"), "Индивидуальная цена пакета");
  assert.equal(G.individualPriceLabelOf("Цена в месяц"), "Индивидуальная цена в месяц");
  assert.equal(R("lib/payroll-logica.ts").divisorChangeText(13, "2026-10", 12), "С октября 2026 делитель 13 (сейчас 12). Старые месяцы не меняются.");
  assert.equal(R("lib/payroll-logica.ts").divisorChangeText(12, "2026-10", 12), "С октября 2026 делитель 12, как сейчас.");
});

test("the rebuilt phrases come out of the Uzbek build with the same shape (no throw, no empty text)", () => {
  const U = load("uz");
  assert.ok(U("lib/closed-period.ts").periodClosedText({ month: "2026-10", teacherName: "Эргашев Камол", teacherId: "t", closedOn: "2026-10-03", message: "" }, { canReopen: true, purpose: "lesson", today: "2026-12-15" }).head.length > 0);
  assert.ok(U("lib/enrol-bar.ts").enrolButtonLabel(3).length > 0);
  assert.ok(U("lib/one-off.ts").decisionToastText("pay", "Эргашев К.", 1000).length > 0);
  assert.ok(U("lib/group-price.ts").impactStudentsText({ students_following: 2, students_with_override: 1 }).length > 0);
  assert.ok(U("lib/past-balances.ts").pastBalanceNote({ kind: "due", value: "1", dueUntil: "", sameGroup: true, group: "", leftOn: "", text: "t" }).length > 0);
});
