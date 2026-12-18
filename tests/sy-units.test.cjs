// MONEY-ISSUED S-Y, the pure parts: the block with the split «сейчас / позже», the block of a shape the screen cannot read (Y1), the three lines of the window «Вернуть деньги» of a student on a pause (Y5), the refusal
// `CENTRE_CANCELLED_AHEAD` (Y4), the «nothing written» refusal of the fuse by the FIELD (56.5).  Every number is a number of the server (`tests/test_money_issued_d2b_pg.py`, `…_kept_pg.py`); the screen adds nothing up.
const assert = require("node:assert/strict");
const test = require("node:test");
require("./helpers/money1-env.cjs");
const D = require("../src/lib/issued-debt");
const K = require("../src/lib/refund-kept");
const A = require("../src/lib/cancelled-ahead");
const C = require("../src/lib/import-check");
const { block, ONE, NB, sum } = require("./helpers/sy-fixtures.cjs");

test("Y1: the block of the server keeps the split `now` / `later` / `laterFrom` per row and per block, and the sentence of the row `periodText`; the screen sums nothing", () => {
  const one = D.issuedOf(block({ rows: [{ name: "Аля", debt: 144000, now: 0, later: 144000, laterFrom: "2026-11-21" }] }));
  assert.equal(one.title, `Появится долг ${sum(144000)}: деньги уже возвращены (возврат 12.11). Сейчас — ${sum(0)}, с 21.11, когда кончится пауза, — ${sum(144000)}`);
  assert.deepEqual([one.now, one.later, one.laterFrom], [0, 144000, "2026-11-21"]);
  assert.deepEqual([one.lines[0].now, one.lines[0].later, one.lines[0].laterFrom, one.lines[0].periodText], [0, 144000, "2026-11-21", null], "one day: the title carries it, the row has no sentence of its own");
  const two = D.issuedOf(block({ rows: [{ name: "Аля", debt: 100000, now: 0, later: 100000, laterFrom: "2026-11-21" }, { name: "Боря", debt: 100000, now: 0, later: 100000, laterFrom: "2026-11-23" }] }));
  assert.equal(two.laterFrom, null, "the days differ: no common day in the block");
  assert.equal(two.lines[0].periodText, `Сейчас — ${sum(0)}, с 21.11, когда кончится пауза, — ${sum(100000)}`);
  assert.equal(two.lines[1].periodText, `Сейчас — ${sum(0)}, с 23.11, когда кончится пауза, — ${sum(100000)}`);
  // an older answer (an open tab from before the release) has none of the new fields: the block is read as before
  const old = D.issuedOf({ title: "Появится долг 50 000 сум", lines: [{ membershipId: "m1", name: "Аля", debt: 50000 }], debts: [{ membershipId: "m1", debt: 50000 }], total: 50000 });
  assert.deepEqual([old.now, old.later, old.laterFrom, old.lines[0].periodText], [null, null, null, null]);
});

test("Y1: an `issued` that CAME but cannot be read (no name, no sum, a broken list) is NOT «no block»: `issuedUnreadable` says so; a block with nothing to confirm (total 0) and no block are not unreadable", () => {
  const good = ONE();
  assert.equal(D.issuedUnreadable(good), false);
  assert.equal(D.issuedUnreadable(null), false);
  assert.equal(D.issuedUnreadable(undefined), false);
  const noName = { ...good, lines: [{ ...good.lines[0], name: "" }] };
  assert.equal(D.issuedOf(noName), null);
  assert.equal(D.issuedUnreadable(noName), true, "no name: the person cannot see whose debt it is");
  const noSum = { ...good, lines: [{ ...good.lines[0], debt: undefined }] };
  assert.equal(D.issuedUnreadable(noSum), true);
  assert.equal(D.issuedUnreadable({ ...good, total: "много" }), true);
  assert.equal(D.issuedUnreadable({ ...good, lines: "x" }), true);
  assert.equal(D.issuedUnreadable("долг"), true);
  assert.equal(D.issuedUnreadable({ ...good, total: 0, lines: [], debts: [] }), false, "nothing to confirm");
  assert.equal(D.issuedUnreadableOfAnswer({ issued: noName }), true);
  assert.equal(D.issuedUnreadableOfAnswer({}), false);
  assert.equal(D.ISSUED_UNREADABLE_TEXT, "Не удалось показать расчёт. Обновите страницу и повторите");
});

