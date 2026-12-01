// FRONT-TAILS-2 FIX2 (the walk of stage M32, 02.12): two points of artifacts/analysis/FRONT_TAILS2_FIX2.md. One test per point (red before the fix).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { answer, WORLD_DAY, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const KIND = /\/attendance\/cancellation-kind$/;
const dry = (r) => /dry_run=true/.test(r.query) || (r.body && r.body.dryRun === true);
const GENERAL = /появится или исчезнет/;

async function openSheet(srv, { width = 1280, props = {}, today = "2026-11-26" } = {}) {
  const run = await openPage(ctx.browser, "money.entry.tsx", srv, { width, height: width === 375 ? 800 : 900, today });
  await run.page.evaluate(([who, p]) => window.mount("sheet", who, p), [OWNER, props]);
  await run.page.waitForSelector('[role="dialog"]');
  return run;
}

// ── 1: the windows of a return name the GROUP, not the topic of the lesson ──
for (const width of [1280, 375]) {
  test(`1 (${width}) the sheet of a lesson with the topic «Математика» in the group «М20Б»: «Вернуть урок …?» says «М20Б · 16:00–17:00», «Вернуть на отметку?» says «М20Б · пт, 20 ноября · 16:00–17:00»; the title of the sheet is not changed`, async () => {
    for (const [action, button, want] of [["returnHeld", "sheet-return-held", "М20Б · 16:00–17:00"], ["returnReview", "sheet-return-review", "М20Б · пт, 20 ноября · 16:00–17:00"]]) {
      const run = await openSheet((r) => (r.method === "POST" && /\/(attendance\/)?return/.test(r.path) ? { json: answer("dry_run_return_payroll") } : null),
        { width, props: { actions: [action], kind: "centre", lesson: { status: "held" }, title: "Математика", groupName: "М20Б" } });
      const { page } = run;
      assert.ok(plain(await page.locator('[role="dialog"]').first().textContent()).includes("Математика"), "the sheet itself keeps the topic as its title");
      await page.click(`[data-testid="${button}"]`);
      await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length >= 2);
      const dialog = plain(await page.locator('[role="dialog"]').last().textContent());
      await page.waitForTimeout(600);
      await shot(page, `fix2-1-${action}`, { asIs: true });
      assert.ok(dialog.includes(want), `${action}: ${dialog.slice(0, 160)}`);
      assert.ok(!dialog.includes("Математика"), `${action}: the topic is not in the window: ${dialog.slice(0, 160)}`);
      await page.close();
    }
  });
}

// ── 2: the general sentence does not repeat the sums of the server ──
const BACK = answer("c1_window_other_direction");   // holiday -> centre, with `centre_text`
const probe = (state) => (r) => {
  if (r.method === "PUT" && KIND.test(r.path) && dry(r)) return state.fail ? { status: 500, json: { detail: { code: "INTERNAL", message: "x" } } } : { json: BACK };
  return null;
};
for (const width of [1280, 375]) {
  test(`2 (${width}) «Изменить причину»: under «По вине центра» the sums of the server are shown - the general sentence is NOT; while the probe loads / after it failed - it stays`, async () => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const state = {};
    const server = probe(state);
    const run = await openPage(ctx.browser, "money.entry.tsx", async (r) => { if (r.method === "PUT" && KIND.test(r.path) && dry(r)) await gate; return server(r); }, { width, height: width === 375 ? 800 : 900, today: "2026-11-26" });
    const { page } = run;
    await page.evaluate(([who, p]) => window.mount("sheet", who, p), [OWNER, { actions: [], kind: "holiday" }]);
    await page.waitForSelector('[role="dialog"]');
    await page.click('[data-testid="sheet-change-kind"]');
    await page.waitForSelector('[data-testid="cancellation-kind-students-loading"]');
    assert.ok(GENERAL.test(plain(await page.textContent('[data-testid="sheet-kind-form"]'))), "loading: the general sentence stays");
    release();
    await page.waitForSelector('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]');
    const text = plain(await page.textContent('[data-testid="sheet-kind-form"]'));
    assert.ok(text.includes(plain(BACK.centre_text)), "the server's sums are shown");
    assert.ok(!GENERAL.test(text), `the general sentence repeats the sums: ${text.slice(0, 200)}`);
    await shot(page, "fix2-2-centre", { asIs: true });
    await page.close();
  });
}
test("2 «Изменить причину»: the probe failed - the neutral line and the general sentence stay", async () => {
  const run = await openSheet(probe({ fail: true }), { props: { actions: [], kind: "holiday" } });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="money-effects-retry"]', { timeout: 15000 });
  assert.ok(GENERAL.test(plain(await page.textContent('[data-testid="sheet-kind-form"]'))));
  await page.close();
});
test("2 «Изменить причину», the direction «Праздник»: the window names the sums of the server (the removal block) - no general sentence", async () => {
  const run = await openSheet((r) => (r.method === "PUT" && KIND.test(r.path) && dry(r) ? { json: answer("c1_window_removed_three") } : null), { props: { actions: [], kind: "centre" } });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="kind-removal"]');
  assert.ok(!GENERAL.test(plain(await page.textContent('[data-testid="sheet-kind-form"]'))));
  await page.close();
});
