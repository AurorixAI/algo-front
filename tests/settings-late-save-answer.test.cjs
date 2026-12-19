// «Настройки центра» (spec 82 p.4): the answer of the save does not give the old value back to a field the person changed after pressing «Сохранить»;
// the message says only what went.  The real page, the answer held by the test.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const X = require("./helpers/paydue-fixture.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const saveButton = (page) => page.getByRole("button", { name: /^Сохранить$/ });

async function open(gate, puts) {
  const answer = (r) => {
    if (r.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    if (r.path === "/auth/org/payments/status") return { json: X.statusPage(r.query) };
    if (r.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (r.path === "/auth/org/settings/payments" && r.method === "PUT") {
      puts.push({ dry: isDry(r), body: r.body });
      if (isDry(r)) return { json: { ...X.SETTINGS, dry_run: true, pay_due_impact: X.impact(4, 0), pay_due_example: X.example(r.body?.pay_due_days ?? 5, 2) } };
      return gate.promise.then(() => ({ json: { ...X.SETTINGS, ...r.body, pay_due_example: null, updated_at: "2026-11-20T10:00:00" } }));
    }
    if (r.path === "/auth/org/settings/payments") return { json: X.SETTINGS };
    return null;
  };
  const run = await openPage(browser, "paydue.entry.tsx", answer, { width: 1280, height: 900 });
  await run.page.evaluate(([name, user, props]) => window.mount(name, user, props), ["settings", OWNER, { moneyAvailable: true }]);
  await run.page.waitForSelector('[data-testid="pay-due-block"]');
  return run;
}

test("10 sent, 7 typed while the save is on its way: the answer (10) does not bring 10 back; «Сохранить» stays on; the message says 10", async () => {
  const gate = deferred();
  const puts = [];
  const { page } = await open(gate, puts);
  await page.fill("#pay-due-days", "10");
  await page.waitForSelector('[data-testid="pay-due-impact"]');
  await saveButton(page).click();
  await page.waitForFunction(() => true);
  await page.fill("#pay-due-days", "7");
  gate.resolve();
  await page.waitForSelector("text=Срок оплаты — 10 дней");
  assert.equal(await page.inputValue("#pay-due-days"), "7", "the number typed after pressing is still in the field");
  // read AT ONCE, without waiting: a locator by the name «Сохранить» would wait out the 3 seconds of a lit «Сохранено» and pass
  const label = (await page.locator("button", { hasText: /^\s*(Сохранить|Сохранено|Сохранение\.\.\.)\s*$/ }).first().textContent()).trim();
  assert.equal(label, "Сохранить", "«Сохранено» is not lit: 7 is not saved");
  // §88 п.7: 7 is a new term - its calculation is on its way and the button waits for it (shut, with the caption); the answer of the calculation turns the button on
  await page.waitForSelector('[data-testid="pay-due-loading"]', { state: "detached" });
  assert.equal(await page.locator("button", { hasText: /^\s*(Сохранить|Сохранено|Сохранение\.\.\.)\s*$/ }).first().isDisabled(), false, "7 is not saved: the button is on (once 7 is counted)");
  assert.deepEqual(puts.filter((p) => !p.dry).at(-1), { dry: false, body: { pay_due_days: 10 } }, "only 10 went");
  await page.close();
});

test("nothing typed after pressing: the answer is taken as before (the field holds the saved value)", async () => {
  const gate = deferred();
  const { page } = await open(gate, []);
  await page.fill("#pay-due-days", "10");
  await page.waitForSelector('[data-testid="pay-due-impact"]');
  await saveButton(page).click();
  gate.resolve();
  await page.waitForSelector("text=Срок оплаты — 10 дней");
  assert.equal(await page.inputValue("#pay-due-days"), "10");
  assert.equal((await page.locator("button", { hasText: /^\s*(Сохранить|Сохранено|Сохранение\.\.\.)\s*$/ }).first().textContent()).trim(), "Сохранено", "nothing typed after pressing: «Сохранено» is lit, at once");
  await page.close();
});
