// TEACHER-PAYROLL step 1 (screens): the answers of the server for «Моя зарплата» of a teacher.  `tests/fixtures/myPayroll/profile-example.json` is the REAL answer of the server (the world of the mock: November 2026,
// Камол Эргашев, copied byte for byte from artifacts/money1-stage/.cache/teacher-payroll/b-profile-example.json); every other profile is that file with a stated change (the VARIANTS below), the way the server
// gives it in that case.  The LIST of months is built by hand from the model of the server (`MyMonth`, auth-service-tp my_payroll_router.py) - there is no recorded answer of it yet.
// The world day of the screen tests of this package is 02.12.2026 (the mock frames P1 / P5 stand on it): the current month is December, November has just ended without a saved sheet.
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "myPayroll", name), "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));
const TODAY = "2026-12-02";
const plain = (text) => String(text ?? "").replace(/[\s  ]+/g, " ").trim();

const example = () => read("profile-example.json");

/** A lesson of a group by its date (the example's own object, changed in place on a clone). */
const lessonOf = (profile, group, date) => profile.groups[group].lessons.find((lesson) => lesson.date === date);

const PAID_TAIL = ", и кроме уроков, которые ученик ещё не оплатил.";

const variants = {
  /** The real answer: November, going (as the server gave it on the day of the mock). */
  example,
  /** Phone mock P4: a saved month with payouts; the salary stays the example's 1 175 000, 1 050 000 are paid (300 000 + 750 000), 125 000 are left. */
  saved: () => Object.assign(example(), {
    state: "saved", preliminary: false, text: null, note: null, paid: 1050000, balance: 125000, advance_taken: 0, not_counted: null, not_counted_count: 0,
    payouts: [{ date: "2026-11-03", amount: 750000, method: "bank_transfer" }, { date: "2026-10-15", amount: 300000, method: "cash" }],
  }),
  /** A saved month with an advance of the earlier months taken off: 1 175 000 - 100 000 - 1 050 000 = 25 000 (LESSONS 113). */
  savedAdvance: () => Object.assign(variants.saved(), { advance_taken: 100000, balance: 25000 }),
  /** Paid forward: 1 175 000 - 1 300 000 = -125 000. */
  savedForward: () => Object.assign(variants.saved(), { paid: 1300000, balance: -125000, payouts: [{ date: "2026-11-03", amount: 1300000, method: "card" }] }),
  /** A saved month whose sheet has no payouts and no balance yet (the server gives `null`). */
  savedNoPay: () => Object.assign(variants.saved(), { paid: null, balance: null, payouts: [] }),
  /** The month ended and was not saved: the server's `note` starts with the state's words (spec С4). */
  endedUnsaved: () => Object.assign(example(), {
    state: "ended_unsaved", text: "Зарплата за месяц ещё не сохранена", summary_line: "Зарплата за месяц ещё не сохранена",
    note: "Зарплата за месяц ещё не сохранена. Сумма может измениться: 1 урок без отметки, 1 отменённый урок ждёт подтверждения центра, 1 пропуск ждёт решения.",
  }),
  /** The month goes on, ONE group (a single individual group, one lesson today): open at once, no block «Не вошли». */
  goingOne: () => ({
    ...example(), month: "2026-12", title: "Декабрь 2026", state: "going", total: 25000, lessons_held: 1, lessons_in_pay: 1, not_counted_count: 0, note: null, not_counted: [], payouts: [],
    groups: [{ ...clone(example().groups[1]), lessons_count: 1, attended: 1, roster: 1, total: 25000, lessons: [{ date: "2026-12-02", start: "16:00", end: "17:00", lesson_id: "lesson-wed", one_off: false, present: 1, roster: 1, counted: 1, extra: [], amount: 25000 }] }],
  }),
  /**
   * The centre pays «по оплаченным» (mock P3): at 06.11 8 were there, one absent with no reason (counted) and one who was there did not pay (not counted): 8 + 1 - 1 = 8 in the calculation, 150 000; Математика 7 = 956 250;
   * the month = 1 156 250.  (The mock draws only «1 не оплачен» there; the server's rule of the lesson is present + extra = counted.)
   */
  paidBasis: () => {
    const profile = example();
    profile.pay_basis = "paid";
    profile.rule_text = profile.rule_text.replace(/\.$/, PAID_TAIL);
    Object.assign(lessonOf(profile, 0, "2026-11-06"), { present: 8, roster: 9, counted: 8, extra: [{ kind: "unexcused", count: 1 }, { kind: "unpaid", count: 1 }], amount: 150000 });
    profile.groups[0].total = 956250;
    profile.total = 1156250;
    return profile;
  },
  /** Different prices in one group (mock P2р): 3 students pay 15 000, 6 pay 18 750; a lesson with all 9 = 157 500, with 8 = 138 750; Математика 7 = 907 500; the month = 1 107 500. */
  unitRange: () => {
    const profile = example();
    const amounts = { "2026-11-04": 157500, "2026-11-06": 157500, "2026-11-09": 138750, "2026-11-11": 157500, "2026-11-13": 157500, "2026-11-18": 138750 };
    for (const [date, amount] of Object.entries(amounts)) lessonOf(profile, 0, date).amount = amount;
    profile.groups[0].unit = { label: "За ученика на уроке", min: 15000, max: 18750 };
    profile.groups[0].total = 907500;
    profile.total = 1107500;
    return profile;
  },
  /** A month with no lessons at all. */
  noLessons: () => Object.assign(example(), { total: 0, lessons_held: 0, lessons_in_pay: 0, not_counted_count: 0, note: null, groups: [], not_counted: [], payouts: [] }),
  /** The owner has not set a rate: no sum, the server's words. */
  noRate: () => Object.assign(example(), { total: null, no_total_reason: "no_rate", lessons_in_pay: null, not_counted_count: 0, note: null, groups: [], not_counted: null, payouts: [], text: "Сумма появится, когда владелец задаст ставку", summary_line: "Сумма появится, когда владелец задаст ставку", preliminary: true }),
  /** The centre did not account yet. */
  beforeAccounting: () => Object.assign(example(), { month: "2026-09", title: "Сентябрь 2026", state: "before_accounting", preliminary: false, text: "Учёт в центре ещё не вёлся", summary_line: "Учёт в центре ещё не вёлся", total: null, lessons_held: 0, lessons_in_pay: null, not_counted_count: 0, note: null, groups: [], not_counted: null, payouts: [] }),
  /** An old month: the block «Не вошли» is not built (`not_counted: null`). */
  notCountedNull: () => Object.assign(example(), { not_counted: null, not_counted_count: 0 }),
  /** The window of the mark is closed (mock P2: 12 days have passed): no link, the server says who marks.  In the REAL answer the window is open (`can_mark: true`, `next_text: null`) - that is the mock P2о. */
  windowClosed: () => { const profile = example(); Object.assign(profile.not_counted.find((item) => item.reason_code === "unmarked"), { can_mark: false, next_text: "отметку ставит администратор" }); return profile; },
  /** The server knows a reason the screen does not: the code is not shown, the screen does not break. */
  unknownExtra: () => { const profile = example(); lessonOf(profile, 0, "2026-11-06").extra.push({ kind: "a_future_reason", count: 2 }); return profile; },
  /** The month ended and was not saved, the sum is not counted: the server's words, no numbers (the reason `not_saved`). */
  notSaved: () => Object.assign(example(), { state: "ended_unsaved", total: null, no_total_reason: "not_saved", lessons_in_pay: null, not_counted_count: 0, note: null, groups: [], not_counted: null, payouts: [], text: "Зарплата за месяц ещё не сохранена", summary_line: "Зарплата за месяц ещё не сохранена" }),
  /**
   * `kind` / `kind_label` in `not_counted[]` (the server's С-1): two rows of «Не вошли» of an individual group - one says its kind («Азизов» -> «Индивидуально: Азизов»), one has the kind inside its own name
   * («Математика 7 · индивидуально» is told as it is).  The rows of the real example have no such fields (the answer before С-1): their names are as they are.
   */
  withKinds: () => {
    const profile = example();
    const row = (date, name, kind, kindLabel) => ({ date, start: "16:00", end: "17:00", lesson_id: `lesson-${date}`, group_id: `group-${date}`, group_name: name, ...(kind ? { kind, kind_label: kindLabel } : {}), reason_code: "unmarked", reason_text: "Без отметки", next_text: null, can_mark: false });
    profile.not_counted.push(row("2026-11-26", "Азизов", "individual", "Индивидуально"), row("2026-11-27", "Математика 7 · индивидуально", "individual", "Индивидуально"), row("2026-11-30", "Физика 9", "group", "Группа"));
    profile.not_counted_count = profile.not_counted.length;
    return profile;
  },
  /** A frozen line with no price of the lesson. */
  nullAmount: () => { const profile = example(); lessonOf(profile, 0, "2026-11-18").amount = null; return profile; },
};

