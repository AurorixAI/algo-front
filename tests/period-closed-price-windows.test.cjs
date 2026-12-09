// ALGO-70 (the screens of it): a record of the price of a group, of an individual price and of the kind of lessons that would change the saved sheet of a CLOSED month is refused by the server with 409
// `PERIOD_CLOSED {message, month, can_reopen}` - in the probe (`dry_run`) and at the save.  The three windows say the refusal in the words of the server, the button of the save stays off while the refusal stands, and there is
// neither a silent state nor the general «Не удалось…» / «Повторить» (it would be refused again).  The answers are the samples of the refusal of the server; the windows are the real components in a real browser.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain, conflict, root } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = path.join(root, "..", "artifacts", "design-ledger-freeze", "shots");
const WANT_SHOTS = Boolean(process.env.LEDGER_SHOTS);
const WIDTHS = WANT_SHOTS ? [1280, 1024, 375] : [1280, 375];
const TODAY = "2026-12-15";
const OWNER = { role: "owner", org_role: "owner" };
// one sentence of the server for every role (the final server, contract П5, 09.12): the roles differ only in the link - `can_reopen` + `sheetId`; the screen prints `message` as it came
const MESSAGE = "Это изменение меняет зарплату за ноябрь 2026 (Эргашев К.), а она уже сохранена 03.12.2026. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
const SHEET_ID = "sheet-nov-1";
/** The two answers: a role with the money access (`can_reopen`, the sheet named) and a role without it (the same sentence, no link). */
const VARIANTS = [{ name: "with the right", canReopen: true }, { name: "without the right", canReopen: false }];
const refusal = (message, canReopen) => conflict("PERIOD_CLOSED", message, { month: "2026-11", can_reopen: canReopen, teacherId: "t1", teacherName: "Эргашев К.", closedOn: "2026-12-03", sheetId: SHEET_ID });
const IMPACT = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
const TYPES = { current: "group", history: [{ valid_from: "2026-09-01", lesson_type: "group", created_by_name: "Админ" }] };
let browser;
test.before(async () => { browser = await start(); if (WANT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

const shot = async (page, name, width) => { if (WANT_SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); } };

/** The three windows: how each is opened, filled, and which of its routes the server refuses. */
const WINDOWS = [
  {
    name: "group price", mount: "groupPrice", message: MESSAGE, shot: "G1-period-closed-group-price", ready: "#group-price-amount",
    fill: async (page) => { await page.fill("#group-price-amount", "450 000"); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/price",
  },
  {
    name: "individual price", mount: "assignOverride", message: MESSAGE, shot: "G2-period-closed-override", ready: "#membership-price-amount",
    fill: async (page) => { await page.fill("#membership-price-amount", "360 000"); await page.fill("#membership-price-reason", "По договорённости с семьёй"); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/memberships/m1/price-override",
  },
  {
    name: "kind of lessons", mount: "groupLessonType", message: MESSAGE, shot: "G3-period-closed-lesson-type", ready: "#group-lesson-type-from",
    // a refusal needs a day INSIDE the closed month: «Тип занятий меняется с» = 01.11.2026 (today is 15.12, the closed month is November)
    fill: async (page) => { await page.fill("#group-lesson-type-from", "01.11.2026"); await page.keyboard.press("Tab"); await page.getByRole("combobox").click(); await page.getByRole("option", { name: "Парный" }).click(); },
    isWrite: (r) => r.method === "PUT" && r.path === "/auth/org/groups/g1/lesson-type",
  },
];
/** ONE plate «месяц закрыт»: the words of the server whole in the usual weight (no bold title, no frame in a frame), the link «Открыть ведомость» only with `can_reopen`, nothing from the old blocks. */
async function checkPlate(page, win, variant, state) {
  const dialog = page.getByRole("dialog");
  const plate = dialog.locator('[data-testid="closed-month-notice"]');
  assert.equal(await plate.count(), 1, `${win.name} ${state}: one plate`);
  assert.equal(plain(await plate.locator('[data-testid="closed-month-message"]').textContent()), MESSAGE, "the sentence of the server whole, as it came");
  assert.equal(await plate.locator(".font-semibold, strong, b").count(), 0, "no bold title in the plate");
  assert.equal(await plate.locator('[role="alert"], [data-testid="price-blocked"], [data-testid="period-closed"]').count(), 0, "no plate inside the plate");
  const link = plate.getByRole("link", { name: "Открыть ведомость" });
  if (variant.canReopen) {
    assert.equal(await link.count(), 1, "the link to the sheet");
    assert.equal(await link.getAttribute("href"), `/owner/payroll/${SHEET_ID}`);
    // fix-stage Э9: on a phone the area to press is not lower than 44 px (the height of the area, not the size of the letters); from 768 - as before (one line of the text)
    const phone = (page.viewportSize()?.width ?? 1280) < 768;
    const area = await link.evaluate((el) => ({ height: el.getBoundingClientRect().height, font: parseFloat(getComputedStyle(el).fontSize) }));
    if (phone) assert.ok(area.height >= 44 - 0.5, `${win.name} ${state}: «Открыть ведомость» is at least 44 px high on a phone (${area.height})`);
    else assert.ok(area.height < 30, `${win.name} ${state}: from 768 the link is one line as before (${area.height})`);
    assert.ok(area.font <= 14.5, `${win.name} ${state}: the letters stay the size of the text (${area.font})`);
  } else {
    assert.equal(await plate.getByRole("link").count(), 0, "no link without can_reopen");
  }
  assert.equal(await dialog.getByRole("button", { name: "Переоткрыть месяц" }).count(), 0, "no button of reopening in the window");
  // fix-stage Э4: the plate and its link are IN VIEW the moment the plate appears - inside the visible part of the scrolling body of the window, with no scroll by the person (the test scrolls nothing)
  const view = await page.evaluate(() => {
    const plateBox = document.querySelector('[data-testid="closed-month-notice"]').getBoundingClientRect();
    const linkEl = document.querySelector('[data-testid="closed-month-open-sheet"]');
    const bodyBox = document.querySelector('[role="dialog"] [data-modal-part="body"]').getBoundingClientRect();
    const footerEl = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
    const floor = Math.min(bodyBox.bottom, footerEl ? footerEl.getBoundingClientRect().top : bodyBox.bottom, innerHeight);
    const last = (linkEl ? linkEl : document.querySelector('[data-testid="closed-month-message"]')).getBoundingClientRect();
    return { plateTop: plateBox.top, plateBottom: plateBox.bottom, lastTop: last.top, lastBottom: last.bottom, top: bodyBox.top, floor };
  });
  assert.ok(view.lastBottom <= view.floor + 0.5 && view.lastTop >= view.top - 0.5, `${win.name} ${state}: the last line of the plate (${variant.canReopen ? "the link" : "the text"}) is in the visible part of the window ${JSON.stringify(view)}`);
  assert.ok(view.plateBottom <= view.floor + 0.5, `${win.name} ${state}: the whole plate ends above the buttons ${JSON.stringify(view)}`);
  // the probe and the save show the same lines under the fields: the line about the pay of the teacher is in neither
  assert.equal(await dialog.locator('[data-testid="teacher-share-text"]').count(), 0, `${win.name} ${state}: the line about the pay of the teacher is not shown`);
  if (win.mount === "groupLessonType") {
    const all = plain(await dialog.innerText());
    assert.ok(!/Что изменится/.test(all), "the kind of lessons: no block «Что изменится» in the refusal");
    assert.ok(!/Кнопка включится/.test(all), "the kind of lessons: no hint «Кнопка включится…» in the refusal");
    assert.ok(!/вид занятий/i.test(all), "the word is «тип занятий»");
    assert.equal(await dialog.locator("#group-lesson-type-from").inputValue(), "01.11.2026", "the day of the change is inside the closed month (not today)");
    assert.equal(await dialog.locator('[data-testid="lesson-type-impact"]').count(), 0);
  }
}

/** After the fields are filled the window asks the server (a pause of 350 ms, then the probe); the list of the types on a phone passes through another type on the way to «Парный» - wait until the probe of the FINAL request has gone and nothing is being counted. */
async function settle(run, win) {
  if (win.mount === "groupLessonType") {
    for (let i = 0; i < 60 && !run.calls.some((call) => call.method === "PUT" && call.body?.lesson_type === "pair"); i += 1) await run.page.waitForTimeout(100);
  }
  await run.page.waitForTimeout(450);
  await run.page.waitForFunction(() => !/Считаем последствия/.test(document.querySelector('[role="dialog"]')?.innerText ?? ""), null, { timeout: 8000 }).catch(() => {});
}

const save = (page) => page.getByRole("dialog").getByRole("button", { name: /^Сохранить/ });
const GENERAL = /Не удалось|Повторить|Нет доступа/;

for (const width of WIDTHS) {
  for (const win of WINDOWS) for (const variant of VARIANTS) {
    test(`${win.name} (${width}, ${variant.name}): 409 PERIOD_CLOSED in the PROBE - the server's sentence, the save is off, nothing general`, async () => {
      const run = await openPage(browser, "money-v.entry.tsx", (r) => {
        if (win.isWrite(r) && /dry_run/.test(r.query)) return refusal(win.message, variant.canReopen);
        if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
        return null;
      }, { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
      await run.page.waitForSelector(win.ready);
      await win.fill(run.page);
      await settle(run, win);
      const dialog = run.page.getByRole("dialog");
      await dialog.getByText(plain(win.message).slice(0, 40), { exact: false }).waitFor();
      const text = plain(await dialog.innerText());
      assert.ok(text.includes(plain(win.message).replace(/\.$/, "")), `the sentence of the server is in the window: ${text.slice(0, 200)}`);
      assert.equal(await save(run.page).isDisabled(), true, "the save is off while the refusal stands");
      assert.ok(!GENERAL.test(text), `no general error and no «Повторить»: ${text}`);
      await checkPlate(run.page, win, variant, "probe");
      if (variant.canReopen) await shot(run.page, win.shot + "-probe", width);
      else if (width === 1280) await shot(run.page, win.shot + "-probe-no-right", width);
      await run.page.close();
    });

    test(`${win.name} (${width}, ${variant.name}): 409 PERIOD_CLOSED at the SAVE (the probe was fine) - the server's sentence, the save is off`, async () => {
      const run = await openPage(browser, "money-v.entry.tsx", (r) => {
        if (win.isWrite(r)) return /dry_run/.test(r.query) ? { json: { dry_run: true, impact: IMPACT, teacher_share: { text: "Зарплата преподавателя считается от цены ученика." }, current: "group", history: TYPES.history } } : refusal(win.message, variant.canReopen);
        if (win.mount === "groupLessonType" && r.method === "GET" && /lesson-types/.test(r.path)) return { json: TYPES };
        return null;
      }, { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [win.mount, OWNER, {}]);
      await run.page.waitForSelector(win.ready);
      await win.fill(run.page);
      await settle(run, win);
      const button = save(run.page);
      await run.page.waitForFunction(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => /^Сохранить/.test(x.textContent || "")); return b && !b.disabled; });
      await button.click();
      const dialog = run.page.getByRole("dialog");
      await dialog.getByText(plain(win.message).slice(0, 40), { exact: false }).waitFor();
      const text = plain(await dialog.innerText());
      assert.ok(text.includes(plain(win.message).replace(/\.$/, "")), `the sentence of the server is in the window after the save: ${text.slice(0, 200)}`);
      assert.equal(await button.isDisabled(), true, "the save is off after the refusal");
      assert.ok(!/Не удалось (сохранить|выполнить)/.test(text), `no general error: ${text}`);
      await checkPlate(run.page, win, variant, "save");
      if (variant.canReopen) await shot(run.page, win.shot + "-save", width);
      await run.page.close();
    });
  }
}
