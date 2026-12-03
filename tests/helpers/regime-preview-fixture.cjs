// REGIME-PREVIEW: the answers of the server the window «Изменить способ оплаты?» is drawn from - the world of the approved mock (artifacts/design-regime-preview/): today is Wed 02.12.2026,
// «За месяц» -> «Общий месяц с 1-го числа».  The shape is `RegimeImpact` of auth-service (payments_schemas.py); the real answer of the server is in tests/fixtures/regime/preview-example.json.
const fs = require("node:fs");
const path = require("node:path");

// the names are COMPLETE and in the order of the server (it sorts them): alphabetical
const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "fixtures", "regime", name), "utf8"));

const MATH = ["Абдуллаев Бехруз", "Азизов Хожиакбар", "Джемилев Арслан", "Йулдашева Диера", "Пердешов Азамат"];
const PHYS = ["Каримова Севара", "Тошматов Ильёс", "Юсупова Нигора"];
const MATH2 = ["Ахмедов Тимур", "Рахимова Зарина"];

const without = (from, to, amount, next) => ({ from, to, amount, next_charge_on: next });
const first = (from, to, amount, part_text = "") => ({ from, to, amount, part_text });
const next = (from, amount, unit_text = "за общий месяц") => ({ from, amount, unit_text });
const row = (o) => ({ group_id: "g", group_name: "Группа", students: (o.student_names ?? []).length || 1, student_names: [], without: null, after_first: null, after_next: null, per_lesson_before: null, per_lesson_after: null, per_lesson_delta: null, per_lesson_percent: null, price_amount: null, unit_before: null, unit_after: null, package_from: null, ...o });
const special = (o) => ({ membership_id: `m-${o.student_name}`, group_name: "Математика 7", reason: "override_price", switch_on: "2026-12-11", switch_is_forecast: false, pause_until: null, without: null, after_first: null, after_next: null, per_lesson_before: null, per_lesson_after: null, per_lesson_delta: null, per_lesson_percent: null, price_amount: null, unit_before: null, unit_after: null, package_from: null, paid_until_before: null, paid_until_after: null, advance_after: null, lessons_paid_after: null, ...o });
const byReason = (list) => list.reduce((acc, x) => ({ ...acc, [x.reason]: (acc[x.reason] ?? 0) + 1 }), {});
const summary = (o = {}) => { const r = {
  students_affected: 0, unchanged_students: 0, already_on_new_students: 0, first_switch: null, latest_switch: null, all_pay_from: null, all_pay_day: null, partial_basis: "none", per_lesson_changes: false,
  computed_on: "2026-12-02", pending_package_students: 0, no_forecast_students: 0, replaces_today: null, cancel_today: false, empty_reason: null, text: "", sections: [], special: [], special_total: 0, special_truncated: false, ...o,
}; return { special_by_reason: byReason(r.special), ...r }; };

/** R2: 15 students, two days of the switch, four «not by the general rule». */
const MAIN = summary({
  students_affected: 15, first_switch: "2026-12-11", latest_switch: "2026-12-31", all_pay_from: "2027-01-01", all_pay_day: 1, partial_basis: "mixed",
  text: "Смена коснётся 15 учеников, 11.12–31.12. С 01.01.2027 все платят 1-го числа.",
  sections: [
    { switch_on: "2026-12-11", students: 9, rows: [
      row({ group_id: "g-m7", group_name: "Математика 7", students: 5, student_names: MATH, without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 485000, "9 уроков из 13"), after_next: next("2027-01-01", 700000) }),
      row({ group_id: "g-f9", group_name: "Физика 9", students: 3, student_names: PHYS, without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 450000, "9 уроков из 14"), after_next: next("2027-01-01", 700000) }),
      row({ group_id: "g-k", group_name: "Индивидуально: Каримов", students: 1, student_names: ["Каримов Бобур"], without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 474000, "21 день из 31"), after_next: next("2027-01-01", 700000) }),
    ] },
    { switch_on: "2026-12-25", students: 2, rows: [
      row({ group_id: "g-m7", group_name: "Математика 7", students: 2, student_names: MATH2, without: without("2026-12-25", "2027-01-24", 700000, "2027-01-25"), after_first: first("2026-12-25", "2026-12-31", 162000, "3 урока из 13"), after_next: next("2027-01-01", 700000) }),
    ] },
  ],
  special_total: 4,
  special: [
    special({ student_name: "Саидов Алишер", group_name: "Подготовка к школе", reason: "no_price" }),
    special({ student_name: "Ли Максим", reason: "pause", switch_on: "2026-12-31", without: without("2026-12-31", "2027-01-30", 700000, "2027-01-31"), after_first: first("2026-12-31", "2026-12-31", 0, "0 уроков из 13"), after_next: next("2027-01-01", 700000) }),
    special({ student_name: "Джалилова Мадина", reason: "prepaid", without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 485000, "9 уроков из 13"), after_next: next("2027-01-01", 700000), paid_until_before: "2027-03-10", paid_until_after: "2027-02-28", advance_after: 215000 }),
    special({ student_name: "Мусаев Амир", reason: "override_price", without: without("2026-12-11", "2027-01-10", 600000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 415000, "9 уроков из 13"), after_next: next("2027-01-01", 600000) }),
  ],
});