const row = (over) => ({ account: 444000, refundable: 177000, kept: 267000, kept_lessons: 3, kept_from: "2026-11-23", kept_to: "2026-11-30", ...over });
test("Y5: the three lines of the window «Вернуть деньги» - five kinds (the usual, zero, no schedule, an advance for the next month, outside a pause), the numbers of the server in words", () => {
  const usual = K.keptLinesOf(row(), 177000);
  assert.equal(usual.account, `На счёте ученика — ${sum(444000)}`);
  assert.equal(usual.kept.replace(/\u2060/g, ""), `Останется на 3 урока после паузы, 23.11–30.11 — ${sum(267000)}. Ученик на них ещё придёт.`);
  assert.deepEqual([usual.refundableLabel, usual.refundable, usual.zeroNote], ["Можно вернуть —", 177000, null]);
  const zero = K.keptLinesOf(row({ refundable: 0, kept: 444000, kept_lessons: 5, kept_from: "2026-11-16" }), 0);
  assert.equal(zero.kept.replace(/\u2060/g, ""), `Останется на 5 уроков после паузы, 16.11–30.11 — ${sum(444000)}. Ученик на них ещё придёт.`);
  assert.equal(zero.zeroNote, "Если ученик уйдёт из группы, вернётся вся сумма.");
  const none = K.keptLinesOf(row({ account: 444000, kept: 267000, kept_lessons: null, kept_from: "2026-11-21", kept_to: null }), 177000);
  assert.equal(none.kept, `Останется на период с 21.11 — ${sum(267000)}.`, "no schedule: only the day the period begins");
  const next = K.keptLinesOf(row({ account: 1244000, refundable: 977000 }), 977000);
  assert.equal(next.account, `На счёте ученика — ${sum(1244000)}`);
  assert.equal(next.kept.replace(/\u2060/g, ""), `Останется на 3 урока после паузы, 23.11–30.11 — ${sum(267000)}. Ученик на них ещё придёт.`, "the formula holds with a month paid ahead: 444 000 + 800 000, 267 000 stay, 977 000 may go");
  assert.equal(K.keptLinesOf(row({ kept: 0, kept_lessons: null, kept_from: null, kept_to: null }), 444000), null, "outside a pause: no lines, the window is as before");
  assert.equal(K.keptLinesOf({ account: 444000 }, 444000), null, "an answer of the old server has none of the fields");
  assert.equal(K.keptLinesOf(row({ kept_lessons: 1, kept_to: "2026-11-23" }), 177000).kept, `Останется на 1 урок после паузы, 23.11 — ${sum(267000)}. Ученик на них ещё придёт.`, "one lesson: one date");
});

test("Y5: the lines are the numbers of the server AS THEY CAME - nothing is counted by the screen (numbers that do not fit the formula stay as they are)", () => {
  const odd = K.keptLinesOf(row({ account: 500000, kept: 300000, refundable: 150000 }), 150000);
  assert.equal(odd.account, `На счёте ученика — ${sum(500000)}`);
  assert.match(odd.kept, new RegExp(`— 300${NB}000${NB}сум\\.`));
  assert.equal(odd.refundable, 150000, "not account - kept (200 000)");
});

