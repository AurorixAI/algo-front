// UX pack №26: the head of a column of the journal has at most TWO chips (the rest behind «ещё N»), and the menu of a column says in one grey line what each action does.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const root = path.join(__dirname, "..");
const { lib } = require("./helpers/money1-env.cjs");
const J = lib("journal-chips.ts");

const mark = (text, tone = "blue") => ({ text, tone });
const EMPTY = { action: [], state: [], kind: [], payment: [], teacherLabel: null, correctionLabel: null, backdatedLabel: null };
const plan = (over) => J.headerChipPlan({ ...EMPTY, ...over });
const shown = (p) => [...p.marks.map((m) => m.text), ...(p.teacher ? ["<teacher>"] : []), ...(p.correction ? ["<correction>"] : []), ...(p.backdated ? ["<backdated>"] : [])];

test("LESSON-TAILS Э8 (б): at most two chips, by the weight: the action → the state of the lesson → the exception of the pay (money, LESSON-TAILS ЭФ4) → the kind → who held it → «исправлен» → «задним числом»; the rest is counted and named", () => {
  const cases = [
    // [name, input, shown, hidden]
    ["the whole queue: only the first two survive", { action: [mark("Ждёт замены", "amber")], state: [mark("Урок отменён", "gray")], kind: [mark("Дополнительный")], teacherLabel: "Замена: Иванов И.", payment: [mark("не входит в зарплату", "gray")], correctionLabel: "исправлен", backdatedLabel: "Оформлен задним числом" },
      ["Ждёт замены", "Урок отменён"], ["не входит в зарплату", "Дополнительный", "Замена: Иванов И.", "исправлен", "Оформлен задним числом"]],
    ["the case of the snapshot M23P: an extra lesson with a substitute - the kind and who held it, NO «ещё 1»", { kind: [mark("Дополнительный")], teacherLabel: "Замена: Валиев Р." },
      ["Дополнительный", "<teacher>"], []],
    ["an action beats the kind", { action: [mark("решите после урока", "amber")], kind: [mark("Дополнительный")], teacherLabel: "Замена: Иванов И." }, ["решите после урока", "Дополнительный"], ["Замена: Иванов И."]],
    ["the state of the lesson beats the kind and who held it", { state: [mark("Урок перенесён на пн 09.11", "blue")], kind: [mark("Отработка за пн 03.11")], teacherLabel: "Замена: Иванов И." }, ["Урок перенесён на пн 09.11", "Отработка за пн 03.11"], ["Замена: Иванов И."]],
    ["ЭФ4: the exception of the pay beats the kind and who held it - «Дополнительный» + «Замена» + «не входит в зарплату»: the money and the kind are seen, «Замена: …» is behind «ещё 1»", { kind: [mark("Дополнительный")], teacherLabel: "Замена: Иванов И.", payment: [mark("не входит в зарплату", "gray")] }, ["не входит в зарплату", "Дополнительный"], ["Замена: Иванов И."]],
    ["ЭФ4: the state of the lesson still beats the money", { state: [mark("Урок перенесён на пн 09.11", "blue")], kind: [mark("Дополнительный")], payment: [mark("не входит в зарплату", "gray")] }, ["Урок перенесён на пн 09.11", "не входит в зарплату"], ["Дополнительный"]],
    ["ЭФ4: the money of a lesson held by a substitute and not extra: the money and who held it", { teacherLabel: "Замена: Иванов И.", payment: [mark("не входит в зарплату", "gray")] }, ["не входит в зарплату", "<teacher>"], []],
    ["the exception of the pay beats «исправлен» and «задним числом»", { payment: [mark("не входит в зарплату", "gray")], correctionLabel: "исправлен", backdatedLabel: "Оформлен задним числом" }, ["не входит в зарплату", "<correction>"], ["Оформлен задним числом"]],
    ["«исправлен» beats «задним числом»", { correctionLabel: "исправлен", backdatedLabel: "Оформлен задним числом" }, ["<correction>", "<backdated>"], []],
    ["nothing at all", {}, [], []],
    ["three marks of one weight: the first two", { kind: [mark("a"), mark("b"), mark("c")] }, ["a", "b"], ["c"]],
  ];
  for (const [name, input, expected, hidden] of cases) {
    const p = plan(input);
    assert.deepEqual(shown(p), expected, name);
    assert.deepEqual(p.hidden, hidden, `${name}: the hint «ещё N»`);
  }
});

