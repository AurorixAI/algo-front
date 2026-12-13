// READY-1 ALGO-79 step Э (R1C_PAYMENTS_SPEC 10.2, 10.4): the small rules of the screen «Оплаты» without a browser - the tab counts that come with the list, THREE quiet repeats after a busy 503, the
// summary store (a refusal twice keeps the older numbers; `fresh` reaches the request) and its poll through `createGuardedPoll`.  The network of the whole screen is in dom-r1c-payments-net.test.cjs.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, filename);
};
const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const P = require(path.join(root, "src/lib/payments.ts"));
const B = require(path.join(root, "src/lib/payments-busy.ts"));

const busy = (retryAfter) => Object.assign(new Error("Сервис занят, повторите через несколько секунд"), { status: 503, code: "server_busy", retryAfter });

test("10.2: tab_counts of the list -> the numbers of the tabs are the server's `students`; none (null / absent / empty) -> null, the fallback of six reads", () => {
  const counts = P.tabCountsFromList({ debtors: { students: 2, rows: 5 }, to_pay: { students: 3, rows: 3 }, expiring: { students: 1, rows: 1 }, active: { students: 7, rows: 9 }, paused: { students: 0, rows: 0 }, advance: { students: 4, rows: 4 } });
  assert.deepEqual(counts, { debtors: 2, to_pay: 3, expiring: 1, active: 7, advance: 4, paused: 0 }, "`students`, never `rows`");
  for (const none of [null, undefined, {}, "x"]) assert.equal(P.tabCountsFromList(none), null, String(none));
  assert.deepEqual(P.tabCountsFromList({ debtors: { students: 2, rows: 2 } }), { debtors: 2, to_pay: null, expiring: null, active: null, advance: null, paused: null }, "a tab the server left out has no number, not 0");
});

test("10.4: a busy 503 is ONE kind: 503 with the code or with Retry-After; another 503, 500, 429, a network error are not", () => {
  assert.equal(B.isServerBusy(busy(2)), true);
  assert.equal(B.isServerBusy(Object.assign(new Error("x"), { status: 503, retryAfter: 2 })), true, "Retry-After alone");
  assert.equal(B.isServerBusy(Object.assign(new Error("x"), { status: 503, code: "server_busy" })), true, "the code alone");
  for (const other of [{ status: 503 }, { status: 500, code: "server_busy" }, { status: 429, retryAfter: 2 }, { status: 0 }, null]) assert.equal(B.isServerBusy(other), false, JSON.stringify(other));
  assert.equal(B.busyWaitMs(busy(2)), 2000);
  assert.equal(B.busyWaitMs(busy(0.2)), 1000, "kept between 1 and 10 seconds");
  assert.equal(B.busyWaitMs(busy(99)), 10000);
  assert.equal(B.busyWaitMs(busy(undefined)), 2000, "two seconds without it");
});

test("12.3: THREE quiet repeats after the time of the server: success after one refusal = 2 runs; three refusals then success = 4 runs and three pauses; four refusals = 4 runs and the last error; another error = 1 run", async () => {
  const pauses = [];
  const sleep = async (ms) => { pauses.push(ms); };
  let runs = 0;
  assert.equal(await B.readWithBusyRepeats(async () => { runs += 1; if (runs === 1) throw busy(3); return "ok"; }, { sleep }), "ok");
  assert.deepEqual([runs, pauses], [2, [3000]]);
  runs = 0; pauses.length = 0;
  assert.equal(await B.readWithBusyRepeats(async () => { runs += 1; if (runs <= 3) throw busy(2); return "ok"; }, { sleep }), "ok");
  assert.deepEqual([runs, pauses], [4, [2000, 2000, 2000]], "the third repeat still succeeds");
  runs = 0; pauses.length = 0;
  await assert.rejects(B.readWithBusyRepeats(async () => { runs += 1; throw busy(2); }, { sleep }), (error) => error.status === 503);
  assert.deepEqual([runs, pauses], [4, [2000, 2000, 2000]], "never a fifth run");
  runs = 0; pauses.length = 0;
  await assert.rejects(B.readWithBusyRepeats(async () => { runs += 1; throw Object.assign(new Error("boom"), { status: 500 }); }, { sleep }));
  assert.deepEqual([runs, pauses], [1, []]);
  runs = 0;
  await assert.rejects(B.readWithBusyRepeats(async () => { runs += 1; throw busy(1); }, { sleep, shouldStop: () => true }), (error) => error.status === 503);
  assert.equal(runs, 1, "the screen was left: no next request");
});