/** R3: общий месяц с 1-го -> с 15-го: the next period of the new way is the same sum, the dates differ. */
const TO_15 = summary({
  students_affected: 5, first_switch: "2027-01-01", latest_switch: "2027-01-01", all_pay_from: "2027-01-15", all_pay_day: 15, partial_basis: "lessons",
  text: "Смена коснётся 5 учеников, с 01.01. С 15.01.2027 все платят 15-го числа.",
  sections: [{ switch_on: "2027-01-01", students: 5, rows: [
    row({ group_id: "g-m7", group_name: "Математика 7", students: 5, student_names: MATH, without: without("2027-01-01", "2027-01-31", 700000, "2027-02-01"), after_first: first("2027-01-01", "2027-01-14", 323000, "6 уроков из 13"), after_next: next("2027-01-15", 700000, "за общий месяц с 15-го числа") }),
  ] }],
});

/** Case 14: the price of the group rises on 01.01 - the next period of the new way costs another sum, so the row says it. */
const PRICE_RISES = summary({
  ...TO_15, all_pay_from: "2027-01-01", all_pay_day: 1, first_switch: "2026-12-11", latest_switch: "2026-12-11", partial_basis: "lessons", text: "Смена коснётся 5 учеников, с 11.12. С 01.01.2027 все платят 1-го числа.",
  sections: [{ switch_on: "2026-12-11", students: 5, rows: [
    row({ group_id: "g-m7", group_name: "Математика 7", students: 5, student_names: MATH, without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 485000, "9 уроков из 13"), after_next: next("2027-01-01", 800000) }),
  ] }],
});