const monthLine = (extra) => ({
  month: "2026-11", month_label: "Ноябрь 2026", pay_basis: "held", pay_basis_words: "за все проведённые уроки", state: "ended_unsaved", preliminary: true, lessons_held: 11, lessons_in_pay: 11,
  total: 1175000, no_total_reason: null, paid: 0, balance: null, carry_in: 0, text: "Зарплата за месяц ещё не сохранена", summary_line: "Зарплата за месяц ещё не сохранена", updated_at: null, ...extra,
});

/** The list of mock P1: December goes on (25 000, one lesson), November ended unsaved, October is saved and paid. */
const months = () => ({
  items: [
    monthLine({ month: "2026-12", month_label: "Декабрь 2026", state: "going", lessons_held: 1, lessons_in_pay: 1, total: 25000, text: "Предварительно: сумма может измениться до сохранения зарплаты" }),
    monthLine({}),
    monthLine({ month: "2026-10", month_label: "Октябрь 2026", state: "saved", preliminary: false, lessons_held: 12, lessons_in_pay: 12, total: 1050000, paid: 1050000, balance: 0, text: "Выплачено полностью" }),
  ],
});

/**
 * The stand of the server: `state.months` (the list, default `months()`), `state.profiles` (`{ "2026-11": answer }`), `state.fail` (a function `(path, call number) -> true` makes the route answer 500),
 * `state.monthsFail`; every call is counted in `state.count[path]`.  Anything else is not answered.
 */
function myPayrollServer(state = {}) {
  state.count = state.count || {};
  return (request) => {
    const path = request.path;
    if (path !== "/auth/org/me/payroll/months" && path !== "/auth/org/me/payroll/profile") return null;
    state.count[path] = (state.count[path] || 0) + 1;
    if (state.fail && state.fail(path, state.count[path], request)) return { status: 500, json: { detail: { message: "Сервис не отвечает" } } };
    if (path === "/auth/org/me/payroll/months") return { json: state.months ?? months() };
    const month = new URLSearchParams(request.query).get("month");
    const answer = (state.profiles || {})[month];
    if (typeof answer === "function") return answer(request, state.count[path]);
    return answer ? { json: answer } : { status: 422, json: { detail: { code: "MONTH_INVALID", message: "Этот месяц ещё не наступил" } } };
  };
}

module.exports = { TODAY, clone, example, variants, months, monthLine, myPayrollServer, plain, lessonOf };