test("Y4: the refusal CENTRE_CANCELLED_AHEAD - the words of the server and the day it allows (`detail.allowedFrom`); another refusal is none of this", () => {
  const failure = Object.assign(new Error("Урок 25.11 отменён по вине центра, и за него снята оплата. Выберите дату с 26.11 или сначала верните урок"), { status: 409, code: "CENTRE_CANCELLED_AHEAD", detail: { code: "CENTRE_CANCELLED_AHEAD", message: "x", allowedFrom: "2026-11-26" } });
  assert.deepEqual(A.cancelledAheadOf(failure), { message: failure.message, allowedFrom: "2026-11-26" });
  const make = (code, detail) => Object.assign(new Error(failure.message), { status: 409, code, detail });
  assert.deepEqual(A.cancelledAheadOf(make("CENTRE_CANCELLED_AHEAD", { code: "CENTRE_CANCELLED_AHEAD" })), { message: failure.message, allowedFrom: null }, "an answer without the day: the words only");
  assert.equal(A.cancelledAheadOf(make("TEACHER_BUSY", {})), null);
  assert.equal(A.cancelledAheadOf(null), null);
});

test("56.5: «nothing written» is read from the FIELD `nothing_written` of the refusal of the fuse, not from its sentence", () => {
  const fuse = { status: 503, code: "server_busy", nothingWritten: true, message: "Сервер занят, повторите через несколько секунд" };
  assert.equal(C.isNothingWrittenRefusal(fuse), true);
  assert.equal(C.isNothingWrittenRefusal({ ...fuse, message: "Другие слова сервера" }), true, "the words may change: the field decides");
  assert.equal(C.isNothingWrittenRefusal({ ...fuse, nothingWritten: undefined }), false, "the same words without the field are the pool: the write may have been saved");
  assert.equal(C.isNothingWrittenRefusal({ ...fuse, status: 500 }), false);
  assert.equal(C.isNothingWrittenRefusal({ ...fuse, code: "other" }), false);
  assert.equal(C.isNothingWrittenRefusal(null), false);
});

test("56.5: the field `nothing_written` of the body reaches the error of the api (one reader of the body)", () => {
  const { parseErrorBody } = require("../src/lib/error-body");
  assert.equal(parseErrorBody({ detail: "Сервер занят", code: "server_busy", nothing_written: true }).nothingWritten, true);
  assert.equal(parseErrorBody({ detail: "Сервер занят", code: "server_busy" }).nothingWritten, undefined);
  assert.equal(parseErrorBody({ detail: "Сервер занят", code: "server_busy", nothing_written: "yes" }).nothingWritten, undefined, "only the true of the server");
});

test("Y3: the three words of a probe of the new places are the spec's", () => {
  const { PROBE_FAILED_TEXT, EFFECTS_RETRY_LABEL } = require("../src/lib/money-effects");
  assert.equal(PROBE_FAILED_TEXT, "Не удалось проверить расчёт");
  assert.equal(EFFECTS_RETRY_LABEL, "Повторить");
  assert.equal(`${NB}`.length, 1);
});

test("S-Y2: a range of dates is held to its dash by word joiners, the words stay the same (the text without them is the server's)", () => {
  const { holdDateRanges } = require("../src/lib/business-time");
  const held = holdDateRanges("Останется на 3 урока, 23.11–30.11 — 267 000 сум; с 21.11; 01.12.2026–10.12");
  assert.equal(held.replace(/\u2060/g, ""), "Останется на 3 урока, 23.11–30.11 — 267 000 сум; с 21.11; 01.12.2026–10.12", "no word added or lost");
  assert.ok(held.includes("23.11\u2060–\u206030.11") && held.includes("01.12.2026\u2060–\u206010.12"));
  assert.equal(holdDateRanges("с 21.11"), "с 21.11");
  assert.equal(holdDateRanges(null), null);
  assert.ok(K.keptLinesOf({ account: 444000, kept: 267000, kept_lessons: 3, kept_from: "2026-11-23", kept_to: "2026-11-30" }, 177000).kept.includes("23.11\u2060–\u206030.11"), "the line of the window «Вернуть деньги»");
});
