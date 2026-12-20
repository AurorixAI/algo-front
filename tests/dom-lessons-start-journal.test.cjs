// ALGO-95 (screens) п.7а: the card of a student, «Зачислить» - when the probe fails the line under the sum says ONE sentence (not «Считаем…» and the failure at once).
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");
const E = require("./helpers/enrol-v2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
// ───────────────────────── п.7а
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const WORDS = "Не удалось посчитать, что изменится";
test("п.7а: «Зачислить» from the card of a student - the probe of the consequences fails while the sum is still being counted: ONE sentence about the failure with «Повторить», never «Считаем, что изменится…» beside it", LIMIT, async () => {
  const base = E.server();
  const slow = async (r) => {
    if (r.method === "POST" && /dry_run=true/.test(r.query)) {
      if (!r.body || !r.body.pay_from) return B503;      // the probe of the consequences
      await new Promise((resolve) => setTimeout(resolve, 5000));   // the sum is still counted
    }
    return base(r);
  };
  const run = await openPage(ctx.browser, "enrol-v2.entry.tsx", slow, { width: 1280, height: 900, today: E.TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", E.OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="assign-group-card"]');
  await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click();
  await run.page.waitForFunction((words) => document.body.innerText.includes(words), WORDS, { timeout: 8000 });
  const text = plain(await run.page.locator("body").innerText());
  assert.equal(text.split(WORDS).length - 1, 1, "the failure is said once");
  assert.doesNotMatch(text, /Считаем, что изменится/, "and the line «считаем» is not beside it");
  assert.equal(await run.page.getByRole("button", { name: "Повторить" }).count(), 1);
  await run.page.close();
});