test("12.1: the words of the busy line - after an own write the first sentence is what was done, without one the plain line; the summary has its own noun", () => {
  assert.equal(B.busyListText("Оплата внесена"), "Оплата внесена. Список пока не обновился — сервер занят");
  assert.equal(B.busyListText("Оплата исправлена"), "Оплата исправлена. Список пока не обновился — сервер занят");
  assert.equal(B.busyListText(null), "Не удалось обновить список — сервер занят");
  assert.equal(B.busyListText("Оплата внесена", "summary"), "Оплата внесена. Сводка пока не обновилась — сервер занят");
  assert.equal(B.busyListText(undefined, "summary"), "Не удалось обновить сводку — сервер занят");
  assert.equal(B.REFRESH_LIST_LABEL, "Обновить список");
  assert.equal(B.DATA_BEFORE_CHANGE_LINE, "Показаны данные до вашего изменения");
  assert.equal(P.PAYMENT_SAVED_TEXT.create, "Оплата внесена", "the first sentence is the screen's own success text, not a copy");
});

test("the reads of the screen hand the repeat to the screen (`ownRepeat` -> api() does not repeat) and carry `fresh=1` only when asked", () => {
  const api = read("src/lib/api.ts");
  assert.match(api, /getPaymentsSummary: \(options: \{ fresh\?: boolean; ownRepeat\?: boolean \} = \{\}\) =>\s*api<PaymentsSummary>\(`\/auth\/org\/payments\/summary\$\{options\.fresh \? "\?fresh=1" : ""\}`, \{ noRepeat: options\.ownRepeat \}\)/);
  assert.match(api, /if \(q\.fresh\) params\.set\("fresh", "1"\);/);
  assert.match(api, /noRepeat: q\.ownRepeat/);
  assert.match(api, /getIncomeOverview: \(q: IncomeQuery, signal\?: AbortSignal, ownRepeat = false\)/);
  // the three screens' reads that answer 503 «busy» use the one helper; nothing else repeats them
  for (const file of ["src/lib/payments-summary.ts", "src/components/payments/payments-page.tsx", "src/components/payments/income-page.tsx"]) assert.match(read(file), /readWithBusyRepeats\(/, file);
});

test("5.4: the poll of the summary goes through createGuardedPoll (one ask at a time, a limit of its own); the mount of «Оплаты» does not FORCE a second read", () => {
  const store = read("src/lib/payments-summary.ts");
  assert.match(store, /createGuardedPoll<void>\(\(\) => refresh\(false, \{ recheck: true \}\)/);
  assert.match(store, /poll\.tick\(\)/);
  assert.match(store, /poll\.stop\(\)/);
  const page = read("src/components/payments/payments-page.tsx");
  assert.match(page, /useEffect\(\(\) => \{ void refreshSummary\(\); \}, \[refreshSummary\]\);/);
  assert.doesNotMatch(page, /refreshSummary\(true\);\s*\}, \[refreshSummary\]\)/, "no forced read on the mount: the shell's read is the page's");
});

test("5.4: the page of a group does not read the chips again on a switch of the tab; the card of a student reads the money rows once (the header does not duplicate the tab)", () => {
  const group = read("src/components/groups/group-detail-view.tsx");
  assert.match(group, /\[debtEnabled, groupId, debtTick\]/);
  assert.doesNotMatch(group, /\[debtEnabled, groupId, tab/);
  const student = read("src/components/students/student-profile-view.tsx");
  assert.match(student, /if \(onPaymentsTab \|\| chipKey\.current === moneyKey\) return undefined;/);
  assert.match(student, /\[paymentsVisible, studentId, profileId, moneyKey, onPaymentsTab\]/);
  assert.doesNotMatch(student, /\[paymentsVisible, studentId, profile\]\)/, "not on the whole profile object (it changes when the exams arrive)");
});
