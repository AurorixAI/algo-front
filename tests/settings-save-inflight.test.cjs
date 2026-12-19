// Spec 85: a write of the settings that is on its way keeps «Сохранение…» and a shut button; what the person types after the press stays in the form, and the answer opens «Сохранить» again (not «Сохранено»).
// The second press never sends a second write beside the first one.  The real page «Настройки», the server answered through `route`.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const SETTINGS = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12, excuse_deadline_days: 2, excuse_deadline_lessons: 1 };
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

test("spec 85 settings: typing while the write goes keeps «Сохранение…» and the shut button; no second write; the answer opens «Сохранить» with the typed value kept", async () => {
  const gate = deferred();
  const run = await openPage(ctx.browser, "regime-preview.entry.tsx", async (r) => {
    if (r.path !== "/auth/org/settings/payments") return null;
    if (r.method === "GET") return { json: SETTINGS };
    if (r.method === "PUT") { await gate.promise; return { json: { ...SETTINGS, ...r.body } }; }
    return null;
  }, { width: 1280, height: 900 });
  const { page, calls } = run;
  await page.evaluate(() => window.mount("settings", { role: "owner", org_role: "owner" }, { section: "attendance" }));
  await page.waitForSelector("#payments-excuse-days");
  await page.fill("#payments-excuse-days", "3");
  const button = page.locator('button:has-text("Сохранить")').first();
  await button.click();
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => /Сохранение/.test(b.textContent ?? "")));
  // typing while the write is on its way
  await page.fill("#payments-excuse-lessons", "2");
  const inFlight = page.locator('button:has-text("Сохранение")');
  assert.equal(await inFlight.count(), 1, "«Сохранение…» is still there right after the typing");
  assert.equal(await inFlight.first().isDisabled(), true, "the button is shut right after the typing (no wait of three seconds)");
  await inFlight.first().click({ force: true }).catch(() => undefined);
  await page.keyboard.press("Enter");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 250)));
  assert.equal(calls.filter((c) => c.method === "PUT").length, 1, "one write on its way - not a second one beside it");
  gate.resolve();
  await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => /^\s*Сохранить\s*$/.test(x.textContent ?? "")); return b && !b.disabled; });
  assert.equal(await page.locator('button:has-text("Сохранено")').count(), 0, "the form is NOT saved: a field was changed after the press");
  assert.equal(await page.inputValue("#payments-excuse-lessons"), "2", "what was typed after the press stays");
  assert.equal(await page.inputValue("#payments-excuse-days"), "3");
  await page.close();
});