/** R4: the package of N - the lesson costs more (amber, only here); the words of the unit and the price are the server's (`unit_before`, `unit_after`, `price_amount`). */
const pack = (lessons, per_after, delta, percent) => summary({
  students_affected: 5, first_switch: "2026-12-11", latest_switch: "2026-12-11", per_lesson_changes: true, partial_basis: "none",
  text: "Смена коснётся 5 учеников, с 11.12.",
  sections: [{ switch_on: "2026-12-11", students: 5, rows: [
    row({ group_id: "g-m7", group_name: "Математика 7", students: 5, student_names: MATH, per_lesson_before: 53846, per_lesson_after: per_after, per_lesson_delta: delta, per_lesson_percent: percent, price_amount: 700000, unit_before: "месяц, 13 уроков", unit_after: `пакет, ${lessons} уроков`, package_from: "с первого урока после 10.12" }),
  ] }],
});
const PACK12 = pack(12, 58333, 4487, 8);
const PACK8 = pack(8, 87500, 33654, 63);
const PACK_CHEAPER = pack(14, 50000, -3846, -7);
/** a lesson whose price moves by less than a percent: the delta is written, the percent of 0 is not */
const PACK_TINY = pack(13, 53900, 54, 0);
/** two groups with DIFFERENT lesson prices: each has its own verdict over its own columns */
const PACK_TWO = summary({
  ...PACK12, students_affected: 7,
  sections: [{ switch_on: "2026-12-11", students: 7, rows: [
    row({ group_id: "g-m7", group_name: "Математика 7", students: 5, student_names: MATH, per_lesson_before: 53846, per_lesson_after: 58333, per_lesson_delta: 4487, per_lesson_percent: 8, price_amount: 700000, unit_before: "месяц, 13 уроков", unit_after: "пакет, 12 уроков", package_from: "с первого урока после 10.12" }),
    row({ group_id: "g-f9", group_name: "Физика 9", students: 2, student_names: ["Каримова Севара", "Юсупова Нигора"], per_lesson_before: 50000, per_lesson_after: 46667, per_lesson_delta: -3333, per_lesson_percent: -7, price_amount: 700000, unit_before: "месяц, 14 уроков", unit_after: "пакет, 15 уроков", package_from: "с первого урока после 10.12" }),
  ] }],
});
/** R4b: everybody has a package in progress: groups with the same facts are ONE line; a forecast day, no day. */
const PENDING_FACTS = { per_lesson_before: 53846, per_lesson_after: 58333, per_lesson_delta: 4487, per_lesson_percent: 8, price_amount: 700000, unit_before: "месяц, 13 уроков", unit_after: "пакет, 12 уроков" };
const ALL_PACKAGES = summary({
  students_affected: 6, pending_package_students: 6, no_forecast_students: 1, per_lesson_changes: true, text: "У всех учеников идёт пакет — новый способ начнётся, когда он закончится", empty_reason: "all_packages_running",
  special_total: 6,
  special: [
    special({ student_name: "Абдуллаев Бехруз", reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, ...PENDING_FACTS }),
    special({ student_name: "Азизов Хожиакбар", reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, ...PENDING_FACTS }),
    special({ student_name: "Джемилев Арслан", reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, ...PENDING_FACTS }),
    special({ student_name: "Каримова Севара", group_name: "Физика 9", reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, ...PENDING_FACTS, per_lesson_after: 50000, per_lesson_delta: -3846, per_lesson_percent: -7 }),
    special({ student_name: "Пердешов Азамат", reason: "package_running", switch_on: null, ...PENDING_FACTS }),
    special({ student_name: "Тошматов Ильёс", group_name: "Физика 9", reason: "package_running", switch_on: null, ...PENDING_FACTS, per_lesson_after: 50000, per_lesson_delta: -3846, per_lesson_percent: -7 }),
  ],
});
/** R5: the way saved today is returned: nobody starts anything (the real answer of the server). */
const PACKAGE_RUNNING_CALENDAR = read("preview-example-package-running-calendar.json");
const CANCEL = read("preview-example-cancel.json");
/** R5 with a list: a student who came today - the period begun today is recounted */
const CANCEL_JOINED = summary({
  cancel_today: true, empty_reason: null, students_affected: 1, text: "Смена коснётся 1 ученика, с 02.12.",
  special_total: 1,
  special: [special({ student_name: "Новиков Тимур", group_name: "Математика 7", reason: "joined_today", switch_on: "2026-12-02", without: without("2026-12-02", "2026-12-31", 700000, "2027-01-01"), after_first: first("2026-12-02", "2026-12-31", 560000, "") })],
});
/** R6: the new way already acts for six students (their rows come in the general order; the note counts them). */
const ALREADY = summary({ ...TO_15, already_on_new_students: 6, text: "Смена коснётся 5 учеников, с 01.01. С 15.01.2027 все платят 15-го числа." });
const REPLACES = summary({ ...MAIN, replaces_today: "общий месяц с 15-го числа" });
const UNCHANGED = summary({ ...TO_15, unchanged_students: 3 });
const NOBODY = summary({ empty_reason: "nobody_changes", text: "Способ оплаты не изменит деньги ни у одного ученика", unchanged_students: 4 });
const EMPTY_CENTRE = summary({ empty_reason: "empty_centre", text: "В центре ещё нет учеников и оплат — способ оплаты действует с начала учёта" });
/** A student who came after the first saving of today: the period begun today is recounted. */
const JOINED_TODAY = summary({
  students_affected: 1, first_switch: "2026-12-02", latest_switch: "2026-12-02", partial_basis: "lessons", replaces_today: "общий месяц с 15-го числа", text: "Смена коснётся 1 ученика, с 02.12.",
  special_total: 1,
  special: [special({ student_name: "Новиков Тимур", reason: "joined_today", switch_on: "2026-12-02", without: without("2026-12-02", "2026-12-31", 560000, "2027-01-01"), after_first: first("2026-12-02", "2026-12-31", 700000, ""), after_next: next("2027-01-01", 700000) })],
});

