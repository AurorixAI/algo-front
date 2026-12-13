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
// the words of the server (`payments_texts.stale_text`, kind `pay_unpaid`, ready1-pay c1f1f24), as they come
const WORDS = "Пока окно было открыто, сумма к оплате изменилась: было 1\u00a0200\u00a0000\u00a0сум, сейчас 900\u00a0000\u00a0сум. Проверьте и нажмите «Внести» ещё раз.";
const NB = "\u00a0";
const money = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NB)}${NB}сум`;
/** The stand-in of the recalculation: once `world.changed` the debt, the sum to pay and «Что изменится» are other words (the screen takes them as they are). */
function changedPreview(base) {
  const debt = 600000, toPay = 300000;
  const out = { ...base, due: { ...base.due, unpaid: 900000, debt_amount: debt, due_amount: toPay, debt_text: `Долг ${money(debt)}`, due_text: `К оплате ${money(toPay)}` }, suggested_amount: 900000 };
  if (base.result) out.result = { ...base.result, summary_text: `Погасит долг ${money(Math.min(base.amount, debt))}${base.amount > debt ? ` · к оплате ${money(Math.min(base.amount - debt, toPay))}` : ""}` };
  return out;
}

/** The server: the calculation of the window (1 200 000, and 900 000 once `world.changed`), the write (refused once with `BALANCE_CHANGED` when `world.refuse`). */
function makeServer(world) {
  return async (request) => {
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
      if (world.hold) await world.hold;
      if (world.noCalculation) return { status: 503, headers: { "retry-after": "1" }, json: { detail: "Сервис занят, повторите через секунду" } };
      if (world.failCalculation) return { status: 500, json: { detail: { code: "SERVER_ERROR", message: "Не удалось посчитать" } } };
      const base = toshmatovPreview(Number(/amount=(\d+)/.exec(request.query)?.[1]) || null);
      return { json: world.changed ? changedPreview(base) : base };
    }
    if (request.method === "POST" && request.path === "/auth/org/memberships/m1/payments") {
      const step = world.script?.shift();                // 15.8: a scripted run of answers: «refuse» / «lost» (the answer did not come) / «dup» (the server has the first one)
      if (step === "lost") return { status: 500, json: { detail: { code: "SERVER_ERROR", message: "Сервер не ответил" } } };
      if (step === "reason") return { status: 422, json: { detail: { code: "REASON_REQUIRED", message: "Причина: от 3 до 500 символов" } } };
      if (step === "dup") return { status: 409, json: { detail: { code: "DUPLICATE_PAYMENT", message: "Эта оплата уже внесена" } } };
      if (world.refuse || step === "refuse") {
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
/** The three plates: «Долг», «К оплате» (the chips over the amount) and the sentence of «Что изменится». */
const plates = async (page) => [
  plain(await page.locator('[data-testid="payment-due-debt"]').innerText()),
  plain(await page.locator('[data-testid="payment-due-due"]').innerText()),
  plain(await page.locator('[data-testid="payment-plan-sentence"]').innerText()),
];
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
  const platesBefore = await plates(page);
  assert.match(platesBefore[0], /^Долг 800 000 сум/);
  assert.match(platesBefore[1], /^К оплате 400 000 сум/);
  await page.click('button[form="payment-form"]');
  await page.waitForSelector('[data-testid="balance-stale"]');
  // the sentence and the words of the server are visible at once, in the window, above the amount
  // 15.10: ONE remark - the words of the server only, no general sentence «Счёт изменился…» over them
  assert.equal(plain(await page.locator('[data-testid="balance-stale"]').innerText()), plain(WORDS));
  assert.equal(plain(await page.locator('[data-testid="balance-stale-detail"]').innerText()), plain(WORDS));
  const [noteBox, amountBox] = await Promise.all([page.locator('[data-testid="balance-stale"]').boundingBox(), page.locator("#payment-amount").boundingBox()]);
  assert.ok(noteBox.y < amountBox.y, "the sentence is above the amount");
  // the numbers again, the auto amount replaced (1 200 000 -> 900 000), the window did not close, nothing else was written
  await page.waitForFunction(() => /^900\s?000$/.test(document.querySelector("#payment-amount")?.value.replace(/ /g, " ") ?? ""));
  assert.ok(world.previews > previewsBefore, "the calculation was asked again");
  assert.equal(writes(calls).length, 1);
  const endList = Date.now() + 8000;
  while (!(lists(calls).length > listsBefore) && Date.now() < endList) await new Promise((r) => setTimeout(r, 40));
  assert.ok(lists(calls).length > listsBefore && /(^|&)fresh=1(&|$)/.test(lists(calls).at(-1).query), "the list behind is read again with fresh=1");
  // 15.12: the plates changed with the numbers (the stand-in recalculation changes the words of «Долг», «К оплате» and «Что изменится»)
  const platesAfter = await plates(page);
  assert.match(platesAfter[0], /^Долг 600 000 сум/);
  assert.match(platesAfter[1], /^К оплате 300 000 сум/);
  assert.notEqual(platesAfter[2], platesBefore[2], "«Что изменится» is the new sentence");
  assert.match(platesAfter[2], /Погасит долг 600 000 сум · к оплате 300 000 сум/);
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
      await page.waitForFunction(() => /Погасит долг 600\s000\sсум · к оплате 300\s000\sсум/.test(document.querySelector('[data-testid="payment-plan-sentence"]')?.textContent ?? ""));   // the answer for the new amount is in
      await enabled(page);                       // the picture is taken when the button is already on (15.12), not while the calculation is on its way
      const box = await page.locator('[data-testid="balance-stale"]').boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${width}: the sentence is on the screen without scrolling`);
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual(probe.bad, [], `${width}${long ? " long" : ""}: ${probe.bad.join(" | ")}`);
      assert.ok(probe.scroll <= 0, `${width}${long ? " long" : ""}: sideways scroll ${probe.scroll}`);
      await page.waitForTimeout(400);                // the fill of the button takes 150 ms to turn blue
      assert.equal(await page.locator('button[form="payment-form"]').isDisabled(), false, "the button is on when the picture is taken");
      await shot(page, `payment-stale-${width}${long ? "-long" : ""}.png`);
      await page.close();
    }
  }
});

