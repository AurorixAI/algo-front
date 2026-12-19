// Spec 86 п.5 (LESSONS 302): an answer whose BODY cannot be read (the line cut on the body - `TypeError`; a body that is no JSON - `SyntaxError`; the import's text body) is `ApiError(0)`: «no answer», the same as a cut line before the answer.
// For a WRITE this means «the outcome is unknown»: the import looks at the file again («Запись могла пройти»), a payment keeps its key for the repeat; nothing is repeated by itself.  A cancel stays a cancel.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const dialog = (page) => page.locator('[role="dialog"]');
const COMMIT = "Подтвердить импорт";
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const NOT_ON_SCREEN = /network error|TypeError|SyntaxError|Unexpected token|непонятно/i;

async function openImport(answer, width = 1280) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  run.page.setDefaultTimeout(15000);
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
/** The line is cut while the body of the answer for `pathPart` is read (the headers came). */
const cutBodyOf = (page, pathPart) => page.evaluate((part) => {
  const real = window.fetch;
  window.fetch = async (...args) => {
    const response = await real(...args);
    if (new RegExp(part).test(String(args[0]))) { response.text = async () => { throw new TypeError("network error"); }; response.json = async () => { throw new TypeError("network error"); }; }
    return response;
  };
}, pathPart);

for (const how of ["body is no JSON (200 + html)", "line cut while the body is read"]) {
  for (const width of [1280, 375]) {
    test(`spec 86 п.5 import (${width}): the WRITE answered with ${how} - «Связь прервалась… проверяем файл», the file is looked at again, one write only, no «network error» on the screen`, async () => {
      const stand = Q.writeStand(Q.load("preview_s5_answered"), undefined, { commit: (st) => { st.start(); return how.startsWith("body") ? { status: 200, raw: "<html>login</html>" } : { json: { ok: true } }; } });
      const { page, calls } = await openImport(stand.answer, width);
      if (!how.startsWith("body")) await cutBodyOf(page, "import/commit");
      const before = calls.filter((c) => c.path === "/auth/org/import/preview").length;
      await commitButton(page).click();
      await page.waitForFunction(() => document.querySelector('[data-testid="import-commit-lost"], [data-testid="import-commit-busy"]'));
      await page.waitForTimeout(500);
      assert.equal(calls.filter((c) => c.path === "/auth/org/import/commit").length, 1, "the write is never repeated by itself");
      assert.ok(calls.filter((c) => c.path === "/auth/org/import/preview").length > before, "the file is looked at again («проверяем, что записалось»)");
      assert.doesNotMatch(plain(await dialog(page).innerText()), NOT_ON_SCREEN);
      await page.close();
    });
  }
}

// ── the library itself: every client reads the body of an OK answer through ONE reader ───────────────────────────────────────────────────────────────────────────
const env = require("./helpers/money1-env.cjs");
const answerWith = (read) => ({ ok: true, status: 200, headers: new Map([["content-type", "application/json"]]), json: read, text: read });
async function writeWith(read, send) {
  const original = global.fetch;
  const calls = [];
  global.fetch = async (url, init = {}) => { calls.push({ url: String(url), method: init.method || "GET", key: init.headers?.["Idempotency-Key"] }); return answerWith(read); };
  try {
    return { calls, outcome: await send(env.lib("api.ts").orgApi).then((value) => ({ value }), (error) => ({ error })) };
  } finally { global.fetch = original; }
}
const PAYMENT = { amount: 100000, method: "cash", paid_on: "2026-11-27" };
test("spec 86 п.5 api: a PAYMENT answered with a cut body (TypeError) or a body that is no JSON (SyntaxError) is ApiError 0 - one request, no repeat of its own, the key is the one the dialog gave", async () => {
  for (const read of [async () => { throw new TypeError("network error"); }, async () => { throw new SyntaxError("Unexpected token < in JSON"); }]) {
    const { calls, outcome } = await writeWith(read, (api) => api.createPayment("m1", PAYMENT, "key-1"));
    assert.equal(outcome.error?.status, 0, "the outcome is unknown: no answer");
    assert.equal(outcome.error?.message, "Сервис ответил непонятно. Повторите попытку.");
    assert.equal(calls.length, 1, "nothing is repeated by itself");
    assert.equal(calls[0].key, "key-1");
  }
});
test("spec 86 п.5 api: the import's write (text body) - a cut body and garbage are status 0, not the status of the answer; an empty body is `null`; a cancel stays a cancel", async () => {
  const file = new File(["x"], "import.xlsx");
  for (const read of [async () => { throw new TypeError("network error"); }, async () => "<html>login</html>"]) {
    const { outcome } = await writeWith(read, (api) => api.importCommit(file));
    assert.equal(outcome.error?.status, 0);
    assert.doesNotMatch(String(outcome.error?.message), /network error/);
  }
  assert.equal((await writeWith(async () => "", (api) => api.importCommit(file))).outcome.value, null);
  const abort = await writeWith(async () => { throw new DOMException("aborted", "AbortError"); }, (api) => api.createPayment("m1", PAYMENT, "key-1"));
  assert.equal(abort.outcome.error?.name, "AbortError", "a cancelled request stays a cancel");
});
test("spec 86 п.5 api: a read (GET) with an unreadable body is the same ApiError 0; a good body is returned as before", async () => {
  const bad = await writeWith(async () => { throw new SyntaxError("x"); }, (api) => api.getPaymentSettings());
  assert.equal(bad.outcome.error?.status, 0);
  const good = await writeWith(async () => ({ period_mode: "calendar" }), (api) => api.getPaymentSettings());
  assert.equal(good.outcome.value?.period_mode, "calendar");
});

// ── the recount of the plan (a READ that follows an answer of the person): words in Russian, «Повторить», the button of the write is shut ────────────────────────
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
for (const how of ["200 + html", "line cut while the body is read"]) {
  test(`spec 86 п.5 import recount: ${how} - the words are ours (no «network error»), «Повторить» stands, the write is shut`, async () => {
    const sample = Q.load("preview_s2_matches");
    const shortRow = sample.review.filter((x) => x.view === "short")[0];
    let fail = false;
    const { page } = await openImport((request) => (request.path === "/auth/org/import/preview" ? (fail && Q.decisionsOf(request) && how.startsWith("200") ? { status: 200, raw: "<html>" } : { json: sample }) : null));
    if (!how.startsWith("200")) {
      await page.evaluate(() => { const real = window.fetch; window.fetch = async (...a) => { const r = await real(...a); if (window.__cut && /import\/preview/.test(String(a[0]))) { r.text = async () => { throw new TypeError("network error"); }; } return r; }; window.__cut = true; });
    }
    fail = true;
    await page.locator(`[data-testid="import-short"][data-row="${shortRow.row}"]`).getByRole("radio", { name: new RegExp(`^${esc(shortRow.second.options[1].label)}( — |$)`) }).click();
    await page.waitForSelector('[data-testid="import-recalc-error"]');
    const words = plain(await page.locator('[data-testid="import-recalc-error"]').innerText());
    assert.doesNotMatch(words, NOT_ON_SCREEN);
    assert.match(words, /[а-яА-Я]/);
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 1);
    assert.equal(await commitButton(page).isDisabled(), true);
    await page.close();
  });
}