/** R7: 420 students - 4 groups on the first day, 21 groups on another (the 12 biggest are drawn), 37 special students under four reasons. */
function big() {
  const names = (n, tag) => Array.from({ length: n }, (_, i) => `${tag}${String(i + 1).padStart(3, "0")} Ученик`);
  const rows11 = [["Английский 5", 140, 500000, 300000, "6 уроков из 10"], ["Химия 8", 120, 600000, 400000, "6 уроков из 9"], ["Математика 7", 48, 700000, 485000, "9 уроков из 13"], ["Физика 9", 36, 700000, 450000, "9 уроков из 14"]];
  const rows18 = [...Array.from({ length: 15 }, (_, i) => [`Группа ${String.fromCharCode(1040 + i)}`, 15 - i % 4, 700000, 300000, "6 уроков из 14"]), ["Группа Ящерицы", 1, 700000, 0, "0 уроков из 14"]];
  const mk = (list, from, to, nextCharge) => list.map(([group_name, n, was, now, part], i) => row({ group_id: `g-${group_name}-${i}`, group_name, students: n, student_names: names(n, group_name.slice(0, 2)), without: without(from, to, was, nextCharge), after_first: first(from, "2026-12-31", now, part), after_next: next("2027-01-01", was) }));
  const sp = (reason, n) => Array.from({ length: n }, (_, i) => special({ student_name: `${reason.slice(0, 3)}${String(i + 1).padStart(2, "0")} Особый`, reason, group_name: i % 2 ? "Физика 9" : "Математика 7", without: without("2026-12-11", "2027-01-10", 700000, "2027-01-11"), after_first: first("2026-12-11", "2026-12-31", 485000, "9 уроков из 13"), after_next: next("2027-01-01", 700000), paid_until_before: "2027-03-10", paid_until_after: "2027-02-28", advance_after: 215000 }));
  const rows18Total = rows18.reduce((a, r) => a + r[1], 0);
  return summary({
    students_affected: 420, first_switch: "2026-12-11", latest_switch: "2026-12-18", all_pay_from: "2027-01-01", all_pay_day: 1, partial_basis: "lessons", text: "Смена коснётся 420 учеников, 11.12–18.12. С 01.01.2027 все платят 1-го числа.",
    sections: [{ switch_on: "2026-12-11", students: 344, rows: mk(rows11, "2026-12-11", "2027-01-10", "2027-01-11") }, { switch_on: "2026-12-18", students: rows18Total, rows: mk(rows18, "2026-12-18", "2027-01-17", "2027-01-18") }],
    special_total: 37, special: [...sp("prepaid", 12), ...sp("override_price", 11), ...sp("pause", 8), ...sp("no_price", 6)],
  });
}

/** The journal (the answer of GET /org/settings/payments/history): the real record of a change, the real record of a return and an old one in the old shape. */
const journal = () => ({ items: [
  read("journal-example.json"),
  read("journal-example-cancel.json"),
  { id: "old-1", at: "2026-11-06T05:15:00", actor_id: "u", actor_name: "Owner Иван", action: "billing_regime_changed", text: "Изменён способ оплаты: способ «Свой месяц у каждого ученика» → «Пакет уроков». Перейдут на новый способ 2 ученика.", details: { items: [{ text: "Каримова Алия: оплачено до 30.11 → 31.10" }], items_total: 1, students_affected: 2 } },
] });

/** fix3: the real answers of the server (the day of the switch is the day of the saving): a package paid but not begun, the unmarked lessons, the return with rows. */
const FIX3 = read("preview-example-fix3.json");
const CANCEL3 = read("preview-example-cancel-fix3.json");
const journalCancel3 = () => read("journal-example-cancel-fix3.json");
/** the record of a change in the journal whose answer has a running package (Б4): the same rows as the window */
const journalPending = () => ({ ...read("journal-example.json"), id: "pending-1", details: { ...ALL_PACKAGES, kind: "change", after: { period_mode: "calendar", billing_anchor: "fixed_day", billing_day: 1, lessons_per_payment: 12 } } });

module.exports = { FIX3, CANCEL3, journalCancel3, journalPending, MAIN, TO_15, PRICE_RISES, PACK12, PACK8, PACK_CHEAPER, PACK_TINY, PACK_TWO, ALL_PACKAGES, PACKAGE_RUNNING_CALENDAR, CANCEL, CANCEL_JOINED, ALREADY, REPLACES, UNCHANGED, NOBODY, EMPTY_CENTRE, JOINED_TODAY, big, journal, read, MATH };