test("15.8: the refusal «сумма изменилась» wrote nothing - the memory of the «first send» is reset: a lost answer after the 900 000 send is told with 900 000, not with 1 200 000", async () => {
  const world = { script: ["refuse", "lost", "dup"] };
  const { page, calls } = await open(world);
  await openDialog(page);
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // 1 200 000 -> refused, nothing written
  await page.waitForSelector('[data-testid="balance-stale"]');
  await page.waitForFunction(() => /^900\s?000$/.test(document.querySelector("#payment-amount")?.value.replace(/\s/g, " ") ?? ""));
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // 900 000 -> «written», the answer is lost
  await page.waitForSelector('[role="alert"]:has-text("Сервер не ответил")');
  await page.fill("#payment-amount", "800000");                          // the person corrects the sum and presses again: the same key
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // the server has the first send: «already entered»
  await page.waitForFunction(() => /Первая отправка уже записана/.test(document.body.innerText));
  const text = plain(await page.evaluate(() => document.body.innerText));
  assert.match(text, /Первая отправка уже записана \(900 000 сум\)/, "the first send that WAS written carried 900 000");
  assert.doesNotMatch(text, /Первая отправка уже записана \(1 200 000/);
  assert.equal(new Set(writes(calls).map((c) => c.headers["idempotency-key"])).size, 1, "one key for the whole opening");
  await page.close();
});

/**
 * 39.10: the reason over the button that is off is of the main secondary level of the text (`text-slate-700`), not the palest one; the method «Наличные» the test chose IS chosen when the picture is taken (the first pictures were taken
 * while the 150 ms fill of the chosen half was still white: the STAND, not the behaviour - the window keeps the method; `stale` shows it chosen the same way).
 */
async function seenReasonAndMethod(page) {
  await page.waitForTimeout(400);
  assert.equal(plain(await page.locator('[data-testid="payment-methods"] [role="radio"][aria-checked="true"]').innerText()), "Наличные", "the method chosen is still chosen after the failed calculation");
  const colours = await page.evaluate(() => {
    const probe = document.createElement("span"); probe.className = "text-slate-700"; document.body.appendChild(probe);
    const out = { reason: getComputedStyle(document.querySelector('[data-testid="payment-blocker"]')).color, secondary: getComputedStyle(probe).color };
    probe.remove(); return out;
  });
  assert.equal(colours.reason, colours.secondary, "the reason is of the main secondary level of the text");
}

test("39.10 (LESSONS 260 п.2): the refusal «REASON_REQUIRED» wrote nothing - the memory of the «first send» is reset: a lost answer after the 800 000 send is told with 800 000, not with 1 200 000", async () => {
  const world = { script: ["reason", "lost", "dup"] };
  const { page, calls } = await open(world);
  await openDialog(page);
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // 1 200 000 -> «REASON_REQUIRED», nothing written
  for (let i = 0; i < 100 && writes(calls).length < 1; i += 1) await page.waitForTimeout(50);   // the refusal is in (a new payment has no field of the reason to show it under)
  assert.equal(writes(calls).length, 1);
  assert.ok(await page.locator("#payment-amount").count(), "the window stays");
  await page.fill("#payment-amount", "800000");
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // 800 000 -> «written», the answer is lost
  await page.waitForSelector('[role="alert"]:has-text("Сервер не ответил")');
  await page.fill("#payment-amount", "700000");
  await enabled(page);
  await page.click('button[form="payment-form"]');                       // the server has the first send that WAS written: «already entered»
  await page.waitForFunction(() => /Первая отправка уже записана/.test(document.body.innerText));
  const text = plain(await page.evaluate(() => document.body.innerText));
  assert.match(text, /Первая отправка уже записана \(800 000 сум\)/, "the first send that may have been written carried 800 000");
  assert.doesNotMatch(text, /Первая отправка уже записана \(1 200 000/);
  assert.equal(writes(calls).length, 3);
  await page.close();
});

test("39.10 (LESSONS 260 п.2): the branches «reason_required» and «already_voided» of the window reset the memory of the first send (the voided window has only «Понятно», so the reset is read from the code)", () => {
  const code = fs.readFileSync(path.join(root, "src", "components", "payments", "payment-dialog.tsx"), "utf8");
  for (const kind of ["reason_required", "already_voided"]) {
    const branch = new RegExp(`failure\\.kind === "${kind}"\\) \\{([\\s\\S]*?)\\n      \\} else`).exec(code);
    assert.ok(branch, `${kind}: the branch is there`);
    assert.match(branch[1], /firstSend\.current = null/, `${kind}: the refusal wrote nothing - the memory of the first send goes`);
  }
});

test("15.9: no calculation → the button is off WITH the reason at it and the way out «Посчитать ещё раз» in the block; «Считаем…» while it is on its way; then the button is on and the payment goes with the pair", async () => {
  let release;
  const world = { failCalculation: true };
  const { page, calls } = await open(world);
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  await page.waitForSelector("#payment-amount");
  await page.fill("#payment-amount", "300000");
  await page.click('[data-testid="payment-methods"] >> text=Наличные');
  await page.waitForSelector('[data-testid="payment-calc"] [role="alert"]');
  assert.equal(plain(await page.locator('[data-testid="payment-calc"] [role="alert"] p').innerText()), "Не удалось посчитать");
  assert.equal(await page.locator('button[form="payment-form"]').isDisabled(), true);
  assert.equal(plain(await page.locator('[data-testid="payment-blocker"]').innerText()), "Нет расчёта — посчитайте ещё раз");
  await seenReasonAndMethod(page);
  if (process.env.R1C_SHOTS) await page.screenshot({ path: path.join(process.env.R1C_SHOTS, "payment-no-calculation-1280.png") });
  world.failCalculation = false;
  world.hold = new Promise((resolve) => { release = resolve; });          // the retry is held, so «Считаем…» can be seen
  await page.getByRole("button", { name: "Посчитать ещё раз" }).click();
  await page.waitForFunction(() => /Считаем…/.test(document.querySelector('[data-testid="payment-blocker"]')?.textContent ?? ""));
  assert.equal(await page.locator('button[form="payment-form"]').isDisabled(), true);
  release();
  await enabled(page);
  await page.click('button[form="payment-form"]');
  await page.waitForFunction(() => !document.querySelector("#payment-amount"));
  assert.equal(writes(calls).length, 1);
  assert.equal(writes(calls)[0].body.expected_unpaid, 1200000);
  assert.equal(writes(calls)[0].body.expected_advance, 0);
  await page.close();
});

test("15.9 at 375 (usual and long name): the block with the error, the way out and the reason at the button - nothing leaves its box", async () => {
  for (const long of [false, true]) {
    const world = { failCalculation: true, long };
    const { page } = await open(world, { width: 375, height: 812 });
    await page.getByRole("button", { name: /Внести оплату/ }).first().click();
    await page.waitForSelector("#payment-amount");
    await page.fill("#payment-amount", "300000");
    await page.click('[data-testid="payment-methods"] >> text=Наличные');
    await page.waitForSelector('[data-testid="payment-calc-retry"]');
    await page.waitForSelector('[data-testid="payment-blocker"]');
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual(probe.bad, [], probe.bad.join(" | "));
    assert.ok(probe.scroll <= 0, `sideways scroll ${probe.scroll}`);
    await seenReasonAndMethod(page);
    if (process.env.R1C_SHOTS) await page.screenshot({ path: path.join(process.env.R1C_SHOTS, `payment-no-calculation-375${long ? "-long" : ""}.png`) });
    await page.close();
  }
});

test("15.10: the other three windows keep the general sentence (they pass no `detail`); the payment window passes the server's words and the notice then shows only them", () => {
  const read = (file) => fs.readFileSync(path.join(root, "src", file), "utf8");
  for (const file of ["components/groups/assign-group-modal.tsx", "components/groups/leave-student-dialog.tsx", "components/students/student-archive-modal.tsx"]) {
    assert.match(read(file), /<StaleNotice \/>/, `${file}: no detail, the sentence as before`);
    assert.doesNotMatch(read(file), /<StaleNotice detail=/, `${file}: does not pass the words`);
  }
  assert.match(read("components/payments/payment-dialog.tsx"), /<StaleNotice detail=\{stale\.words\} \/>/);
  assert.match(read("components/money/stale-notice.tsx"), /detail \? <span[^>]*data-testid="balance-stale-detail">\{detail\}<\/span> : STALE_WINDOW_TEXT/);
});
