// ALGO-82 (R1C_PAYMENTS_SPEC 14.5): the window «Внести оплату» sends the PAIR its calculation showed (`due.unpaid`, `due.advance`); a 409 `BALANCE_CHANGED` keeps the window open with the existing
// calm sentence («Счёт изменился…») and the words of the server under it, the window asks its calculation AGAIN (the amount it put in by itself is replaced, the amount the person typed stays), the
// key of the request is the same, the list behind is read again with `fresh=1`; without a calculation «Внести» is off.  Headless Chromium (the same harness as `dom-r1c-payments-net`).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { fixture } = require("./helpers/dom-answers.cjs");
const { toshmatovPreview } = require("./helpers/stage-numbers.cjs");
const X = require("./helpers/paydue-fixture.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const plain = (text) => (text ?? "").replace(/[\s  ]+/g, " ").trim();
const LONG_NAME = "Абдурахмонов-Мухаммедалиев Шахзодбек Нурмухаммадович";
const PAYER = { ...X.LOLA, membership_id: "m1", student_name: "Тошматов Бобур" };
const WORDS = "Сумма изменилась — обновите: было 1 200 000 сум, сейчас 900 000 сум";

/** The server: the calculation of the window (1 200 000, and 900 000 once `world.changed`), the write (refused once with `BALANCE_CHANGED` when `world.refuse`). */
function makeServer(world) {
  return (request) => {
    const q = new URLSearchParams(request.query);
    if (request.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    if (request.path === "/auth/org/payments/status") {
      const page = X.statusPage(request.query);
      if (q.get("bucket") === "debtors" && q.get("limit") === "50") page.items = [world.long ? { ...PAYER, student_name: LONG_NAME } : PAYER, X.LOLA];
      page.tab_counts = null;
      return { json: page };
    }
    if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (request.path === "/auth/org/members") return { json: [{ user_id: "t1", org_role: "teacher", first_name: "Карим", last_name: "Каримов" }] };
    if (request.method === "GET" && request.path === "/auth/org/memberships/m1/payments/preview") {
      world.previews = (world.previews ?? 0) + 1;
      if (world.noCalculation) return { status: 503, headers: { "retry-after": "1" }, json: { detail: "Сервис занят, повторите через секунду" } };
      const base = toshmatovPreview(Number(/amount=(\d+)/.exec(request.query)?.[1]) || null);
      return { json: world.changed ? { ...base, due: { ...base.due, unpaid: 900000, debt_amount: 500000 }, suggested_amount: 900000 } : base };
    }
    if (request.method === "POST" && request.path === "/auth/org/memberships/m1/payments") {
      if (world.refuse) {
        world.refuse = false;
        world.changed = true;
        return { status: 409, json: { detail: { code: "BALANCE_CHANGED", message: WORDS, debt: 900000, advance: 0 } } };
      }
      return { status: 201, json: fixture("e1_create_300000") };
    }
    return null;
  };
}
async function open(world, { width = 1280, height = 900 } = {}) {
  const ctx = await openPage(browser, "paydue.entry.tsx", makeServer(world), { width, height });
  await ctx.page.evaluate(([n, user, props]) => window.mount(n, user, props), ["payments", OWNER, { search: "bucket=debtors" }]);
  await ctx.page.waitForSelector('[data-testid="pay-label"]');
  return ctx;
}
const writes = (calls) => calls.filter((c) => c.method === "POST" && /\/memberships\/m1\/payments$/.test(c.path) && !/dry_run/.test(c.query));
const lists = (calls) => calls.filter((c) => c.method === "GET" && c.path === "/auth/org/payments/status" && /limit=50/.test(c.query));
const amountOf = async (page) => plain(await page.inputValue("#payment-amount"));
async function openDialog(page, typed = null) {
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  await page.waitForSelector("#payment-amount");
  if (typed === null) await page.waitForFunction(() => /1\s?200\s?000/.test(document.querySelector("#payment-amount").value.replace(/ /g, " ")));
  else await page.fill("#payment-amount", typed);
  await page.click('[data-testid="payment-methods"] >> text=Наличные');
}
const enabled = (page) => page.waitForFunction(() => { const b = document.querySelector('button[form="payment-form"]'); return b && !b.disabled; });

test("14.5: «Внести» sends the pair of the calculation the window showed (`due.unpaid`, `due.advance`), with the key of the opening", async () => {
  const world = {};
  const { page, calls } = await open(world);
  await openDialog(page);
  await enabled(page);
  await page.click('button[form="payment-form"]');
  await page.waitForFunction(() => !document.querySelector("#payment-amount"));
  assert.equal(writes(calls).length, 1);
  assert.equal(writes(calls)[0].body.expected_unpaid, 1200000);
  assert.equal(writes(calls)[0].body.expected_advance, 0);
  assert.match(writes(calls)[0].headers["idempotency-key"], /^[0-9a-f-]{36}$/);
  await page.close();
});

test("14.5: «сумма изменилась» - the window STAYS, the calm sentence with the server's words is on top, the calculation is asked again, the amount the window put in is replaced, the key is the same, the list is read with fresh=1, the second press sends the new pair", async () => {
  const world = { refuse: true };
  const { page, calls } = await open(world);
  await openDialog(page);
  await enabled(page);
  const listsBefore = lists(calls).length;
  const previewsBefore = world.previews;
  await page.click('button[form="payment-form"]');
  await page.waitForSelector('[data-testid="balance-stale"]');
  // the sentence and the words of the server are visible at once, in the window, above the amount
  assert.match(plain(await page.locator('[data-testid="balance-stale"]').innerText()), /Счёт изменился, пока окно было открыто\./);
  assert.equal(plain(await page.locator('[data-testid="balance-stale-detail"]').innerText()), plain(WORDS));
  const [noteBox, amountBox] = await Promise.all([page.locator('[data-testid="balance-stale"]').boundingBox(), page.locator("#payment-amount").boundingBox()]);
  assert.ok(noteBox.y < amountBox.y, "the sentence is above the amount");
  // the numbers again, the auto amount replaced (1 200 000 -> 900 000), the window did not close, nothing else was written
  await page.waitForFunction(() => /^900\s?000$/.test(document.querySelector("#payment-amount")?.value.replace(/ /g, " ") ?? ""));
  assert.ok(world.previews > previewsBefore, "the calculation was asked again");
  assert.equal(writes(calls).length, 1);
  await page.waitForFunction((n) => true, listsBefore);
  assert.ok(lists(calls).length > listsBefore && /(^|&)fresh=1(&|$)/.test(lists(calls).at(-1).query), "the list behind is read again with fresh=1");
  await enabled(page);
  await page.click('button[form="payment-form"]');
  await page.waitForFunction(() => !document.querySelector("#payment-amount"));
  const [first, second] = writes(calls);
  assert.equal(second.body.expected_unpaid, 900000);
  assert.equal(second.body.expected_advance, 0);
  assert.equal(second.body.amount, 900000);
  assert.equal(second.headers["idempotency-key"], first.headers["idempotency-key"], "the same key of the opening");
  await page.close();
});

test("14.5: the amount the PERSON typed stays after the refusal (the numbers around it are new)", async () => {
  const world = { refuse: true };
  const { page, calls } = await open(world);
  await openDialog(page, "300000");
  await enabled(page);
  const previewsBefore = world.previews;
  await page.click('button[form="payment-form"]');
  await page.waitForSelector('[data-testid="balance-stale"]');
  const end = Date.now() + 8000;
  while (!(world.previews > previewsBefore) && Date.now() < end) await new Promise((r) => setTimeout(r, 40));
  assert.ok(world.previews > previewsBefore, "the calculation was asked again");
  await enabled(page);
  assert.match(await amountOf(page), /^300\s?000$/);
  await enabled(page);
  await page.click('button[form="payment-form"]');
  await page.waitForFunction(() => !document.querySelector("#payment-amount"));
  assert.deepEqual(writes(calls).map((c) => [c.body.amount, c.body.expected_unpaid]), [[300000, 1200000], [300000, 900000]]);
  await page.close();
});

test("14.5: without a calculation («сервер занят») «Внести» is off and nothing is sent", async () => {
  const world = { noCalculation: true };
  const { page, calls } = await open(world);
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  await page.waitForSelector("#payment-amount");
  await page.fill("#payment-amount", "300000");
  await page.click('[data-testid="payment-methods"] >> text=Наличные');
  await page.waitForSelector('[data-testid="payment-calc"] [role="alert"]', { timeout: 12000 });
  assert.equal(await page.locator('button[form="payment-form"]').isDisabled(), true);
  await page.locator('button[form="payment-form"]').click({ force: true }).catch(() => {});
  assert.equal(writes(calls).length, 0);
  await page.close();
});

test("14.5: the window with the sentence «сумма изменилась» at 1280 and 375 (usual and long names): visible at once, nothing leaves its box", async () => {
  const shot = async (page, name) => { if (process.env.R1C_SHOTS) await page.screenshot({ path: path.join(process.env.R1C_SHOTS, name), fullPage: false }); };
  for (const [width, height] of [[1280, 900], [375, 812]]) {
    for (const long of [false, true]) {
      const world = { refuse: true, long };
      const { page } = await open(world, { width, height });
      await openDialog(page);
      await enabled(page);
      await page.click('button[form="payment-form"]');
      await page.waitForSelector('[data-testid="balance-stale-detail"]');
      await page.waitForFunction(() => /^900\s?000$/.test(document.querySelector("#payment-amount")?.value.replace(/ /g, " ") ?? ""));
      const box = await page.locator('[data-testid="balance-stale"]').boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${width}: the sentence is on the screen without scrolling`);
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual(probe.bad, [], `${width}${long ? " long" : ""}: ${probe.bad.join(" | ")}`);
      assert.ok(probe.scroll <= 0, `${width}${long ? " long" : ""}: sideways scroll ${probe.scroll}`);
      await shot(page, `payment-stale-${width}${long ? "-long" : ""}.png`);
      await page.close();
    }
  }
});
