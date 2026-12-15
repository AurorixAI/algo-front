// READY-1 ALGO-80 S-X3 (SPEC 70.2.4): the refusals of the calculation of a payment that the person can never meet are gone from `money-preview.ts` (`AMOUNT_RANGE`, `PAID_ON_RANGE`: the window checks the sum and the date before it asks,
// and they are not refusals «in words»); the only refusal that depends on the typed data is `BACKDATE_OWNER_ONLY`.  The phrase of the off button «Внести оплату сейчас нельзя — причина указана выше» is NOT dead: the 403 without a code
// (a role that lost the money right while the window was open) reaches it - the test below plays that road through the REAL window.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const ts = require("typescript");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { toshmatovPreview, TOSHMATOV } = require("./helpers/stage-numbers.cjs");

require("./helpers/money1-env.cjs");
require.extensions[".ts"] ||= (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const ctx = setup(test);

test("70.2.4 A: only the date of a record depends on the typed data; the sum and the date out of range are not refusals of the calculation", () => {
  const source = fs.readFileSync(require.resolve("../src/lib/money-preview.ts"), "utf8");
  assert.match(source, /REFUSED_BY_ENTERED_DATA = new Set\(\["BACKDATE_OWNER_ONLY"\]\)/, "one code is left");
  assert.doesNotMatch(source.replace(/\/\*[\s\S]*?\*\//g, ""), /AMOUNT_RANGE|PAID_ON_RANGE/, "no unreachable code outside the comment");
});

for (const width of [1280, 375]) {
  test(`(${width}) 70.2.4 B: a refusal with no way out (403 «Нет доступа к оплатам», no code) - the off button says «Внести оплату сейчас нельзя — причина указана выше»`, async () => {
    const run = await openPage(ctx.browser, "money.entry.tsx", (r) => {
      if (r.method === "GET" && r.path === "/auth/org/memberships/m1/payments/preview") {
        if (/amount=5000(&|$)/.test(r.query)) return { status: 403, json: { detail: "Нет доступа к оплатам" } };
        return { json: toshmatovPreview(Number(/amount=(\d+)/.exec(r.query)?.[1]) || null) };
      }
      return null;
    }, { width, height: width === 375 ? 812 : 900, today: "2026-12-15" });
    await run.page.evaluate(([u, membership]) => window.mount("till", u, { membership }), [{ role: "admin", org_role: "admin" }, TOSHMATOV]);
    await run.page.waitForSelector("#payment-amount");
    await run.page.fill("#payment-amount", "5000");
    await run.page.click('[data-testid="payment-methods"] >> text=Наличные');
    await run.page.waitForSelector('[data-testid="payment-calc"] [role="alert"]');
    assert.equal(plain(await run.page.textContent('[data-testid="payment-blocker"]')), "Внести оплату сейчас нельзя — причина указана выше");
    await run.page.close();
  });
}
