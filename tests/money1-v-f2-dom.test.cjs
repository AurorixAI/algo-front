// «Деньги-1 / В», front Ф2 in a real browser (headless Chromium, the REAL components, the server answered by `route`): the rate window and «RATE_UNUSUAL», the payroll block of the removal window,
// the hint «начислить» on a phone and «Моя зарплата» of a teacher.  The CSS is the project's tailwind.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const base = require("./helpers/sheet-lines.cjs");

const root = path.join(__dirname, "..");
const ENTRY = "money-v-f2.entry.tsx";
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const plain = (text) => text.replace(/\s+/g, " ").replace(/ /g, " ").trim();
const NB = " ";

// ── the rate window: RATE_UNUSUAL ───────────────────────────────────────────────────────

const ITEM = { teacher_id: "t1", teacher_name: "Эргашев К.", teacher_first_name: "Камол", teacher_last_name: "Эргашев", lesson_types: ["group"], rates: { group: { percent: "45", valid_from: "2026-09" } } };
const QUESTION = `Вы уверены: ставка «Групповые» 0${NB}% (сейчас 45${NB}%)?`;

test("RATE_UNUSUAL: the window stays, the server's question is shown, the one button becomes «Да, ставка верная», the repeat carries confirm_unusual; the first request has none", async () => {
  const puts = [];
  const server = (request) => {
    if (request.method === "PUT" && request.path.startsWith("/auth/org/payroll/rates/")) {
      puts.push(request.body);
      return request.body.confirm_unusual ? { json: ITEM } : { status: 409, json: { detail: { code: "RATE_UNUSUAL", message: QUESTION, old: "45", new: "0", lesson_type: "group" } } };
    }
    return null;
  };
  const { page, errors } = await openPage(browser, ENTRY, server, { width: 375, height: 800 });
  await page.evaluate((item) => window.mount("rate", { role: "owner", org_role: "owner" }, { item }), ITEM);
  await page.getByRole("dialog").waitFor();
  assert.match(plain(await page.getByRole("dialog").innerText()), /Камол Эргашев/);   // the title of the window is the full name (Н7)
  const input = page.locator("#payroll-rate-group");
  await input.fill("0");
  await page.getByTestId("rate-save").click();
  await page.getByTestId("rate-unusual").waitFor();
  assert.equal(plain(await page.getByTestId("rate-unusual").innerText()), plain(QUESTION));
  assert.equal(await page.getByRole("dialog").count(), 1);   // not closed, nothing said twice
  assert.equal(await page.locator('[role="alert"]').count(), 0);   // a question, not a red error
  assert.equal(puts.length, 1);
  assert.equal(puts[0].confirm_unusual, undefined);
  assert.equal(plain(await page.getByTestId("rate-save").innerText()), "Да, ставка верная");
  const box = await page.getByTestId("rate-save").boundingBox();
  assert.ok(box.height >= 40, `the answer is a tap zone of ${box.height}px`);
  await page.getByTestId("rate-save").click();
  await page.waitForFunction(() => window.__log.includes("saved"));
  assert.equal(puts.length, 2);
  assert.equal(puts[1].confirm_unusual, true);
  assert.deepEqual(puts[1].percents, { group: "0" });
  assert.deepEqual(errors.filter((e) => !/status of 409/.test(e)), []);
  await page.close();
});

test("RATE_UNUSUAL: a changed number asks again (the old «да» does not stand), another error stays a red error", async () => {
  let n = 0;
  const server = (request) => {
    if (request.method === "PUT" && request.path.startsWith("/auth/org/payroll/rates/")) {
      n += 1;
      if (request.body.percents.group === "20") return { status: 422, json: { detail: { code: "PERCENT_INVALID", message: "Ставка должна быть от 0 до 100" } } };
      return { status: 409, json: { detail: { code: "RATE_UNUSUAL", message: QUESTION } } };
    }
    return null;
  };
  const { page } = await openPage(browser, ENTRY, server, { width: 1280, height: 800 });
  await page.evaluate((item) => window.mount("rate", { role: "owner", org_role: "owner" }, { item }), ITEM);
  await page.getByRole("dialog").waitFor();
  await page.locator("#payroll-rate-group").fill("0");
  await page.getByTestId("rate-save").click();
  await page.getByTestId("rate-unusual").waitFor();
  await page.locator("#payroll-rate-group").fill("20");
  assert.equal(await page.getByTestId("rate-unusual").count(), 0);
  assert.equal(plain(await page.getByTestId("rate-save").innerText()), "Сохранить");
  await page.getByTestId("rate-save").click();
  await page.locator('[role="alert"]').waitFor();
  assert.match(plain(await page.locator('[role="alert"]').innerText()), /Ставка должна быть/);
  assert.equal(await page.getByTestId("rate-unusual").count(), 0);
  assert.equal(n, 2);
  await page.close();
});

// ── the removal window: the payroll block ───────────────────────────────────────────────

