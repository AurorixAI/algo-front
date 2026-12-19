// PAY-2 («деньги покупают дни»): the front reads the frozen contract (tests/fixtures/pay2 = pay2_fixtures of the backend) and
// words it: the payment dialog's due block and live preview, the balance of a group, the statement with its running balance,
// the receipts report with its reconciliation, write-off / refund forms, errors, the screens and their routes.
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
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/pay2", `${name}.json`), "utf8"));
const P = require(path.join(root, "src/lib/payments.ts"));
const L = require(path.join(root, "src/lib/payments-ledger.ts"));
const hook = require(path.join(root, "src/lib/use-payment-preview.ts"));
const { createRequestSequence } = require(path.join(root, "src/lib/request-sequence.ts"));
/** Normal spaces instead of the non-breaking ones: what the user reads. */
const plain = (text) => text.replace(/\u00A0/g, " ");
const tick = () => new Promise((resolve) => setImmediate(resolve));

// ── the contract: every fixture is read by the front without surprises ──────────────────────────

test("the contract has 21 operations; the front has a helper for each one it uses", () => {
  const contract = fixture("pay2_contract");
  const operations = Object.entries(contract.paths).flatMap(([route, methods]) => Object.keys(methods).map((method) => `${method.toUpperCase()} ${route}`));
  assert.equal(operations.length, 21); // the retired quote is among them: the front never calls it
  const api = read("src/lib/api.ts");
  const needed = {
    "payments/preview": /payments\/preview/, "/writeoffs": /writeoffs(`|\$\{)/, "/refunds": /refunds`/, "/statement": /statement`|statement\$\{/,
    "statement/export": /statement\/export/,
    "writeoffs void": /writeoffs\/\$\{encodePathId\(writeoffId\)\}\/void/, "refunds void": /refunds\/\$\{encodePathId\(refundId\)\}\/void/,
    "Idempotency-Key": /"Idempotency-Key"/, "dry_run": /dry_run=true/,
  };
  for (const [name, pattern] of Object.entries(needed)) assert.match(api, pattern, name);
  assert.doesNotMatch(api, /payments\/quote|payments\/receipts|payments\/balances/); // the first PAY-2 report calls are gone with the report (wave D)
});

test("every response fixture reads through the tolerant parsers without NaN or missing lists", () => {
  for (const name of fs.readdirSync(path.join(__dirname, "fixtures/pay2")).map((file) => file.replace(/\.json$/, ""))) {
    if (name.includes("preview")) {
      const preview = L.normalizePreview(fixture(name));
      assert.ok(Number.isInteger(preview.due.unpaid) && Array.isArray(preview.due.segments) && Array.isArray(preview.warnings), name);
      if (preview.result) assert.ok(Array.isArray(preview.result.allocations) && Number.isInteger(preview.result.unpaid_after), name);
    }
    if (name.includes("statement")) {
      const statement = L.normalizeStatement(fixture(name));
      assert.ok(Array.isArray(statement.rows) && Array.isArray(statement.upcoming) && Array.isArray(statement.voided), name);
      for (const row of statement.rows) assert.ok(Number.isInteger(row.debit) && Number.isInteger(row.credit) && Number.isInteger(row.outflow), name);
    }
  }
  // the documented nulls: an older server sends none of the PAY-2 numbers, a tolerant reader makes them 0
  const row = L.normalizeRow({ membership_id: "m", student_id: "s", student_name: "A", group_id: "g", group_name: "G", is_primary: true, is_active: true, status: "none" });
  assert.deepEqual([row.debt, row.advance, row.lessons_unpaid], [0, 0, 0]);       // PAY-DUE: `past_debt` / `current_due` are gone from the row
  assert.ok(!("past_debt" in row) && !("current_due" in row));
  assert.equal(L.balanceView(row).kind, "none");
  const bare = L.normalizePreview({ as_of: "2026-10-21", due: {}, result: null });
  assert.deepEqual([bare.suggested_amount, bare.due.unpaid, bare.result, bare.warnings], [0, 0, null, []]);
  assert.equal(L.sum(null), 0);
  assert.equal(L.sum("12"), 12);
  assert.equal(L.sum(Number.NaN), 0);
});

// ── the payment dialog: what is due, and where the money goes ───────────────────────────────────

test("E1 (14Б.8): the top block of the dialog is the two sums of the SERVER, named by the term - no «Текущий период», no «Всего к оплате» of the screen", () => {
  const preview = L.normalizePreview(fixture("e1_preview_due"));
  const due = L.dueBlock(preview);
  assert.equal(due.unpaid, 769000);
  assert.deepEqual(due.states.map((state) => [state.key, plain(state.text), state.sub]), [["debt", "Долг 769 000 сум", "просрочено 32 дня"]]);
  assert.equal(L.defaultAmount(preview), 769000); // the amount starts as the server's `suggested_amount`
  // nothing asked yet: no calculation
  assert.equal(L.previewView(preview), null);
});

test("segments keep the server's bucket (the time relation of a period); the old split of the window into «past» and «running» is the server's naming now", () => {
  const preview = L.normalizePreview(fixture("e1_preview_due"));
  assert.deepEqual(preview.due.segments.map((segment) => segment.bucket), ["past_debt", "current"]);
  assert.equal(L.splitDueSegments, undefined);
  // a package of lessons that has held its lessons: its debt and the lessons after it, both in the server's words
  const lessons = L.dueBlock(L.normalizePreview(fixture("e5_preview_630000_held12")));
  assert.deepEqual(lessons.states.map((state) => [state.key, plain(state.text)]), [["debt", "Долг 500 000 сум · 10 уроков"], ["due", "К оплате 100 000 сум · 2 урока"]]);
});

test("E1: previews of 250 000 / 300 000 / 769 000 / 790 000 show exactly where the money goes (the server's words; the lines add up)", () => {
  const view = (name) => L.previewView(L.normalizePreview(fixture(name)));

  const part = view("e1_preview_250000");
  assert.equal(plain(part.headline), "Погасит 250 000 сум из долга 769 000 сум → оплачено 481 000 из 500 000 сум · долг 519 000 сум");
  assert.deepEqual(part.lines.map((line) => [line.bucket, line.amount]), [["past_debt", 250000]]);
  assert.equal("paidUntil" in part, false, "the window composes no «оплачено до» of its own: the words are the server\'s (`after_text`)");
  assert.equal("remaining" in part, false, "the window composes no sentence of its own about the state after the payment");
  assert.equal(plain(L.normalizePreview(fixture("e1_preview_250000")).result.after_text), "Останется: долг 519 000 сум"); // the server's words

  const mid = view("e1_preview_300000");
  assert.equal(plain(mid.headline), "Погасит 300 000 сум из долга 769 000 сум → оплачено 31 000 из 500 000 сум · долг 469 000 сум");
  assert.deepEqual(mid.lines.map((line) => [plain(line.label), line.amount]), [["Погашено за 15.09–14.10", 269000], ["На текущий период 15.10–14.11", 31000]]);
  assert.equal("paidUntil" in mid, false, "the window composes no «оплачено до» of its own: the words are the server\'s (`after_text`)");
  assert.equal(plain(L.normalizePreview(fixture("e1_preview_300000")).result.after_text), "Останется: долг 469 000 сум");

  const full = view("e1_preview_769000");
  assert.equal(plain(full.headline), "Погасит долг 769 000 сум → оплачено до 14.11");
  assert.deepEqual(full.lines.map((line) => line.amount), [269000, 500000]);
  assert.equal(plain(L.normalizePreview(fixture("e1_preview_769000")).result.after_text), "Оплачено до 14.11");
  assert.equal("paidUntil" in full, false, "the window composes no «оплачено до» of its own: the words are the server\'s (`after_text`)");

  const over = view("e1_preview_790000");
  assert.deepEqual(over.lines.map((line) => [line.bucket, line.amount]), [["past_debt", 269000], ["current", 500000], ["advance", 21000]]);
  assert.equal(plain(L.normalizePreview(fixture("e1_preview_790000")).result.after_text), "Оплачено до 14.11");
  assert.match(plain(over.headline), /Переплата 21 000 сум → аванс на следующий период/); // the server's own words are shown as they come
  // the lines of every preview add up to the amount asked about
  for (const [name, amount] of [["e1_preview_250000", 250000], ["e1_preview_300000", 300000], ["e1_preview_769000", 769000], ["e1_preview_790000", 790000]]) {
    assert.equal(L.previewView(L.normalizePreview(fixture(name))).lines.reduce((a, line) => a + line.amount, 0), amount, name);
  }
});

test("E2/E3: a student who joined mid-month pays a part of the period; an overpayment becomes an advance", () => {
  const e2 = L.normalizePreview(fixture("e2_preview_323000"));
  assert.equal(L.dueBlock(e2).unpaid, 323000);
  assert.deepEqual(L.dueBlock(e2).states.map((state) => state.key), ["debt"]);
  const e2over = L.previewView(L.normalizePreview(fixture("e2_preview_900000")));
  assert.deepEqual(e2over.lines.map((line) => line.bucket), ["current", "advance"]);
  assert.equal(plain(L.normalizePreview(fixture("e2_preview_900000")).result.after_text), "Оплачено до 31.10");
  const e3 = L.previewView(L.normalizePreview(fixture("e3_preview_100000")));
  assert.equal(plain(L.normalizePreview(fixture("e3_preview_100000")).result.after_text), "Останется: долг 113 000 сум");
});

test("E5: the lessons variant: lessons paid, no «оплачено до»", () => {
  const view = L.previewView(L.normalizePreview(fixture("e5_preview_630000_held12")));
  assert.equal("paidUntil" in view, false);
  assert.equal(view.lessons, "Оплачено уроков: 12 · не оплачено: 0");
  assert.deepEqual(view.lines.map((line) => [line.bucket, line.amount]), [["past_debt", 600000], ["advance", 30000]]);
  assert.equal(plain(L.dueBlock(L.normalizePreview(fixture("e5_preview_630000_held12"))).states[0].text), "Долг 500 000 сум · 10 уроков");
  const partial = L.previewView(L.normalizePreview(fixture("e5_preview_650000_held14")));
  assert.equal(partial.lessons, "Оплачено уроков: 13 · не оплачено: 1"); // 14 held lessons, 13 paid: the unpaid one is said
  assert.equal(L.dueBlock(L.normalizePreview(fixture("e5_preview_650000_held14"))).states.length, 2); // a package that is a debt, the lessons after it «к оплате»
});

test("E9: a price rise ahead is a warning of its own, the other warnings stay a list", () => {
  const view = L.previewView(L.normalizePreview(fixture("e9_preview_price_ahead_1069000")));
  assert.equal(view.priceAhead.length, 1);
  assert.match(plain(view.priceAhead[0]), /600 000 сум \(сейчас 500 000 сум\)/);
  assert.deepEqual(view.warnings, []);
  assert.equal("paidUntil" in view, false, "the window composes no «оплачено до» of its own: the words are the server\'s (`after_text`)");
});

test("the amount: 1..10^10, the method is chosen, the body is money only", () => {
  assert.equal(L.validateAmount(""), "Укажите сумму");
  assert.equal(L.validateAmount("0"), "Сумма должна быть больше нуля");
  assert.equal(L.validateAmount("10 000 000 000"), null);
  assert.equal(L.validateAmount("10 000 000 001"), "Сумма слишком большая");
  assert.equal(L.previewAmount("300 000"), 300000);
  assert.equal(L.previewAmount("0"), null);
  assert.equal(L.previewAmount("10 000 000 001"), null);
  const values = { amount: "300 000", paidOn: "2026-10-21", method: "cash", note: " за октябрь ", reason: "" };
  assert.equal(L.validatePaymentForm(values, "2026-10-21"), null);
  assert.equal(L.validatePaymentForm({ ...values, method: null }, "2026-10-21"), "Выберите способ оплаты");
  assert.equal(L.validatePaymentForm({ ...values, paidOn: "2026-10-22" }, "2026-10-21"), "Дата оплаты не может быть в будущем");
  assert.equal(L.validatePaymentForm({ ...values, paidOn: "2022-10-20" }, "2026-10-21"), "Дата оплаты старше 3 лет");
  assert.deepEqual(L.buildPaymentPayload(values), { amount: 300000, paid_on: "2026-10-21", method: "cash", note: "за октябрь" });
  // no period, no lessons: the server distributes the money
  assert.deepEqual(Object.keys(L.buildPaymentPayload({ ...values, note: "" })).sort(), ["amount", "method", "paid_on"]);
  // a correction starts from the payment it replaces (the method of an old record is not guessed)
  const from = L.paymentFormFrom({ amount: 300000, paid_on: "2026-10-21", method: "card", note: "x" });
  assert.deepEqual({ ...from, amount: plain(from.amount) }, { amount: "300 000", paidOn: "2026-10-21", method: "card", note: "x", reason: "" });
  assert.equal(L.paymentFormFrom({ amount: 5, paid_on: "2026-10-21", method: "unknown", note: null }).method, null);
  assert.deepEqual(L.METHODS.map((m) => m.key), ["cash", "card", "bank_transfer", "click", "payme", "other"]);
});

test("a saved payment says where the money went", () => {
  const created = fixture("e1_create_300000");
  // 18Б.2: the state after is the server's `after_text` (of the probe of the same amount), not a phrase of the screen; without it - the lines of the allocation only
  const after = fixture("e1_preview_300000").result.after_text;
  assert.deepEqual(L.savedPaymentDetails(created.allocation, after).map(plain), [
    "Погашено за 15.09–14.10 · 269 000 сум",
    "На текущий период 15.10–14.11 · 31 000 сум",
    "Останется: долг 469 000 сум",
  ]);
  assert.deepEqual(L.savedPaymentDetails(created.allocation).map(plain), ["Погашено за 15.09–14.10 · 269 000 сум", "На текущий период 15.10–14.11 · 31 000 сум"]);
  assert.deepEqual(L.savedPaymentDetails(created.allocation, "  ").map(plain), ["Погашено за 15.09–14.10 · 269 000 сум", "На текущий период 15.10–14.11 · 31 000 сум"]);
  assert.deepEqual(L.savedPaymentDetails(null), []);
  const replaced = L.normalizeSaveResult(fixture("e8_replace_300000_by_250000"));
  assert.ok(replaced.payment.replaces_payment_id);
  assert.equal(replaced.row.debt >= 0, true);
});

test("a stale preview never overwrites a newer one; the old request is aborted", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const fetchPreview = (query, signal) => new Promise((resolve, reject) => {
    calls.push({ query, resolve, reject, signal });
    signal.addEventListener("abort", () => reject(new Error("aborted")));
  });
  const sequence = createRequestSequence();
  let screen = "A";
  const accepted = [];
  const run = (key, delayMs) => hook.startPreviewRun({
    query: { amount: Number(key) }, key, delayMs, sequence, fetchPreview,
    currentKey: () => screen, onPreview: (preview, k) => accepted.push([k, preview.tag]), onFailed: (message) => accepted.push(["failed", message]),
  });
  const cancelA = run("A", 0);
  t.mock.timers.tick(0);
  assert.equal(calls.length, 1);
  // the user types on: the cleanup cancels A (and aborts its request), the new ask waits for the debounce
  screen = "B";
  cancelA();
  assert.equal(calls[0].signal.aborted, true);
  const cancelB = run("B", hook.PREVIEW_DEBOUNCE_MS);
  t.mock.timers.tick(hook.PREVIEW_DEBOUNCE_MS - 1);
  assert.equal(calls.length, 1);
  t.mock.timers.tick(1);
  assert.equal(calls.length, 2);
  calls[1].resolve({ tag: "answer for B" });
  await tick();
  calls[0].resolve({ tag: "answer for A" });
  await tick();
  assert.deepEqual(accepted, [["B", "answer for B"]]);
  cancelB();
});

test("a preview that fails says why (the server's own sentence); a silent one times out once", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const events = [];
  const make = (fetchPreview) => hook.startPreviewRun({
    query: { amount: 1 }, key: "A", delayMs: 0, sequence: createRequestSequence(), fetchPreview,
    currentKey: () => "A", onPreview: () => events.push("preview"), onFailed: (message) => events.push(message),
  });
  const error = Object.assign(new Error("Сумма оплаты: от 1 до 10 000 000 000."), { code: "AMOUNT_RANGE", detail: { code: "AMOUNT_RANGE", message: "Сумма оплаты: от 1 до 10 000 000 000" } });
  make(() => Promise.reject(error));
  t.mock.timers.tick(0);
  await tick();
  assert.deepEqual(events, ["Сумма оплаты: от 1 до 10 000 000 000"]);
  let late;
  make((query, signal) => new Promise((resolve) => { late = { resolve, signal }; }));
  t.mock.timers.tick(0);
  t.mock.timers.tick(hook.PREVIEW_TIMEOUT_MS);
  assert.equal(events.length, 2);
  assert.match(events[1], /Расчёт не отвечает/);
  assert.equal(late.signal.aborted, true);
  late.resolve({});
  await tick();
  assert.equal(events.length, 2);
});

test("the preview hook: the first ask is immediate, later ones wait 250 ms, the effect restarts only with the question", () => {
  const source = read("src/lib/use-payment-preview.ts");
  assert.equal(hook.PREVIEW_DEBOUNCE_MS, 250);
  assert.match(source, /first\.current \|\| immediate \? 0 : PREVIEW_DEBOUNCE_MS/);
  assert.match(source, /\}, \[enabled, membershipId, key, reload, again\]\);/);      // ALGO-82: + the numbers that ask the same query again (after a refusal, and «Посчитать ещё раз» = `retry`)
  assert.match(source, /return \{ \.\.\.state, retry \};/);
  assert.match(source, /return startPreviewRun\(/);
  assert.equal(hook.previewKey({ amount: 300000, paid_on: "2026-10-21" }), "300000|2026-10-21|");
  assert.equal(hook.previewKey(null), "");
});

// ── errors of the PAY-2 routes ──────────────────────────────────────────────────────────────────

test("errors.json: every documented code is told apart and keeps the server's text", () => {
  const errors = fixture("errors");
  const apiError = (body, status) => Object.assign(new Error(body.detail.message), { status, code: body.detail.code, detail: body.detail });
  const expected = {
    WRITEOFF_EXCEEDS_DEBT: "writeoff_exceeds", REFUND_EXCEEDS_ADVANCE: "refund_exceeds", DUPLICATE_PAYMENT: "duplicate",
    VOID_BREAKS_REFUND: "void_breaks_refund", AMOUNT_RANGE: "amount_range",
  };
  for (const [code, kind] of Object.entries(expected)) {
    const failure = L.payError(apiError(errors[code].body, errors[code].status));
    assert.equal(failure.kind, kind, code);
    assert.equal(failure.message, errors[code].body.detail.message.replace(/[.\s]+$/, ""), code);
  }
  assert.equal(L.payError(apiError(errors.DUPLICATE_PAYMENT.body, 409)).paymentId, "00000000-0000-4000-8000-000000000018");
  assert.equal(L.payError(apiError(errors.WRITEOFF_EXCEEDS_DEBT.body, 422)).debt, 60000);
  assert.equal(L.payError(apiError(errors.REFUND_EXCEEDS_ADVANCE.body, 422)).refundable, 344000);
  assert.equal(L.payError(new Error("Не удалось подключиться")).kind, "other");
  assert.equal(L.payError(undefined, "запасной текст").message, "запасной текст");
});

// ── balance of a group: «Долг» / «Аванс» ────────────────────────────────────────────────────────

test("a row says «Долг N сум» or «Аванс N сум»; the actions follow the server's flags", () => {
  const debtRow = { ...fixture("e1_row_after_790000"), debt: 469000, advance: 0, writeoff_allowed: true };
  const view = L.balanceView(debtRow);
  assert.equal(view.kind, "debt");
  assert.equal(plain(view.text), "Долг 469 000 сум");
  assert.match(view.className, /rose/);
  assert.equal(L.canWriteOff(debtRow), true);
  assert.equal(L.canRefund(debtRow), false);
  const advanceRow = L.normalizeRow(fixture("e1_row_after_790000"));
  assert.equal(plain(L.balanceView(advanceRow).text), "Аванс 21 000 сум");
  assert.match(L.balanceView(advanceRow).className, /emerald/);
  assert.equal(L.canWriteOff(advanceRow), false); // writeoff_allowed: false, and no debt
  assert.equal(L.canRefund(advanceRow), true); // an advance of 21 000
  assert.equal(L.balanceView({ debt: 0, advance: 0 }).text, "");
  assert.equal(L.signedBalanceText, undefined, "the balance of a statement row is the server's `balance_text`; the screen made a sentence of its own before");
  // owner 21.10: the first tab is «Должники»; the debt is shown on its rows
  assert.equal(P.PAYMENT_BUCKETS[0].label, "Должники");
  assert.equal(P.payIsDue({ status: "active", last_payment: { id: "p" }, debt: 1000 }), true); // a debt keeps the main button filled
  assert.equal(P.payIsDue({ status: "active", last_payment: { id: "p" }, debt: 0 }), false);
});

test("write-off: an amount up to the debt (or all of it) and a reason; refund: up to the refundable sum and a method", () => {
  assert.equal(L.validateWriteoff({ amount: "", all: true, reason: "болезнь" }, 100000), null);
  assert.equal(L.validateWriteoff({ amount: "", all: true, reason: "ab" }, 100000), "Укажите причину (не короче 3 символов)");
  assert.equal(L.validateWriteoff({ amount: "", all: false, reason: "болезнь" }, 100000), "Укажите сумму или выберите «Весь долг»");
  assert.equal(plain(L.validateWriteoff({ amount: "100 001", all: false, reason: "болезнь" }, 100000)), "Простить можно не больше долга: 100 000 сум");
  assert.equal(L.validateWriteoff({ amount: "40 000", all: false, reason: "болезнь" }, 0), "Долга нет — прощать нечего");
  assert.deepEqual(L.buildWriteoffPayload({ amount: "40 000", all: false, reason: " болезнь " }, "2026-10-21"), { reason: "болезнь", amount: 40000, effective_on: "2026-10-21" });
  assert.deepEqual(L.buildWriteoffPayload({ amount: "", all: true, reason: "болезнь" }), { reason: "болезнь", all: true });
  assert.equal(plain(L.writeoffPreviewText({ amount: "40 000", all: false, reason: "" }, 100000)), "Долг станет 60 000 сум");
  assert.equal(L.writeoffPreviewText({ amount: "", all: true, reason: "" }, 100000), "Будет прощено полностью");
  const writeoff = fixture("e6_writeoff_40000");
  assert.equal(writeoff.unpaid_before - writeoff.unpaid_after, writeoff.writeoff.amount); // the answer says `unpaid_*` (13.1)

  assert.equal(L.validateRefund({ amount: "344 000", method: "cash", reason: "ушёл" }, 344000), null);
  assert.equal(L.validateRefund({ amount: "344 000", method: "cash", reason: "" }, 344000), "Укажите причину (не короче 3 символов)", "Money-1 V6: the reason is required");
  assert.equal(L.validateRefund({ amount: "344 000", method: null, reason: "ушёл" }, 344000), "Выберите способ возврата");
  assert.equal(plain(L.validateRefund({ amount: "344 001", method: "cash", reason: "ушёл" }, 344000)), "Вернуть можно не больше 344 000 сум");
  assert.equal(L.validateRefund({ amount: "1", method: "cash", reason: "ушёл" }, 0), "Возвращать нечего");
  assert.deepEqual(L.buildRefundPayload({ amount: "344 000", method: "cash", reason: " ученик ушёл " }, "2026-10-25"), { amount: 344000, method: "cash", reason: "ученик ушёл", effective_on: "2026-10-25" });
  assert.deepEqual(L.buildRefundPayload({ amount: "344 000", method: "cash", reason: "ушёл" }, "2026-10-25", 344000), { amount: 344000, method: "cash", reason: "ушёл", effective_on: "2026-10-25", expected_refundable: 344000 });
  assert.throws(() => L.buildRefundPayload({ amount: "344 000", method: null, reason: "ушёл" }), /method/, "«other» is never sent for the person");
  assert.deepEqual(L.buildWriteoffPayload({ amount: "", all: true, reason: "болезнь" }, undefined, 100000), { reason: "болезнь", all: true, expected_debt: 100000 });
  assert.equal(plain(L.refundPreviewText({ amount: "100 000", method: null, reason: "" }, 344000)), "Останется аванс 244 000 сум");
  const refund = fixture("e7_refund_344000");
  assert.equal(refund.advance_before - refund.advance_after, refund.refund.amount);
});

// ── the statement ───────────────────────────────────────────────────────────────────────────────

test("E1 statement (14Б.7): one timeline, «Остаток» is what is open on the ROW (the server's open_*), the header adds up by the sums of the rows and says nothing when it does", () => {
  const statement = L.normalizeStatement(fixture("e1_statement_790000"));
  assert.deepEqual(statement.rows.map((row) => row.type), ["charge", "payment", "charge", "payment"]);
  // what is open on every row, by the server's name and words: the paid charges say «Оплачено», the payment that still holds money not laid on the charges says «Аванс», the first payment nothing
  assert.deepEqual(statement.rows.map((row) => row.open_name), ["paid", null, "paid", "advance"]);
  assert.deepEqual(L.openSums(statement), { due: 0, debt: 0, advance: 21000, paid: 0 });
  assert.deepEqual(L.statementChecks(statement), { identity: true, due: true, debt: true, advance: true });
  assert.equal(L.statementDiff(statement.summary), 0);
  assert.equal(L.statementReconciles(statement), true);
  // the old running total is gone from the screen's checks
  for (const gone of ["statementRunningConsistent", "statementEndsAtBalance", "openingBalance", "carryLine", "balanceChipClass", "balanceCell"]) assert.equal(L[gone], undefined, `${gone} must be deleted`);
  // the bank statement: Дата | Операция | Стоимость | Оплачено | Остаток, no signs
  const items = L.buildStatementItems(statement, null);
  const rows = items.filter((item) => item.kind === "row");
  assert.deepEqual(rows.map((row) => [row.charged, row.paid]), [[500000, null], [null, 231000], [500000, null], [null, 790000]]);
  assert.deepEqual(rows.map((row) => row.open.map((part) => plain(part.text)).join(" / ")), ["Оплачено", "", "Оплачено", "Аванс 21 000 сум"]);
  assert.deepEqual(rows.map((row) => row.open.map((part) => part.name).join("/")), ["paid", "", "paid", "advance"]);
  // a charge in words with a quiet line for the price; a payment says the method and who entered it
  assert.equal(rows[0].title, "Период 15.09–14.10");
  assert.equal(plain(rows[0].sub), "цена 500 000 сум в месяц · цена группы");
  assert.match(rows[1].title, /^Оплата № 17 · наличные · внёс /);
  // where each payment went, per period, with the outcome
  assert.deepEqual(rows[1].allocations.map(plain), ["за 15.09–14.10 — 231 000 (осталось 269 000)"]);
  assert.deepEqual(rows[3].allocations.map(plain), ["за 15.09–14.10 — 269 000 (период оплачен)", "за 15.10–14.11 — 500 000 (период оплачен)", "аванс на 15.11–14.12 — 21 000"]);
  // a light row per month names it (the figures are in the columns)
  const months = items.filter((item) => item.kind === "month");
  assert.deepEqual(months.map((item) => item.title), ["Сентябрь 2026", "Октябрь 2026"]);
  // one month: its rows - NO line of the balance carried in (it only repeated the running total, which is gone)
  const october = L.buildStatementItems(statement, "2026-10");
  assert.deepEqual(october.map((item) => item.kind), ["month", "row", "row"]);
  assert.deepEqual(L.statementMonths(statement), ["2026-09", "2026-10"]);
  // header tiles: Стоимость обучения · Оплачено (the state is on the right, not a tile); Прощено / Возвращено only when there is something
  const totals = L.statementTotals(statement.summary);
  assert.deepEqual(totals.map((total) => total.label), ["Стоимость обучения", "Оплачено"]);
  assert.deepEqual(totals.map((total) => total.text).map(plain), ["1 000 000 сум", "1 021 000 сум"]);
  const withOffs = L.statementTotals({ ...statement.summary, written_off: 40000, refunded: 200000 });
  assert.deepEqual(withOffs.map((total) => total.label), ["Стоимость обучения", "Оплачено", "Прощено", "Возвращено"]);
  assert.match(withOffs[2].hint, /сумма, которую центр простил \(кнопка «Простить сумму»\)/);
  assert.match(withOffs[3].hint, /аванс, возвращённый ученику \(кнопка «Вернуть аванс»\)/);
  // the state on the right: the server's `state_text` when nothing is unpaid
  assert.deepEqual(L.statementStates(statement.summary), [{ key: "state", text: "Оплачено до 14.11", sub: "вперёд оплачено 21\u00a0000\u00a0сум", tone: "advance" }]);
  // paid ahead: the upcoming period is listed
  assert.equal(statement.upcoming.length, 1);
  assert.match(plain(L.upcomingLine(statement.upcoming[0])), /^15\.11–14\.12: оплачено 21 000 сум из 500 000 сум$/);
});

test("the state of a statement: one or TWO big words of the server, the debt first, each with its quiet line; the server silent - nothing (151)", () => {
  const base = L.normalizeStatement(fixture("e1_statement_790000")).summary;
  const both = { ...base, unpaid: 831000, advance: 0, debt_amount: 600000, due_amount: 231000, debt_text: "Долг 600 000 сум", debt_sub: "просрочено 45 дней", due_text: "К оплате 231 000 сум", due_sub: "до 24.11", state: "debt", state_text: "Долг 600 000 сум" };
  assert.deepEqual(L.statementStates(both), [
    { key: "debt", text: "Долг 600 000 сум", sub: "просрочено 45 дней", tone: "debt" },
    { key: "due", text: "К оплате 231 000 сум", sub: "до 24.11", tone: "due" },
  ]);
  assert.deepEqual(L.statementStates({ ...both, debt_amount: 0, debt_text: null, unpaid: 231000 }).map((state) => [state.key, state.text, state.tone]), [["due", "К оплате 231 000 сум", "due"]]);
  assert.deepEqual(L.statementStates({ ...base, advance: 0, state: "paid", state_text: "Оплачено до 30.11", state_sub: null }), [{ key: "state", text: "Оплачено до 30.11", sub: null, tone: "paid" }]);
  assert.deepEqual(L.statementStates({ ...base, advance: 0, state: "none", state_text: null }), [], "the server said nothing: nothing is shown");
  assert.deepEqual(L.statementStates({ ...both, debt_text: null, due_text: null, state_text: null }), []);
  assert.deepEqual(L.statementStates(null), []);
  // the open parts of a row: two parts (a package: the debt first), else the single name; a row with no name has none
  const two = { open_parts: [{ name: "debt", amount: 50000, text: "Долг 50 000 сум" }, { name: "due", amount: 100000, text: "К оплате 100 000 сум" }], open_name: "debt", open_amount: 150000, open_text: "Долг 50 000 сум · к оплате 100 000 сум" };
  assert.deepEqual(L.openParts(two).map((part) => part.name), ["debt", "due"]);
  assert.deepEqual(L.openParts({ open_parts: [], open_name: "due", open_amount: 231000, open_text: "К оплате 231 000 сум" }), [{ name: "due", amount: 231000, text: "К оплате 231 000 сум" }]);
  assert.deepEqual(L.openParts({ open_parts: [], open_name: null, open_amount: null, open_text: null }), []);
  assert.deepEqual(L.openParts({ open_parts: [], open_name: "due", open_amount: 5, open_text: "  " }), [], "no words from the server - nothing");
});

test("E4 statements of a transfer: the money leaves one group and arrives in the other, both reconcile (the row that brought money says «Аванс», decision 13.2)", () => {
  const a = L.normalizeStatement(fixture("e4_statement_A"));
  const b = L.normalizeStatement(fixture("e4_statement_B"));
  assert.equal(a.rows.at(-1).type, "transfer_out");
  const aItems = L.buildStatementItems(a, null).filter((item) => item.kind === "row");
  assert.deepEqual([aItems.at(-1).paid, aItems.at(-1).tag], [-323000, "перенос"]); // money out is negative in «Оплачено»
  assert.deepEqual(aItems.at(-1).open, [], "a transfer OUT has nothing open");
  assert.equal(b.rows[0].type, "transfer_in");
  const bItems = L.buildStatementItems(b, null).filter((item) => item.kind === "row");
  assert.deepEqual([bItems[0].paid, bItems[0].tag], [323000, "перенос"]);
  // decision 13.2: the transfer IN brought 323 000, 258 000 went to the charge, 65 000 is still an advance of the header - the server's row says so
  const transferIn = b.rows.find((row) => row.type === "transfer_in");
  assert.deepEqual([transferIn.open_name, transferIn.open_amount, plain(transferIn.open_text)], ["advance", 65000, "Аванс 65 000 сум"]);
  for (const statement of [a, b]) assert.equal(L.statementReconciles(statement), true);
  // the same statement with the row that brought money WITHOUT its «Аванс» does not add up to the header: the red line is shown, never hidden
  const rawB = fixture("e4_statement_B");
  const bOlder = L.normalizeStatement({ ...rawB, rows: rawB.rows.map((row) => (row.type === "transfer_in" ? { ...row, open_amount: null, open_name: null, open_text: null, open_parts: [] } : row)) });
  assert.equal(L.statementReconciles(bOlder), false, "the row without «Аванс» does NOT add up to the header: the red line is shown, never hidden");
  // transfers show up in the header only when there are some
  assert.ok(L.statementTotals(a.summary).some((total) => total.key === "transferred_out"));
  assert.ok(L.statementTotals(b.summary).some((total) => total.key === "transferred_in"));
  assert.equal(L.statementTotals(L.normalizeStatement(fixture("e1_statement_790000")).summary).some((total) => /transferred/.test(total.key)), false);
});

test("a statement that does not add up is called out, not hidden (the identity AND the three sums of the rows)", () => {
  const statement = L.normalizeStatement(fixture("e1_statement_790000"));
  const broken = { ...statement.summary, paid: statement.summary.paid - 1000 };
  assert.equal(L.statementDiff(broken), 1000);
  assert.equal(L.statementReconciles({ ...statement, summary: broken }), false);
  assert.equal(L.statementReconciles({ ...statement, summary: { ...statement.summary, reconciles: false } }), false); // the server's own flag counts too
  // each of the three sums of the rows against the summary: advance, debt, to pay
  const rowsWith = (patch) => statement.rows.map((row, index) => (index === 3 ? { ...row, ...patch } : row));
  const less = { open_amount: 20000, open_parts: [{ name: "advance", amount: 20000, text: "Аванс 20 000 сум" }] };
  assert.equal(L.statementReconciles({ ...statement, rows: rowsWith(less) }), false, "advance 20 000 on the row, 21 000 in the header");
  assert.deepEqual(L.statementChecks({ ...statement, rows: rowsWith(less) }), { identity: true, due: true, debt: true, advance: false });
  assert.deepEqual(L.statementChecks({ ...statement, summary: { ...statement.summary, debt_amount: 5000 } }), { identity: true, due: true, debt: false, advance: true });
  assert.deepEqual(L.statementChecks({ ...statement, summary: { ...statement.summary, due_amount: 5000 } }), { identity: true, due: false, debt: true, advance: true });
  // a cancelled row has no open part and is skipped by the sums
  const withVoided = [...statement.rows.slice(0, 2), { ...statement.rows[2], open_amount: null, open_name: null, open_text: null, open_parts: [], voided_at: "2026-10-22T10:00:00", void_reason: "ошибка", voided_by_name: "Рустам" }, statement.rows[3]];
  assert.equal(L.statementReconciles({ ...statement, rows: withVoided }), true);
  const view = L.statementRowView({ ...withVoided[2], balance_after: null });
  assert.equal(view.cancelled, true);
  assert.equal("balance" in view, false, "the running balance (`balance_text`) is not read: the column of a statement is `open_*`")
  assert.equal(view.cancelNote, "Отменено: ошибка · Рустам");
  assert.equal(L.validateStatementRange("2026-10-10", "2026-10-01"), "Конец периода раньше начала");
  assert.equal(L.validateStatementRange("", ""), null);
  assert.match(L.statementFileName(statement), /^Выписка_Хасанов_Азиз_Математика_7А_2026-10-21\.xlsx$/);
  assert.match(L.statementFileName(statement, "2026-10"), /^Выписка_Хасанов_Азиз_Математика_7А_2026-10\.xlsx$/); // one month: its name in the file
});

test("receipt: what the money covered at the moment of payment comes from the snapshot; an old receipt keeps its period", () => {
  const receipt = fixture("e1_receipt_300000");
  const facts = L.receiptFacts(receipt);
  assert.equal(facts.legacy, false);
  assert.equal(facts.method, "Наличные");
  assert.deepEqual(facts.lines.map((line) => line.amount), [269000, 31000]);
  assert.equal(plain(facts.total), "Было не оплачено 769 000 сум, после оплаты осталось 469 000 сум"); // the stored snapshot keeps its `debt_*` keys (13.1); ONE line, the past tense
  assert.equal("unpaidBefore" in facts || "after" in facts, false, "no two lines of the old form");
  assert.equal("paidUntil" in facts, false, "the window composes no «оплачено до» of its own: the words are the server\'s (`after_text`)");
  assert.equal(facts.price, undefined, "UX pack №14: the receipt does not tell the price of the period");
  const advance = L.receiptFacts({ ...receipt, debt_after: 0, advance_after: 21000 });
  assert.equal(plain(advance.total), "Было не оплачено 769 000 сум, после оплаты аванс 21 000 сум");
  assert.equal(plain(L.receiptFacts({ ...receipt, debt_after: 0, advance_after: 0 }).total), "Было не оплачено 769 000 сум, после оплаты долга нет");
  assert.equal(plain(L.receiptFacts({ ...receipt, debt_before: 0, debt_after: 320000, advance_after: 0 }).total), "После оплаты осталось не оплачено 320 000 сум", "no debt before: the sentence does not say «было»");
  assert.equal(L.receiptMoneyHeading("2026-11-01"), "Куда пошли деньги · на день оплаты 01.11.2026");
  assert.equal(L.receiptStateDayNote("2026-11-07"), "на день выдачи, 07.11.2026");
  // an old receipt: no allocations
  const old = L.receiptFacts({ receipt_no: 5, valid_from: "2026-09-01", valid_to: "2026-09-30" });
  assert.equal(old.legacy, true);
  assert.deepEqual(old.lines, []);
  assert.equal(P.paymentPeriodLabel({ valid_from: "2026-09-01", valid_to: "2026-09-30", lessons_count: null }), "01.09.2026 — 30.09.2026");
  assert.equal(P.paymentPeriodLabel({ valid_from: null, valid_to: null, lessons_count: null }), ""); // a new payment has no period
});

test("the printed receipt of a new payment: method, where the money went, the rest of the debt", () => {
  require.extensions[".tsx"] = (mod, filename) => {
    mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, filename);
  };
  const Module = require("node:module");
  const resolveFilename = Module._resolveFilename;
  Module._resolveFilename = function (request, ...rest) {
    return resolveFilename.call(this, request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request, ...rest);
  };
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  const { ReceiptSheet } = require(path.join(root, "src/components/payments/receipt-view.tsx"));
  const html = plain(renderToStaticMarkup(React.createElement(ReceiptSheet, { receipt: { ...fixture("e1_receipt_300000"), receipt_state_text: "оплачено до 15.10", state_on_issue: { as_of: "2026-10-15", debt: 469000, advance: 0, paid_until: "2026-10-15" } } })).replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
  for (const text of ["Квитанция № 18", "Триста тысяч сум", "Способ оплаты", "Наличные", "Куда пошли деньги", "Погашено за 15.09–14.10", "269 000 сум", "На текущий период 15.10–14.11", "31 000 сум", "Куда пошли деньги · на день оплаты 21.10.2026", "Было не оплачено 769 000 сум, после оплаты осталось 469 000 сум", "Состояние", "на день выдачи, 15.10.2026", "оплачено до 15.10"]) {
    assert.ok(html.includes(text), text);
  }
  assert.ok(!html.includes("Период")); // the old «Период» row is for old receipts only
  assert.ok(!html.includes("15.10.2026 (было"), "PAY-TAILS Б1.5: no «оплачено до» composed from two dates - the line is the server's `receipt_state_text`");
  Module._resolveFilename = resolveFilename;
});

// ── rendering contracts: the screens drawn from the fixtures (server-side render, no browser) ────

function renderer() {
  require.extensions[".tsx"] = (mod, filename) => {
    mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText, filename);
  };
  const Module = require("node:module");
  if (!Module.__pay2Alias) {
    const resolveFilename = Module._resolveFilename;
    Module._resolveFilename = function (request, ...rest) {
      return resolveFilename.call(this, request.startsWith("@/") ? path.join(root, "src", request.slice(2)) : request, ...rest);
    };
    Module.__pay2Alias = true;
  }
  const React = require("react");
  const { renderToStaticMarkup } = require("react-dom/server");
  return {
    React,
    /** The text the user reads: tags dropped, spaces normal. */
    text: (element) => plain(renderToStaticMarkup(element).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ")),
    html: (element) => renderToStaticMarkup(element),
  };
}

test("the dialog draws the calculation of E1 / E9 / E5 as the contract says (the server's sentence; the top block names both sums)", () => {
  const { React, text, html } = renderer();
  const { PlanBlock } = require(path.join(root, "src/components/payments/plan-block.tsx"));
  const X = require(path.join(root, "src/lib/payment-plan.ts"));
  const plan = (name) => X.planView(L.normalizePreview(fixture(name)));
  const calc = text(React.createElement(PlanBlock, { plan: plan("e1_preview_300000") }));
  // 10.10: under the amount stands the SERVER'S sentence, once; the screen builds no table of rows and adds no number (143)
  assert.equal(calc.trim(), "Погасит 300 000 сум из долга 769 000 сум → оплачено 31 000 из 500 000 сум · долг 469 000 сум");
  assert.ok(!html(React.createElement(PlanBlock, { plan: plan("e1_preview_300000") })).includes("payment-plan-rows"), "no rows of the screen's own");
  // two sums at once (E5): the sentence names which one the money closes first
  assert.equal(text(React.createElement(PlanBlock, { plan: plan("e5_preview_630000_held12") })).trim().startsWith("Погасит долг 500 000 сум · к оплате 100 000 сум"), true);
  // the top block: both sums of the server in its words, the debt first; the field takes the server's `suggested_amount`
  const block = L.dueBlock(L.normalizePreview(fixture("e5_preview_630000_held12")));
  assert.deepEqual(block.states.map((state) => [state.key, plain(state.text), state.sub]), [["debt", "Долг 500 000 сум · 10 уроков", "просрочено 22 дня"], ["due", "К оплате 100 000 сум · 2 урока", "до 02.11"]]);
  assert.equal(block.unpaid, 600000);
  assert.equal(L.normalizePreview(fixture("e1_preview_300000")).suggested_amount, 769000);
  assert.deepEqual(L.dueBlock(L.normalizePreview(fixture("e10_preview_200000"))).states.map((state) => [state.key, plain(state.text), state.sub]), [["due", "К оплате 500 000 сум", "до 24.10"]]);
  // the server said nothing about a sum - the screen names nothing (151)
  assert.deepEqual(L.dueBlock(L.normalizePreview({ as_of: "2026-10-21", due: { debt_amount: 5, unpaid: 5 } })).states, []);
  // E9: the price rise has its own amber note
  const rise = html(React.createElement(PlanBlock, { plan: plan("e9_preview_price_ahead_1069000") }));
  assert.match(rise, /role="note"/);
  assert.match(plain(rise), /Цена периода 15\.11–14\.12 — 600 000 сум \(сейчас 500 000 сум\)/);
  assert.match(plain(rise), /аванс/);
  // E5: lessons
  const lessons = text(React.createElement(PlanBlock, { plan: plan("e5_preview_630000_held12") }));
  assert.ok(lessons.includes("Оплачено уроков: 12 · не оплачено: 0"));
  assert.ok(/аванс|будущие уроки/.test(lessons));
  assert.ok(!lessons.includes("Оплачено до"));
  assert.ok(read("src/components/payments/payment-dialog.tsx").includes("PRICE_NOT_SET_TEXT") && L.PRICE_NOT_SET_TEXT === "Цена группы не задана — введите сумму вручную");
  assert.match(read("src/components/payments/payment-dialog.tsx"), /задать цену группы/);
});

test("the statement draws E1: «Остаток» of a row is what is open on the row itself (server words), the state of the summary stands on the right, the red line only for a mismatch", () => {
  const { React, text, html } = renderer();
  const { StatementHeader, StatementTimeline } = require(path.join(root, "src/components/payments/statement-view.tsx"));
  const statement = L.normalizeStatement(fixture("e1_statement_790000"));
  const head = text(React.createElement(StatementHeader, { statement }));
  for (const part of ["Хасанов Азиз", "Математика 7А", "Стоимость обучения", "1 000 000 сум", "Оплачено", "1 021 000 сум", "Оплачено до 14.11", "вперёд оплачено 21 000 сум"]) assert.ok(head.includes(part), part);
  assert.ok(!head.includes("Остаток"), "10.11: the total is no more a column total - the summary tells the state; «Остаток» is the heading of the column of the rows");
  // nothing forgiven or returned: no tiles for it; «Сходится» has no formula on screen (it is in the hint)
  assert.ok(!head.includes("Прощено") && !head.includes("Возвращено"));
  assert.ok(!head.includes("Всё сходится") && !head.includes("Не сходится"), "everything adds up: the green line is not drawn (Money-2 fix 10B)");
  const body = text(React.createElement(StatementTimeline, { statement, menuFor: () => [], withVoided: false }));
  for (const part of ["Дата", "Операция", "Стоимость", "Оплачено", "Остаток", "Сентябрь 2026", "Период 15.09–14.10", "цена 500 000 сум в месяц · цена группы",
    "Оплата № 17 · наличные", "231 000", "за 15.09–14.10 — 231 000 (осталось 269 000)", "Октябрь 2026", "Оплата № 18", "аванс на 15.11–14.12 — 21 000", "Аванс 21 000 сум", "Следующие периоды"]) assert.ok(body.includes(part), part);
  assert.ok(body.includes("+231 000")); // money in is «+», a charge has no sign (owner 23.10)
  assert.ok(!body.includes("стоимость 500 000 · оплачено")); // the month rows carry no summary
  // the order is the order of time
  const order = ["Период 15.09–14.10", "Оплата № 17", "Период 15.10–14.11", "Оплата № 18"].map((title) => body.indexOf(title));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  // the columns (wave 3): «Дата» and «Операция» are left, the money (Стоимость, Оплачено, Остаток) is right (see inc13-statement.test.cjs)
  const markup = html(React.createElement(StatementTimeline, { statement, menuFor: () => [], withVoided: false }));
  assert.match(markup, /<span class="dt-head-cell" data-col="date" data-align="start">Дата<\/span><span class="dt-head-cell" data-col="operation" data-align="start">Операция<\/span>/);
  // the open word of a charge row is the server's «Оплачено» (a quiet word, not a chip); no line about a carried balance exists any more (10.11)
  assert.equal((markup.match(/data-testid="statement-open-paid"/g) ?? []).length, 2);
  assert.equal((markup.match(/data-testid="statement-open-chip"/g) ?? []).length, 1, "only the payment that brought unallocated money shows a chip - «Аванс 21 000 сум»");
  assert.ok(!markup.includes("перенесён"));
  const oneMonth = text(React.createElement(StatementTimeline, { statement, menuFor: () => [], withVoided: false, month: "2026-10" }));
  assert.ok(oneMonth.includes("Аванс 21 000 сум") && !oneMonth.includes("Сентябрь 2026") && !oneMonth.includes("Оплата № 17") && !oneMonth.includes("перенесён"));
  // 10.11 / 13.2: the three equalities of the rows against the summary, and the identity
  assert.deepEqual(L.statementChecks(statement), { identity: true, due: true, debt: true, advance: true });
  assert.deepEqual(L.openSums(statement), { due: 0, debt: 0, advance: 21000, paid: 0 });
  // write-off, refund and a corrected payment in the words of the owner
  const rows = statement.rows;
  const extra = { ...statement, rows: [
    rows[0],
    { ...rows[1], details: { ...rows[1].details, replaces_amount: 450000, replaces_receipt_no: 12 } },
    { seq: 5, date: "2026-09-25", type: "writeoff", title: "Прощено 40 000 сум — причина: болезнь · Рустам", debit: 0, credit: 40000, outflow: 0, balance_after: -229000, balance_text: null, void_reason: null, voided_at: null, voided_by_name: null, details: { ...rows[1].details, allocations: [], reason: "болезнь", created_by_name: "Рустам", method: null, note: null, receipt_no: null, payment_id: null, writeoff_id: "w1" } },
    { seq: 6, date: "2026-09-26", type: "refund", title: "Возврат", debit: 0, credit: 0, outflow: 21000, balance_after: -250000, balance_text: null, void_reason: null, voided_at: null, voided_by_name: null, details: { ...rows[1].details, allocations: [], reason: "ушёл", created_by_name: "Рустам", method: "cash", note: null, receipt_no: null, payment_id: null, refund_id: "r1" } },
  ] };
  const words = text(React.createElement(StatementTimeline, { statement: extra, menuFor: () => [], withVoided: false }));
  for (const part of ["исправлена: было 450 000", "Прощено 40 000 сум — причина: болезнь · Рустам", "прощено", "Возврат аванса — наличные · Рустам", "возврат", "−21 000"]) assert.ok(words.includes(part), part);
  assert.ok(extra.rows.length === 4);
  // a statement that does not add up says so on the screen
  const broken = { ...statement, summary: { ...statement.summary, paid: statement.summary.paid - 1000 } };
  assert.match(text(React.createElement(StatementHeader, { statement: broken })), /Не сходится: расхождение 1 000 сум/);
  // an empty account invites to act
  assert.ok(text(React.createElement(StatementTimeline, { statement: { ...statement, rows: [], upcoming: [] }, menuFor: () => [], withVoided: false })).includes("В выписке пока нет записей"));
  // cancelled records are listed with their reason only when asked for
  const voided = { ...statement, voided: [{ ...statement.rows[1], balance_after: null, voided_at: "2026-10-22T09:00:00", void_reason: "ошибка", voided_by_name: "Рустам" }] };
  assert.ok(text(React.createElement(StatementTimeline, { statement: voided, menuFor: () => [], withVoided: true })).includes("Отменено: ошибка · Рустам"));
  assert.ok(!text(React.createElement(StatementTimeline, { statement: voided, menuFor: () => [], withVoided: false })).includes("Отменено: ошибка"));
});


// ── the screens and their routes ────────────────────────────────────────────────────────────────

test("routes: the statement and the income report exist for the owner and the administrator", () => {
  for (const role of ["owner", "admin"]) {
    assert.match(read(`src/app/${role}/payments/statement/[id]/page.tsx`), new RegExp(`<StatementView paymentsHref="/${role}/payments" />`), role);
    assert.match(read(`src/app/${role}/payments/income/page.tsx`), new RegExp(`<IncomePage paymentsHref="/${role}/payments" studentProfileBasePath="/${role}/students" />`), role);
  }
  assert.equal(P.statementHref("/owner/payments/", "m 1"), "/owner/payments/statement/m%201");
  assert.equal(P.incomeHref("/admin/payments"), "/admin/payments/income");
  assert.equal(P.paymentsBaseOf("/owner/groups"), "/owner/payments");
});

test("the dialog: amount first, due block, live calculation from the server, an idempotency key, a method to choose", () => {
  const dialog = read("src/components/payments/payment-dialog.tsx");
  assert.match(dialog, /create: "Внести оплату",/); // 15Б.2: the title is the word of the button
  assert.match(dialog, /usePaymentPreview\(\{/);
  assert.match(dialog, /orgApi\.createPayment\(membership\.membership_id, \{ \.\.\.body, \.\.\.gate\.body, \.\.\.seen \}, idempotencyKey\.current\)/);          // + the list of debts the person saw (LEDGER-FREEZE Б1)
  assert.match(dialog, /orgApi\.replacePayment\(payment\.id, \{ \.\.\.body, reason, \.\.\.gate\.body \}, idempotencyKey\.current\)/);
  assert.match(dialog, /replace_payment_id: payment\.id/);
  assert.match(dialog, /failure\.kind === "duplicate"/); // a repeated send is not an error: the payment is there
  assert.match(dialog, /planView\(fresh, amountNow\)/); // the words come from the server's answer (the rows `money_rows`, else the sentence)
  assert.match(read("src/components/payments/plan-block.tsx"), /plan\.priceAhead\.join/); // D8 (the block moved out of the dialog: ALGO-82 size guard)
  assert.match(dialog, /<SegmentedControl[^>]*ariaLabelledBy="payment-method-label"/); // the methods are the shared radiogroup (INC-15)
  assert.match(read("src/components/ui/radio.tsx"), /role="radiogroup"/);
  assert.match(read("src/lib/payment-plan.ts"), /Прежняя запись будет отменена и останется в истории серым/); // UX pack №13: the sentence is a constant over the fields
  assert.match(read("src/lib/payment-plan.ts"), /Оплаты ученика в группе пересчитаются/); // the correction explains the re-allocation
  // no period pickers any more
  assert.doesNotMatch(dialog, /valid_from|valid_to|Оплачено до<|Период с|lessons_count/);
  // the business date, not the browser's, is today
  assert.match(dialog, /formatBusinessDate\(\)/);
  assert.doesNotMatch(dialog, /new Date\(/);
  // the void dialog explains it too
  assert.match(read("src/components/payments/payment-void-modal.tsx"), /Деньги группы распределятся заново/);
});

test("the list, the card and the statement: debt / advance shown, actions in «⋯», write-off and refund", () => {
  const page = read("src/components/payments/payments-page.tsx");
  // PAY-DUE 9.7: the sum is in the label («Долг N» / «К оплате N»), so no second line repeats it under the label in the list
  assert.doesNotMatch(page, /BalanceNote/);
  assert.match(page, /payLabel\(row, bucket\)/);
  assert.match(page, /data-testid="payment-row-statement"/); // IA audit F4: «Выписка» is an icon link of the row, not a menu item
  assert.doesNotMatch(page, /key: "statement"|key: "profile"/);
  assert.match(page, /canWriteOff\(row\)/);
  assert.match(page, /rowActionsOf\(row\)/); // PAY-TAILS Б2.2: the refund of an OPEN membership stays in the «⋯», of a closed one is a button of the row
  assert.match(page, /acts\.menuRefund/);
  assert.match(page, /incomeHref\(paymentsBase\)/); // «Поступления» is one click from «Оплаты»
  assert.match(page, /usePaymentsSummary\(\(state\) => state\.debtTotal\)/);
  assert.match(page, /usePaymentsSummary\(\(state\) => state\.dueTotal\)/);
  const card = read("src/components/payments/membership-payments.tsx");
  assert.match(card, /<BalanceNote row=\{row\} \/>/);
  assert.match(card, /href=\{statement\}/);
  assert.match(read("src/lib/membership-actions.ts"), /canWriteOff\(row\)/);
  assert.match(read("src/lib/membership-actions.ts"), /rowActionsOf\(row, archived\)\.menuRefund/);
  assert.match(read("src/lib/paytails.ts"), /canRefund\(row\)/);
  const statement = read("src/components/payments/statement-view.tsx");
  assert.match(statement, /aria-label="Куда пошли деньги"/); // every payment of the one history says where it went
  assert.doesNotMatch(statement, /window\.print\(\)|Printer|print:/); // the «Печать» button is gone (owner 23.10)
  assert.match(statement, /orgApi\.exportStatement\(/);
  assert.match(statement, /orgApi\.voidWriteoff\(/);
  assert.match(statement, /orgApi\.voidRefund\(/);
  assert.match(statement, /Не сходится: расхождение/);
  assert.doesNotMatch(statement, /"Всё сходится"|>Всё сходится</, "the green line is gone");
  // a bank statement: Дата | Операция | Стоимость | Оплачено | Остаток; alignment is pinned in inc13-statement.test.cjs
  assert.match(statement, /key: "date", header: "Дата"/);
  assert.match(statement, /header: "Стоимость"[\s\S]*header: "Оплачено"[\s\S]*header: "Остаток"/);
  // the month switcher: ‹ Октябрь 2026 › and the toggle «Все месяцы»; it opens on the current month (owner 23.10)
  assert.match(statement, /useState<StatementMonthChoice>\(\(\) => parseStatementMonth\(searchParams\?\.get\("month"\)\)\)/);
  assert.match(statement, />\s*Все месяцы\s*</);
  assert.match(statement, /aria-label="Предыдущий месяц"/);
  assert.doesNotMatch(statement, /type="date"/); // no date inputs any more
});


test("the dead code of the period form is gone", () => {
  const payments = read("src/lib/payments.ts");
  for (const dead of ["defaultValidFrom", "fixedDayChips", "billingPeriodStart", "billingPeriodEndOf", "addMonthMinusDay", "paymentFormDefaults", "buildQuoteQuery", "quotePrefill", "quoteCaption", "isPartialPeriod", "fixedDayFallbackFrom", "PARTIAL_PERIOD_BADGE", "MAX_PERIOD_DAYS", "MAX_LESSONS", "PaymentQuote"]) {
    assert.ok(!payments.includes(dead), dead);
  }
  assert.ok(!fs.existsSync(path.join(root, "src/lib/use-payment-quote.ts")));
  assert.ok(!fs.existsSync(path.join(root, "src/components/payments/payment-form-modal.tsx")));
  // what the design keeps for compatibility: the settings of the center and the old period label of legacy payments
  for (const kept of ["BILLING_DAY_RANGE", "paymentPeriodLabel", "PARTIAL_PERIOD_TAG", "paymentModelOf"]) assert.ok(payments.includes(kept), kept);
});

test("the summary store keeps the debt, the sum to pay and the advance of the center", () => {
  const { summaryToState } = require(path.join(root, "src/lib/payments-summary.ts"));
  const state = summaryToState({ as_of: "2026-10-21", expiring: 0, none: 0, active: 4, tracked_total: 7, period_mode: "calendar", advance_total: 21000, debt_total: 70000, debtors: 1, due_total: 30000, due_students: 2 });
  assert.deepEqual([state.debtTotal, state.dueTotal, state.advanceTotal, state.debtors, state.dueStudents], [70000, 30000, 21000, 1, 2]);
  const old = summaryToState({ as_of: "2026-10-21", expiring: 0, none: 0, active: 4, tracked_total: 7, period_mode: "calendar" });
  assert.deepEqual([old.debtTotal, old.dueTotal, old.advanceTotal, old.debtors], [0, 0, 0, null]);
});

test("settings: the start of the accounting is an owner's date with the impact of the dry run", () => {
  assert.ok(P.PAYMENTS_SCOPE_KEYS.includes("accounting_start_date"));
  assert.equal(P.validatePaymentSettings({ ...P.DEFAULT_PAYMENT_SETTINGS, accounting_start_date: "2026-13-40" }, "payments"), "Укажите дату начала учёта оплат");
  assert.equal(P.validatePaymentSettings({ ...P.DEFAULT_PAYMENT_SETTINGS, accounting_start_date: "2026-09-01" }, "payments"), null);
  assert.deepEqual(P.diffPaymentSettings({ ...P.DEFAULT_PAYMENT_SETTINGS, accounting_start_date: "2026-09-01" }, { ...P.DEFAULT_PAYMENT_SETTINGS, accounting_start_date: "2026-08-01" }, P.paymentsScopeKeys("payment_date")), { accounting_start_date: "2026-08-01" });
  const dry = fixture("settings_dry_run");
  assert.equal(dry.dry_run, true);
  assert.deepEqual(P.accountingStartImpactLines(dry.impact).map(plain), [
    "Долг изменится у 12 учеников: +5 400 000 сум",
    "Аванс изменится у 3 учеников: \u2212" + "1 200 000 сум",
  ]);
  assert.deepEqual(P.accountingStartImpactLines({ memberships_with_new_debt: 0, debt_delta: 0 }), ["Долг и аванс ни у кого не изменятся"]);
  assert.equal(P.validatePaymentSettings({ ...P.DEFAULT_PAYMENT_SETTINGS, accounting_start_date: "2019-12-31" }, "payments"), "Начало учёта оплат — не раньше 01.01.2020");
  // the server's refusal («Есть оплаты до этой даты») is shown under the field
  assert.match(read("src/components/payments/accounting-start-line.tsx"), /\{mine\?\.error && \(\s*<p role="alert" data-testid="accounting-start-failed" className="text-xs font-medium text-rose-700">\s*\{mine\.error\}/);      // 26.10: the line «ALGO ведёт оплаты…», the date opens with «Изменить»
  assert.equal(P.accountingStartImpactText(null), "");
  assert.equal(L.balanceView({ debt: 0, advance: 0 }).kind, "none");
  assert.match(read("src/components/payments/accounting-start-line.tsx"), /orgApi\.previewPaymentSettings\(/);
});
