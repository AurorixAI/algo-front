// ALGO-95 (screens), the small pure rules: the reading of the answers of the contract 3а field by field, the money block (always a list), the refusal and its link, the write that did not answer.
const assert = require("node:assert/strict");
const test = require("node:test");
const { lib } = require("./helpers/money1-env.cjs");
const L = lib("lessons-start.ts");

const GET = { date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027", setText: "указал Валиев Р., 14.01", confirmed: true, canEdit: true, question: { cardText: "Вопрос?", askText: "Группа занималась до 15.01?", answerBy: null, suggested: "2027-01-11" } };

test("GET: every field is read by its name and type; the sentences are the server's, as they came", () => {
  const read = L.parseLessonsStart(GET);
  assert.deepEqual(read, { date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027", setText: "указал Валиев Р., 14.01", confirmed: true, canEdit: true, question: { cardText: "Вопрос?", askText: "Группа занималась до 15.01?", suggested: "2027-01-11" } });
  assert.equal(L.canAnswerQuestion(read), true);
});

test("GET: no schedule (date null), no line, a date of another shape, a body that is not an object - nothing is drawn", () => {
  for (const bad of [null, undefined, "x", 5, [], {}, { ...GET, date: null }, { ...GET, date: "15.01.2027" }, { ...GET, lineText: "" }, { ...GET, lineText: 7 }]) assert.equal(L.parseLessonsStart(bad), null, JSON.stringify(bad));
});

test("GET: a question without its sentence is no question; a flag that is not `true` is false (an absent right is NO right)", () => {
  assert.equal(L.parseLessonsStart({ ...GET, question: { ...GET.question, cardText: "" } }).question, null);
  assert.equal(L.parseLessonsStart({ ...GET, canEdit: "true" }).canEdit, false);
  assert.equal(L.parseLessonsStart({ ...GET, canEdit: undefined }).canEdit, false);
  assert.equal(L.parseLessonsStart({ ...GET, confirmed: 1 }).confirmed, false);
  assert.equal(L.parseLessonsStart({ ...GET, setText: "" }).setText, null);
});

test("a role without the right: askText / suggested are null - the window cannot be opened (the line says it without a button)", () => {
  const read = L.parseLessonsStart({ ...GET, canEdit: false, question: { cardText: "…укажет владелец", askText: null, suggested: null } });
  assert.equal(L.canAnswerQuestion(read), false);
  assert.equal(L.canAnswerQuestion(L.parseLessonsStart({ ...GET, canEdit: false })), false, "a question with the words but without the right");
  assert.equal(L.canAnswerQuestion(null), false);
});

const PUT = { dryRun: true, date: "2027-01-11", limitText: null, datesText: "Появятся уроки", money: [{ title: "Сумма за январь:", rows: [{ label: "Алиев Тимур", was: 431000, will: 492000 }], notes: [] }], issued: null, savedText: "Уроки считаются с 11.01" };
test("PUT: the day, the words and the money - always a list; one object is a list of one; null and an empty block say nothing", () => {
  const read = L.parseLessonsStartAnswer(PUT);
  assert.equal(read.date, "2027-01-11");
  assert.deepEqual(read.money, [{ title: "Сумма за январь:", rows: [{ label: "Алиев Тимур", was: 431000, will: 492000 }], notes: [] }]);
  assert.deepEqual(L.parseLessonsStartAnswer({ ...PUT, money: PUT.money[0] }).money, read.money, "an object is read as a list of one");
  assert.deepEqual(L.parseLessonsStartAnswer({ ...PUT, money: null }).money, []);
  assert.deepEqual(L.parseLessonsStartAnswer({ ...PUT, money: [] }).money, []);
  assert.deepEqual(L.parseLessonsStartAnswer({ ...PUT, money: [{ title: "x", rows: [], notes: [] }] }).money, [], "a block with nothing in it says nothing");
  assert.deepEqual(L.parseLessonsStartAnswer({ ...PUT, money: [{ title: "", rows: [], notes: ["У 12 учеников сумма не изменится: они платят с 18.01"] }] }).money, [{ title: "", rows: [], notes: ["У 12 учеников сумма не изменится: они платят с 18.01"] }]);
});

test("PUT: a money block that cannot be read makes the WHOLE answer unreadable (the screen never guesses what it says); so does a missing day", () => {
  for (const money of ["431 000", [{ rows: "x" }], [{ title: "t", rows: [{ label: "A", was: "431 000", will: 1 }], notes: [] }], [{ title: "t", rows: [{ label: "", was: 1, will: 2 }], notes: [] }], [{ title: "t", rows: [], notes: [5] }], [null], [{ title: "t", rows: [{ label: "A", was: NaN, will: 2 }], notes: [] }]]) {
    assert.equal(L.parseLessonsStartAnswer({ ...PUT, money }), null, JSON.stringify(money));
  }
  assert.equal(L.parseLessonsStartAnswer({ ...PUT, date: undefined }), null);
  assert.equal(L.parseLessonsStartAnswer(null), null);
  assert.equal(L.parseLessonsStartAnswer({ ...PUT, date: "11.01" }), null);
});

test("PUT: the sum is written without the word «сум» (non-breaking spaces), as the mock-up shows it", () => {
  assert.equal(L.lessonsStartSum(554000), "554\u00a0000");
  assert.equal(L.lessonsStartSum(1234567), "1\u00a0234\u00a0567");
});

test("refusal: the code, the sentence and a link of OUR site only", () => {
  const cause = { status: 409, message: "x", code: "LESSONS_START_SHEET", detail: { code: "LESSONS_START_SHEET", message: "Зарплата закрыта", link: { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" } } };
  assert.deepEqual(L.lessonsStartRefusalOf(cause), { code: "LESSONS_START_SHEET", message: "Зарплата закрыта", link: { text: "Открыть ведомость", href: "/owner/payroll?month=2027-01" } });
  for (const href of ["https://evil.example/", "//evil.example/", "javascript:alert(1)", "owner/payroll", "/a b"]) assert.equal(L.lessonsStartRefusalOf({ detail: { code: "C", message: "m", link: { text: "t", href } } }).link, null, href);
  assert.equal(L.lessonsStartRefusalOf({ detail: { code: "C", message: "m", link: null } }).link, null);
  assert.equal(L.lessonsStartRefusalOf({}, "ours").message, "ours");
});

test("a server without the route: 404 and 405 only", () => {
  assert.equal(L.isMissingRoute({ status: 404 }), true);
  assert.equal(L.isMissingRoute({ status: 405 }), true);
  for (const status of [0, 401, 403, 409, 500, 503]) assert.equal(L.isMissingRoute({ status }), false, String(status));
});

test("round 2: the reason of «Да» that is not earlier", () => {
  assert.equal(L.notEarlierWhy("2027-01-15"), "Укажите день раньше 15.01 или ответьте «Нет»");
});

test("round 2: did the write that did not answer land?  «Нет»: the start the same AND the question gone; the others: the day sent (or taken), never the start that was before", () => {
  const read = (date, question = null) => L.parseLessonsStart({ ...GET, date, question });
  const no = { days: ["2027-01-15"], expected: "2027-01-15", choice: "no" };
  assert.equal(L.lessonsStartLanded(read("2027-01-15"), no), true);
  assert.equal(L.lessonsStartLanded(read("2027-01-15", GET.question), no), false, "the question is still there: it was not written");
  assert.equal(L.lessonsStartLanded(read("2027-01-11"), no), false);
  assert.equal(L.lessonsStartLanded(null, no), false, "a read that failed proves nothing");
  const edit = { days: ["2027-01-09", "2027-01-11"], expected: "2027-01-15", choice: null };
  assert.equal(L.lessonsStartLanded(read("2027-01-11"), edit), true, "the day the server took for the typed one");
  assert.equal(L.lessonsStartLanded(read("2027-01-15"), edit), false, "the start that was before the write");
  assert.equal(L.lessonsStartLanded(read("2027-01-13"), { ...edit, choice: "yes" }), false, "another day: somebody else's change");
});

test("round 2: `answerBy` is not read any more (the contract dropped it)", () => {
  const read = L.parseLessonsStart({ ...GET, question: { ...GET.question, answerBy: "Валиев Р." } });
  assert.equal("answerBy" in read.question, false);
});