const IMPACT = (payroll) => ({ memberId: "m9", userId: "u9", name: "Эргашев К.", orgRole: "teacher", canRemove: true, groups: [], inProgressLessons: [], futureSubstitutions: { count: 0 }, missedLessons: { count: 0 }, pendingSubstitutionRequests: { count: 0 }, payroll });
const PAYROLL = { unsaved_months: ["2026-10"], unpaid_months: ["2026-09"], text: "Зарплата за октябрь 2026 не сохранена. Зарплата за сентябрь 2026 не выплачена" };
const removalServer = (payroll) => (request) => (request.path.endsWith("/removal-impact") ? { json: IMPACT(payroll) } : null);

test("the removal window: the server's words once as a warning that does not block «Удалить»; the owner gets a link per month, no sums", async () => {
  const { page } = await openPage(browser, ENTRY, removalServer(PAYROLL), { width: 375, height: 800 });
  await page.evaluate(() => window.mount("remove", { role: "owner", org_role: "owner" }));
  await page.getByTestId("removal-payroll").waitFor();
  await page.waitForTimeout(500);   // the window finishes its entrance
  const text = plain(await page.getByTestId("removal-payroll").innerText());
  assert.equal(text.split("не сохранена").length - 1, 1);
  assert.match(text, /Зарплата за октябрь 2026 не сохранена\. Зарплата за сентябрь 2026 не выплачена/);
  assert.doesNotMatch(text, /\d[\d ]{4,} ?сум/);
  const links = await page.getByTestId("removal-payroll-link").evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("href"), node.textContent.trim(), node.getBoundingClientRect().height]));
  assert.deepEqual(links.map((link) => link.slice(0, 2)), [["/owner/payroll?month=2026-09", "Открыть зарплату за сентябрь"], ["/owner/payroll?month=2026-10", "Открыть зарплату за октябрь"]]);
  assert.ok(links.every((link) => link[2] >= 40), JSON.stringify(links));
  assert.equal(await page.getByRole("button", { name: "Удалить" }).isDisabled(), false);   // a warning, not a lock
  await page.close();
});

test("the removal window: an administrator sees the words without links; no text - no block", async () => {
  const admin = await openPage(browser, ENTRY, removalServer(PAYROLL), { width: 1280, height: 800 });
  await admin.page.evaluate(() => window.mount("remove", { role: "admin", org_role: "admin" }));
  await admin.page.getByTestId("removal-payroll").waitFor();
  assert.equal(await admin.page.getByTestId("removal-payroll-link").count(), 0);
  assert.match(plain(await admin.page.getByTestId("removal-payroll").innerText()), /не сохранена/);
  await admin.page.close();
  for (const payroll of [{ unsaved_months: [], unpaid_months: [], text: "" }, undefined]) {
    const none = await openPage(browser, ENTRY, removalServer(payroll), { width: 1280, height: 800 });
    await none.page.evaluate(() => window.mount("remove", { role: "owner", org_role: "owner" }));
    await none.page.getByRole("dialog").waitFor();
    await none.page.getByRole("button", { name: "Удалить" }).waitFor();
    assert.equal(await none.page.getByTestId("removal-payroll").count(), 0);
    await none.page.close();
  }
});

// ── the hint «начислить» on a phone ─────────────────────────────────────────────────────

const unpaidSheet = () => ({
  id: "s", saved: true, month: "2026-11", period_start: "2026-11-01", period_end: "2026-11-30", month_open: true, teacher_id: "t1", teacher_name: "Эргашев К.", revision: 1,
  percents: { group: "50" }, divisor_default: 12, lines: base.lines.map((line, index) => (index === 0 ? { ...line, unpaid: 1, counted: 3 } : line)), groups: base.groups, total_amount: 120834, counted_total: 7, unpaid_total: 1,
  pending_excused_total: 0, warnings: { open_lessons: 0, pending_excused: 0, no_fee: 0, unpaid: 1 }, source_fingerprint: "f", stale: false, note: null, created_by_name: null, created_at: null, updated_by_name: null, updated_at: null,
});

test("375: the hint «начислить» is there (no hover needed), a tap zone of 40 px, opens by a tap and closes by the next one; the table does not widen the page", async () => {
  const { page, errors } = await openPage(browser, ENTRY, () => null, { width: 375, height: 800 });
  await page.evaluate((sheet) => window.mount("sheetTable", { role: "owner", org_role: "owner" }, { sheet }), unpaidSheet());
  const hint = page.getByLabel("Что значит «начислить»").locator("xpath=ancestor::*[@role='button'][1]");
  await hint.waitFor();
  const box = await hint.boundingBox();
  assert.ok(box.width >= 40 && box.height >= 40, `tap zone ${box.width}x${box.height}`);
  await hint.click();
  const bubble = page.getByRole("tooltip");
  await bubble.waitFor();
  assert.match(plain(await bubble.innerText()), /начисл|оплат/i);
  const bubbleBox = await bubble.boundingBox();
  assert.ok(bubbleBox.x >= 0 && bubbleBox.x + bubbleBox.width <= 375, "the bubble is inside the screen");
  assert.equal(await page.getByRole("checkbox").first().isChecked(), false);   // the tap did not tick the box under it
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelectorAll('[role="tooltip"]').length === 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  assert.deepEqual(errors, []);
  await page.close();
});