test("LESSON-TAILS Э8 (а): the money of an extra lesson that IS in the salary (`money: paid`) is not a chip of the head and is not counted in «ещё N»; the exceptions stay; the decision is on the CODE, not on the words", () => {
  const lesson = (money, moneyLabel) => ({ purpose: "extra", purposeLabel: "Дополнительный", money, moneyLabel });
  const groups = (l, over = {}) => J.headerMarkGroups({ request: null, outcome: null, lesson: l, manager: true, ...over });
  const texts = (g) => Object.fromEntries(Object.entries(g).map(([key, list]) => [key, list.map((m) => m.text)]));
  assert.deepEqual(texts(groups(lesson("paid", "входит в зарплату"))), { action: [], state: [], kind: ["Дополнительный"], payment: [] });
  assert.deepEqual(texts(groups(lesson("paid", "включён в зарплату"))), { action: [], state: [], kind: ["Дополнительный"], payment: [] }, "the words of the teacher's variant");
  assert.deepEqual(texts(groups(lesson("paid", "любые другие слова сервера"))), { action: [], state: [], kind: ["Дополнительный"], payment: [] }, "the code decides, not the wording");
  assert.deepEqual(texts(groups(lesson("none", "не входит в зарплату"))), { action: [], state: [], kind: ["Дополнительный"], payment: ["не входит в зарплату"] });
  assert.deepEqual(texts(groups(lesson("wait", "ждёт решения"))), { action: ["ждёт решения"], state: [], kind: ["Дополнительный"], payment: [] });
  assert.deepEqual(texts(groups(lesson("wait", "решит владелец"))), { action: ["решит владелец"], state: [], kind: ["Дополнительный"], payment: [] }, "an administrator without the right reads «решит владелец»: still an action-weight exception");
  assert.deepEqual(texts(groups(lesson("wait", "решите после урока"))), { action: ["решите после урока"], state: [], kind: ["Дополнительный"], payment: [] });
  // a lesson without the money (a student, a teacher of another group): nothing to hide, nothing invented
  assert.deepEqual(texts(groups({ purpose: "extra", purposeLabel: "Дополнительный", money: null, moneyLabel: null })), { action: [], state: [], kind: ["Дополнительный"], payment: [] });
  // the request and the outcome come from the marks of the lesson: the request is an action, the outcome a state
  const pending = J.headerMarkGroups({ request: { id: "r1", status: "pending", reasonCode: "other" }, outcome: { kind: "cancelled" }, lesson: null, manager: true });
  assert.deepEqual([pending.action.map((m) => m.text), pending.state.map((m) => m.text)], [["Ждёт замены"], ["Урок отменён"]]);
  // the end of the line: the extra lesson of a substitute, in the real order of the head
  const head = J.headerChipPlan({ ...groups(lesson("paid", "входит в зарплату")), teacherLabel: "Замена: Валиев Р.", correctionLabel: null, backdatedLabel: null });
  assert.deepEqual([head.marks.map((m) => m.text), head.teacher, head.hidden], [["Дополнительный"], true, []]);
});

test("every item of the menu of a column that moves money has its grey line, in the words of the dictionary; the journal draws them and caps the head", () => {
  assert.deepEqual(Object.keys(J.COLUMN_ACTION_HINT).sort(), ["cancel_missed", "cancel_missed_no_choice", "correct", "decide_waiting", "reconcile", "return", "return_review", "return_review_plain", "undo_decision", "withdraw"]);
  for (const [key, text] of Object.entries(J.COLUMN_ACTION_HINT)) assert.ok((key === "cancel_missed_no_choice" || /[.]$/.test(text)) && !/Вычет|вычет|оплатит|разбор/.test(text), text);
  const journal = fs.readFileSync(path.join(root, "src/components/groups/group-attendance-journal.tsx"), "utf8");
  // LESSON-TAILS-2 Э2: the two lines of «Вернуть на отметку» are chosen by the kind of the cancellation (`returnReviewHint`), the journal does not name them
  for (const action of Object.keys(J.COLUMN_ACTION_HINT).filter((key) => !/^return_review/.test(key))) assert.match(journal, new RegExp(`COLUMN_ACTION_HINT\\.${action}\\b`), action);
  assert.match(journal, /returnReviewHint\(/);
  assert.match(journal, /const chipPlan = headerChipPlan\(/);
  assert.match(journal, /marks=\{chipPlan\.marks\}/);
  assert.match(journal, /headerMarkGroups\(/, "the head reads the marks by their weight");
});

test("LESSON-TAILS ЭФ5: `purposeMarks` says by WHICH FIELD every mark was made (`source`); the journal weighs the money by it and by the code `money`, never by the words - the same words in the kind are not money", () => {
  const O = lib("one-off.ts");
  const lesson = { purpose: "extra", purposeLabel: "не входит в зарплату", money: "none", moneyLabel: "не входит в зарплату", madeUpBy: { label: "Отработан → чт 06.11", lessonId: "l9", date: "2026-11-06" } };
  assert.deepEqual(O.purposeMarks(lesson).map((m) => [m.text, m.source]), [["не входит в зарплату", "purpose"], ["не входит в зарплату", "money"], ["Отработан → чт 06.11", "madeUp"]]);
  // equal words, different fields: the one made from the PURPOSE stays a kind, the one made from the money is the exception of the pay
  const groups = J.headerMarkGroups({ request: null, outcome: null, lesson, manager: true });
  assert.deepEqual([groups.kind.map((m) => m.source), groups.payment.map((m) => m.source)], [["purpose", "madeUp"], ["money"]]);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "src/lib/journal-chips.ts"), "utf8"), /mark\.text\s*===/, "no comparison of words");
});
