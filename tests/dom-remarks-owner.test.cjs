// TEACHER-PAYROLL step 2 (screens): the page «Зарплата» of the OWNER and the window «Замечания преподавателя» in a real browser (headless Chromium, the REAL components, the server answered by `route`) - one test per frame
// (artifacts/design-teacher-payroll/frames: P7a the row with the quiet counter, P7 the window) and per point of the lead's list (the row of an author with no lessons, «Рассчитать всех», the signal over the months,
// «Разобрано» with and without a reply, a double press, a refusal, a failed read), at 1280 and at 375, on the REAL answers of the server (tests/fixtures/remarks/s2-examples.json): the month 2026-11 of the centre -
// Камол Эргашев (2 open remarks), Сергей Ли, and the author with no lessons Тимур Рахимов.  The day is fixed (LESSONS 212): 02.12.2026.  Counted by hand: «сохранено 0 из 2» (a row for the remarks only is not a payroll row).
// FT2_SHOT=<dir> writes a snapshot of every frame at 1280 and 375.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { EXAMPLES, KAMOL, LI, TIMUR, TODAY, body, clone, ownerServer, plain, refusal } = require("./helpers/remarks-answers.cjs");

const ctx = setup(test);
const OWNER = { role: "owner", org_role: "owner" };
const NOISE = /Failed to load resource: the server responded with a status of (40[49]|422|429|500)/;
const WIDTHS = [1280, 375];
const GROUP_ID = "fc465957-95de-5bb8-882b-131130fedc11";
const [FREE, WED] = body("owner_list_of_teacher_A").items.map((item) => item.id);

async function open(state, { width = 1280, search = "month=2026-11", today = TODAY } = {}) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", ownerServer(state), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["monthPage", OWNER, { search }]);
  await run.page.waitForSelector('[data-testid="month-list"]');
  return run;
}
const text = async (page, testId) => plain(await page.getByTestId(testId).first().innerText());
async function noSideways(page) {
  const probe = await page.evaluate(layoutProbe, "main");
  assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
}
const clean = (errors) => errors.filter((line) => !NOISE.test(line));
const row = (page, name) => page.locator('[data-testid="month-list"] [data-testid="teacher-rate"]').locator("xpath=ancestor::div[contains(@class,'min-w-0')][1]").filter({ hasText: name });
/** The accessible name of the counter holds its visible words first (WCAG 2.5.3): «2 замечания — Камол Эргашев». */
const counter = (page, name) => page.getByRole("button", { name: new RegExp(`^\\d+ замечан[а-я]+ — ${name}$`) });
/** Opens the reply field of a card («Добавить ответ») and types the reply. */
async function addReply(card, reply) {
  await card.getByTestId("owner-remark-add-reply").click();
  await card.getByTestId("owner-remark-reply").fill(reply);
}
const resolves = (calls) => calls.filter((call) => call.method === "POST" && /\/payroll\/remarks\/[^/]+\/resolve$/.test(call.path));
const months = (calls) => calls.filter((call) => call.path === "/auth/org/payroll/months/2026-11");
const signals = (calls) => calls.filter((call) => call.path === "/auth/org/payroll/remark-months");
const dialog = (page) => page.getByRole("dialog");
const card = (page, id) => page.locator(`[data-testid="owner-remark"]`).nth(id);

// ── P7a: the row ───────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P7a ${width}: the row of Камол says quietly «2 замечания» (a button, not amber); the row of Сергей Ли has no counter; the money of the page is as it was`, async () => {
    const { page, errors } = await open({}, { width });
    const button = counter(page, "Камол Эргашев");
    assert.equal(plain(await button.innerText()), "2 замечания ›");
    assert.equal(await button.getAttribute("aria-label"), "2 замечания — Камол Эргашев");
    assert.ok((await button.getAttribute("aria-label")).startsWith(plain(await button.innerText()).replace(/ ›$/, "")), "the name holds the visible text (WCAG 2.5.3)");
    assert.equal(await button.evaluate((node) => node.tagName), "BUTTON");
    assert.match(await button.getAttribute("class"), /text-primary-700/, "the tone of the links of the page");
    assert.doesNotMatch(await button.getAttribute("class"), /amber|rose|red|warning|danger|slate-600/);
    // the counter stands in the block of the caption of the row, with no empty gap between them (a phone: the 44 px zone does not push the line away)
    const gap = await page.evaluate(() => {
      const meta = document.querySelector('[data-testid="teacher-rate"]').getBoundingClientRect();
      const text = document.querySelector('[data-testid="teacher-remarks-text"]').getBoundingClientRect();
      return text.top - meta.bottom;
    });
    assert.ok(gap >= -1 && gap <= 8, `the gap between the caption and the counter is ${gap}`);
    assert.equal(await button.evaluate((node, name) => node.closest("div.min-w-0").querySelector('[data-testid="teacher-rate"]') !== null, "x"), true, "the same block as the caption");
    assert.equal(await page.getByTestId("teacher-remarks").count(), 1);
    assert.equal(await page.getByRole("button", { name: /замечани.*Сергей Ли/ }).count(), 0);
    if (width === 375) assert.ok((await button.boundingBox()).height >= 44, "a 44 px tap zone on a phone");
    assert.match(await text(page, "payroll-page-subtitle"), /^2 преподавателя/);
    assert.match(plain(await page.getByText(/^сохранено/).first().innerText()), /сохранено 0 из 2/);
    assert.equal(await page.getByRole("button", { name: "Рассчитать: Камол Эргашев" }).count(), 1, "the button of the row is where it was");
    await noSideways(page);
    await shot(page, "P7a-row", { asIs: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P7a: a month with no open remark has no counter and no line over the months", async () => {
  const { page } = await open({ remarks: body("owner_list_of_teacher_A").items.map((item) => ({ ...item, status: "resolved", reply: null, resolved_on: "2026-11-27" })) });
  assert.equal(await page.getByTestId("teacher-remarks").count(), 0);
  assert.equal(await page.getByTestId("remark-months-line").count(), 0);
  await page.close();
});

// ── the author with no lessons and no sheet ────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`${width}: the author of a remark with no lessons and no sheet (Тимур Рахимов, \`remark_only\`) is a row WITHOUT sums and WITHOUT «Рассчитать», with «1 замечание»; the page counts 2 teachers, «сохранено 0 из 2»`, async () => {
    const { page, errors } = await open({ timur: true }, { width });
    assert.equal(await page.getByText("Тимур Рахимов").count() > 0, true);
    assert.equal(plain(await counter(page, "Тимур Рахимов").innerText()), "1 замечание ›");
    assert.equal(await page.getByRole("button", { name: /^(Рассчитать|Открыть)[^а-я]*: Тимур Рахимов/ }).count(), 0, "no button of a calculation");
    assert.equal(await page.getByTestId("teacher-no-sheet").count(), 0, "«Ведомости нет» is not said about an author of a remark");
    // the row says the name, «Уроков в месяце нет» and the counter - and nothing else: no dashes, no sums, no status, no «Ведомости нет»
    const rowCard = page.getByTestId("teacher-rate").filter({ hasText: "Уроков в месяце нет" }).locator("xpath=ancestor::*[contains(@class,'dt-row')][1]");
    assert.equal(plain(await rowCard.innerText()), "Тимур Рахимов Уроков в месяце нет 1 замечание ›");
    assert.equal(await rowCard.locator('[data-testid="teacher-sum"], [data-testid="teacher-paid"], [data-testid="teacher-rest"], [data-testid="period-chip"]').count(), 0);
    assert.equal(await rowCard.locator(".dt-empty").count(), 0, "no dash");
    assert.match(await text(page, "payroll-page-subtitle"), /^2 преподавателя/);
    assert.match(plain(await page.getByText(/^сохранено/).first().innerText()), /сохранено 0 из 2/);
    const meta = await page.getByTestId("teacher-rate").allInnerTexts();
    assert.ok(meta.some((line) => plain(line) === "Уроков в месяце нет"));
    if (width === 375) assert.equal(await rowCard.locator(".dt-cell:visible").count(), 1, "a phone: only the cell of the name is on the card (no block of sums)");
    await noSideways(page);
    await shot(page, "P7b-remark-only", { asIs: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("«Рассчитать всех» asks for the two teachers with lessons and NEVER for the author of a remark; the gate and the hint are as with two teachers", async () => {
  const state = { timur: true, extra: null };
  const { page, calls } = await open(state);
  const button = page.getByRole("button", { name: "Рассчитать всех" });
  assert.equal(await button.isDisabled(), false);
  await button.click();
  await page.waitForFunction(() => true);
  await page.waitForTimeout(300);
  const asked = calls.filter((call) => call.method === "POST" && call.path === "/auth/org/payroll/months/2026-11/calculate");
  assert.equal(asked.length, 1);
  assert.deepEqual([...asked[0].body.teacher_ids].sort(), [KAMOL, LI].sort());
  assert.ok(!asked[0].body.teacher_ids.includes(TIMUR));
  await page.close();
});

test("a month with ONLY an author of a remark: nothing to calculate («Рассчитать всех» is off), no «Зарплата сохранена у всех», the row stands with its counter", async () => {
  const state = { timur: true };
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", async (request) => {
    const answer = await ownerServer(state)(request);
    if (request.path === "/auth/org/payroll/months/2026-11" && answer) answer.json.teachers = answer.json.teachers.filter((teacher) => teacher.teacher_id === TIMUR);
    return answer;
  }, { width: 1280, height: 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["monthPage", OWNER, { search: "month=2026-11" }]);
  await run.page.waitForSelector('[data-testid="month-list"]');
  assert.equal(await run.page.getByRole("button", { name: "Рассчитать всех" }).isDisabled(), true);
  assert.doesNotMatch(await run.page.locator("main").innerText(), /Зарплата сохранена у всех/);
  assert.equal(plain(await counter(run.page, "Тимур Рахимов").innerText()), "1 замечание ›");
  await run.page.close();
});

// ── the signal over the months ───────────────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`${width}: the line «Есть замечания за другие месяцы: Октябрь — 3» over the table: the open month (November) is not repeated; a click opens that month; a link like the others of the page, not amber`, async () => {
    const { page, calls, errors } = await open({ otherMonths: [{ month: "2026-10", open: 3 }] }, { width });
    assert.equal(await text(page, "remark-months-line"), "Есть замечания за другие месяцы: Октябрь — 3");
    assert.equal(await page.getByTestId("remark-months-open").count(), 1);
    assert.match(await page.getByTestId("remark-months-open").getAttribute("class"), /text-primary-700/);
    assert.doesNotMatch(await page.getByTestId("remark-months-open").getAttribute("class"), /(^|\s)underline/, "no underline at rest (as «Отметить»)");
    assert.doesNotMatch(await page.getByTestId("remark-months-line").getAttribute("class"), /amber|rose|warning|danger/);
    assert.equal(await page.getByTestId("changed-months-bar").count(), 0);
    assert.ok(signals(calls).length >= 1);
    if (width === 375) assert.ok((await page.getByTestId("remark-months-open").boundingBox()).height >= 44);
    await page.getByTestId("remark-months-open").click();
    assert.deepEqual(await page.evaluate(() => window.__nav), ["?month=2026-10"]);
    await noSideways(page);
    await shot(page, "P7c-months", { asIs: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("the line over the months: two months, oldest first, each a link; only the open month in the signal - no line; a server with no answer - no line, the page works", async () => {
  const two = await open({ otherMonths: [{ month: "2026-09", open: 1 }, { month: "2026-10", open: 3 }] });
  assert.equal(await text(two.page, "remark-months-line"), "Есть замечания за другие месяцы: Сентябрь — 1 Октябрь — 3");
  assert.deepEqual(await two.page.getByTestId("remark-months-open").evaluateAll((nodes) => nodes.map((node) => node.dataset.month)), ["2026-09", "2026-10"]);
  await two.page.close();
  const own = await open({});
  assert.equal(await own.page.getByTestId("remark-months-line").count(), 0, "November is the open month: its remarks are in the rows");
  await own.page.close();
  const broken = await open({ fail: (path) => path === "/auth/org/payroll/remark-months" });
  assert.equal(await broken.page.getByTestId("remark-months-line").count(), 0);
  assert.equal(await broken.page.getByTestId("month-list").count(), 1);
  await broken.page.close();
});

// ── P7: the window ─────────────────────────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P7 ${width}: the window «Замечания преподавателя» · Камол Эргашев · ноябрь 2026: a card per open remark - the lesson of the snapshot, «Сейчас в зарплате: …» (the server's words), the text, «Открыть урок в журнале» and ONE line of actions: the quiet «Разобрано» (not full width) and the link «Добавить ответ» - the reply field is not drawn until it is asked for`, async () => {
    const { page, calls, errors } = await open({}, { width });
    await counter(page, "Камол Эргашев").click();
    await dialog(page).getByTestId("owner-remark").first().waitFor();
    assert.equal(plain(await dialog(page).getByRole("heading").first().innerText()), "Замечания преподавателя");
    assert.equal(await dialog(page).getByText("Камол Эргашев · ноябрь 2026", { exact: true }).count(), 1);
    assert.equal(await page.getByTestId("owner-remark").count(), 2);
    const [free, lesson] = [page.getByTestId("owner-remark").nth(0), page.getByTestId("owner-remark").nth(1)];
    assert.equal(plain(await free.getByTestId("owner-remark-lesson").innerText()), "Урока нет в списке");
    assert.equal(plain(await free.getByTestId("owner-remark-meta").innerText()), "отправлено 26.11");
    assert.equal(await free.getByTestId("owner-remark-journal").count(), 0, "no lesson - no link");
    assert.equal(plain(await lesson.getByTestId("owner-remark-lesson").innerText()), "Математика 7 · ср, 04.11 · 17:00");
    assert.equal(plain(await lesson.getByTestId("owner-remark-meta").innerText()), "Сейчас в зарплате: 168 750 сум · отправлено 26.11");
    assert.equal(plain(await lesson.getByTestId("owner-remark-text").innerText()), "Урок не вошёл в зарплату, проверьте, пожалуйста");
    assert.equal(await lesson.getByTestId("owner-remark-journal").getAttribute("href"), `/owner/groups/${GROUP_ID}?tab=attendance&month=2026-11&lesson=lesson-wed&date=2026-11-04`);
    assert.equal(plain(await lesson.getByTestId("owner-remark-journal").innerText()), "Открыть урок в журнале");
    assert.equal(await lesson.locator("label").count() + await lesson.getByTestId("owner-remark-reply").count(), 0, "no wall of fields: the reply field waits for «Добавить ответ»");
    assert.doesNotMatch(await lesson.innerText(), /необязательно/);
    assert.equal(plain(await lesson.getByTestId("owner-remark-resolve").innerText()), "Разобрано");
    assert.equal(await lesson.getByTestId("owner-remark-resolve").getAttribute("data-variant"), "secondary", "without a reply «Разобрано» is the quiet button");
    assert.equal(plain(await lesson.getByTestId("owner-remark-add-reply").innerText()), "Добавить ответ");
    assert.equal(await lesson.getByTestId("owner-remark-add-reply").evaluate((node) => node.tagName), "BUTTON");
    const [cardBox, resolveBox, addBox] = await Promise.all([lesson.boundingBox(), lesson.getByTestId("owner-remark-resolve").boundingBox(), lesson.getByTestId("owner-remark-add-reply").boundingBox()]);
    assert.ok(resolveBox.width < cardBox.width * 0.6, `«Разобрано» is not on the whole width (${resolveBox.width} of ${cardBox.width})`);
    assert.ok(Math.abs((resolveBox.y + resolveBox.height / 2) - (addBox.y + addBox.height / 2)) < 6, "one line of actions");
    assert.equal(await page.getByTestId("owner-remarks-closed").count(), 0, "no closed - no block");
    assert.deepEqual(calls.filter((call) => call.path === "/auth/org/payroll/remarks").map((call) => call.query), ["month=2026-11&teacher_id=" + KAMOL]);
    if (width === 375) await page.waitForTimeout(500);   // the window has finished opening (it scales in)
    if (width === 375) for (const id of ["owner-remark-resolve", "owner-remark-journal", "owner-remark-add-reply"]) { const { height } = await lesson.getByTestId(id).boundingBox(); assert.ok(height >= 44, `${id} ${height}`); }
    await noSideways(page);
    await shot(page, "P7-window", { asIs: true, viewportOnly: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}


for (const width of WIDTHS) {
  test(`P7 ${width}: «Добавить ответ» opens the field «Ответ преподавателю» (the hint «Коротко: что сделали», 500 with a counter, no «необязательно»); then «Разобрано» is the main button; the field takes no more than 500`, async () => {
    const { page, errors } = await open({}, { width });
    await counter(page, "Камол Эргашев").click();
    const lesson = page.getByTestId("owner-remark").nth(1);
    await lesson.getByTestId("owner-remark-add-reply").waitFor();
    if (width === 375) await page.waitForTimeout(500);
    await lesson.getByTestId("owner-remark-add-reply").click();
    assert.equal(plain(await lesson.locator("label").innerText()), "Ответ преподавателю");
    const field = lesson.getByTestId("owner-remark-reply");
    assert.equal(await field.getAttribute("placeholder"), "Коротко: что сделали");
    assert.equal(await field.evaluate((node) => document.activeElement === node), true, "the focus is in the field that was asked for");
    assert.equal(await lesson.getByTestId("owner-remark-add-reply").count(), 0, "the link is spent");
    assert.match(await lesson.innerText(), /0 из 500/);
    assert.equal(await lesson.getByTestId("owner-remark-resolve").getAttribute("data-variant"), "primary", "with a reply open «Разобрано» is the main button");
    await field.fill("а".repeat(530));
    assert.equal((await field.inputValue()).length, 500);
    assert.match(await lesson.innerText(), /500 из 500/);
    await field.fill("Проверили");
    assert.match(await lesson.innerText(), /9 из 500/);
    if (width === 375) assert.ok((await lesson.getByTestId("owner-remark-resolve").boundingBox()).height >= 44);
    await noSideways(page);
    await shot(page, "P7-window-reply-open", { asIs: true, viewportOnly: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("the link «Открыть урок в журнале» is the address of the journal of the lesson the schedule leads to (`lessonHref`)", async () => {
  const { page } = await open({});
  await counter(page, "Камол Эргашев").click();
  const link = dialog(page).getByTestId("owner-remark-journal");
  await link.waitFor();
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.match(await link.getAttribute("rel"), /noreferrer/);
  await page.close();
});

test("«Сейчас в зарплате» is what the server says: a lesson out of the pay says its reason; no `now_in_pay` - no such line (never a made-up one)", async () => {
  const remarks = body("owner_list_of_teacher_A").items;
  remarks[1].now_in_pay = { in_pay: false, text: "без отметки" };
  remarks[0].now_in_pay = null;
  const { page } = await open({ remarks });
  await counter(page, "Камол Эргашев").click();
  await dialog(page).getByTestId("owner-remark").first().waitFor();
  assert.equal(plain(await page.getByTestId("owner-remark-meta").nth(1).innerText()), "Сейчас в зарплате: без отметки · отправлено 26.11");
  assert.doesNotMatch(plain(await page.getByTestId("owner-remark-meta").nth(0).innerText()), /Сейчас/);
  const gone = body("owner_list_of_teacher_A").items;
  gone[1].now_in_pay = null;
  const other = await open({ remarks: gone });
  await counter(other.page, "Камол Эргашев").click();
  await other.page.getByTestId("owner-remark").first().waitFor();
  assert.doesNotMatch(plain(await other.page.getByTestId("owner-remark-meta").nth(1).innerText()), /Сейчас/);
  await other.page.close();
  await page.close();
});

// ── «Разобрано» ──────────────────────────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`${width}: «Разобрано» with a reply: ONE POST with the reply; the card goes to the closed ones (folded, with the reply and the day); the counter of the row goes 2 -> 1 and the signal is read again, with no reload of the page`, async () => {
    const state = { otherMonths: [] };
    const { page, calls, errors } = await open(state, { width });
    const loads = months(calls).length;
    await counter(page, "Камол Эргашев").click();
    const lesson = page.getByTestId("owner-remark").nth(1);
    await addReply(lesson, "Проверили: урок в расчёте");
    await lesson.getByTestId("owner-remark-resolve").click();
    await page.getByTestId("owner-remarks-closed").waitFor();
    assert.deepEqual(resolves(calls).map((call) => [call.path.split("/").slice(-2, -1)[0], call.body]), [[WED, { reply: "Проверили: урок в расчёте" }]]);
    assert.equal(await page.getByTestId("owner-remark").filter({ has: page.locator('[data-status="open"]') }).count() >= 0, true);
    assert.equal(await page.locator('[data-testid="owner-remark"][data-status="open"]').count(), 1);
    assert.equal(await page.getByTestId("owner-remarks-closed").evaluate((node) => node.open), false, "folded");
    assert.match(plain(await page.getByTestId("owner-remarks-closed").locator("summary").innerText()), /^Разобранные · 1/);
    await page.getByTestId("owner-remarks-closed").locator("summary").click();
    assert.equal(plain(await page.getByTestId("owner-remark-closed").innerText()), "Разобрано 02.12: Проверили: урок в расчёте");
    assert.equal(plain(await counter(page, "Камол Эргашев").innerText()), "1 замечание ›");
    assert.ok(months(calls).length > loads, "the rows are read again (quietly)");
    assert.equal(calls.filter((call) => call.path === "/auth/org/payroll/remark-months").length >= 2, true, "the signal is read again");
    assert.equal(await page.evaluate(() => window.__nav ?? []).then((all) => all.length), 0, "the page was not reloaded or moved");
    await shot(page, "P7d-resolved", { asIs: true, viewportOnly: true });
    await noSideways(page);
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("«Разобрано» with no reply (and with a reply field of spaces): the POST has no reply at all; the last card closed - «Открытых замечаний нет», the counter of the row is gone", async () => {
  const { page, calls } = await open({});
  await counter(page, "Камол Эргашев").click();
  await page.getByTestId("owner-remark").nth(0).getByTestId("owner-remark-resolve").click();
  await page.getByTestId("owner-remarks-closed").waitFor();
  await addReply(page.locator('[data-testid="owner-remark"][data-status="open"]'), "    ");
  await page.locator('[data-testid="owner-remark"][data-status="open"]').getByTestId("owner-remark-resolve").click();
  await page.getByTestId("owner-remarks-none").waitFor();
  assert.deepEqual(resolves(calls).map((call) => call.body), [{}, {}]);
  assert.equal(await page.getByTestId("owner-remarks-closed").locator("summary").innerText().then(plain), "Разобранные · 2");
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).first().click();
  await page.getByTestId("teacher-remarks").waitFor({ state: "detached" });
  assert.equal(await page.getByTestId("remark-months-line").count(), 0);
  await page.close();
});

test("two tabs: the remark was closed in the other tab with ANOTHER reply - the card STAYS ON VIEW (not in the fold) with the calm line «Уже разобрано ранее — ответ не изменён» and the STORED reply; the same reply says no such line", async () => {
  const state = { resolve: (request, n) => (n === 1 ? { json: { ...body("owner_resolve_again_returns_stored"), id: WED, reply: "Уже ответили в другой вкладке", resolved_on: "2026-12-01" } } : null) };
  const { page } = await open(state);
  await counter(page, "Камол Эргашев").click();
  const lesson = page.locator('[data-testid="owner-remark"]').filter({ hasText: "Математика 7" });
  await addReply(lesson, "Мой ответ");
  await lesson.getByTestId("owner-remark-resolve").click();
  // WITHOUT touching any fold: the line and the stored reply are on view at once, the fold is absent (nothing else is closed)
  const closed = page.getByTestId("owner-remarks-earlier").locator('[data-testid="owner-remark"][data-status="resolved"]');
  await closed.getByTestId("owner-remark-already").waitFor({ state: "visible" });
  assert.equal(await closed.getByTestId("owner-remark-already").isVisible(), true, "the line is visible without a press");
  assert.equal(plain(await closed.getByTestId("owner-remark-already").innerText()), "Уже разобрано ранее — ответ не изменён");
  assert.equal(await closed.getByTestId("owner-remark-closed").isVisible(), true, "the stored reply is visible without a press");
  assert.match(plain(await closed.getByTestId("owner-remark-closed").innerText()), /Уже ответили в другой вкладке/, "the stored reply is shown");
  assert.doesNotMatch(await closed.innerText(), /Мой ответ/);
  assert.equal(await page.getByTestId("owner-remarks-closed").count(), 0, "nothing else is closed - no fold");
  // the same reply (or a plain closing of an open one): goes to the fold, no such line; the fold counts only ITS cards
  const second = page.locator('[data-testid="owner-remark"][data-status="open"]');
  await second.getByTestId("owner-remark-resolve").click();
  await page.getByTestId("owner-remarks-none").waitFor();
  await page.getByTestId("owner-remarks-closed").waitFor();
  assert.equal(plain(await page.getByTestId("owner-remarks-closed").locator("summary").innerText()), "Разобранные · 1", "the card closed elsewhere is not in the count");
  assert.equal(await page.getByTestId("owner-remarks-closed").getByTestId("owner-remark-already").count(), 0, "the plainly closed card has no such line");
  assert.equal(await page.getByTestId("owner-remarks-earlier").getByTestId("owner-remark-already").isVisible(), true, "the earlier one stays on view");
  assert.equal(await page.getByTestId("owner-remark-already").count(), 1, "only the remark closed elsewhere says it");
  await page.close();
});

test("a double press of «Разобрано» is ONE request (the answer is slow)", async () => {
  const state = { resolve: async () => { await new Promise((resolve) => setTimeout(resolve, 600)); return null; } };
  const { page, calls } = await open(state);
  await counter(page, "Камол Эргашев").click();
  const button = page.getByTestId("owner-remark").nth(1).getByTestId("owner-remark-resolve");
  await button.click();
  await button.click({ force: true }).catch(() => {});
  await page.getByTestId("owner-remarks-closed").waitFor();
  assert.equal(resolves(calls).length, 1);
  await page.close();
});

for (const name of ["refuse_404_REMARK_NOT_FOUND", "refuse_422_REMARK_REPLY_INVALID", "refuse_422_REMARK_REPLY_INVALID_control_character"]) {
  test(`${name}: the words of the server at the card, the card stays open with its reply, «Разобрано» is there for another try; the counter does not move`, async () => {
    const state = { resolve: (request, n) => (n === 1 ? refusal(name) : null) };
    const { page, calls, errors } = await open(state);
    await counter(page, "Камол Эргашев").click();
    const lesson = page.getByTestId("owner-remark").nth(1);
    await addReply(lesson, "Ответ");
    await lesson.getByTestId("owner-remark-resolve").click();
    await lesson.getByTestId("owner-remark-error").waitFor();
    assert.equal(plain(await lesson.getByTestId("owner-remark-error").innerText()), plain(EXAMPLES[name].body.detail.message));
    assert.equal(await lesson.getByTestId("owner-remark-reply").inputValue(), "Ответ");
    assert.equal(await lesson.getByTestId("owner-remark-resolve").isDisabled(), false);
    assert.equal(plain(await counter(page, "Камол Эргашев").innerText()), "2 замечания ›");
    await lesson.getByTestId("owner-remark-resolve").click();
    await page.getByTestId("owner-remarks-closed").waitFor();
    assert.equal(resolves(calls).length, 2);
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("an answer of «Разобрано» that is not a remark: a calm failure at the card (never a silent «разобрано»), the counter does not move", async () => {
  const { page } = await open({ resolve: () => ({ json: { ok: true } }) });
  await counter(page, "Камол Эргашев").click();
  const lesson = page.getByTestId("owner-remark").nth(1);
  await lesson.getByTestId("owner-remark-resolve").click();
  await lesson.getByTestId("owner-remark-error").waitFor();
  assert.match(plain(await lesson.getByTestId("owner-remark-error").innerText()), /Не удалось закрыть замечание/);
  assert.equal(await page.getByTestId("owner-remarks-closed").count(), 0);
  await page.close();
});

// ── the states of the window ─────────────────────────────────────────────────────────────────────────────

test("loading: «Загрузка…» while the list comes; a failed read: the failure and «Повторить» (never «замечаний нет»); the retry shows the cards", async () => {
  const state = { fail: (path, n) => path === "/auth/org/payroll/remarks" && n === 1 };
  const { page, calls } = await open(state);
  await counter(page, "Камол Эргашев").click();
  await dialog(page).getByText("Не удалось загрузить замечания").waitFor();
  assert.equal(await page.getByTestId("owner-remarks-none").count(), 0);
  assert.equal(await page.getByTestId("owner-remark").count(), 0);
  await dialog(page).getByRole("button", { name: "Повторить" }).click();
  await page.getByTestId("owner-remark").first().waitFor();
  assert.equal(await page.getByTestId("owner-remark").count(), 2);
  assert.equal(calls.filter((call) => call.path === "/auth/org/payroll/remarks").length, 2);
  await page.close();
});

test("loading: the window says «Загрузка…» until the list comes", async () => {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", async (request) => {
    if (request.path === "/auth/org/payroll/remarks") await new Promise((resolve) => setTimeout(resolve, 700));
    return ownerServer({})(request);
  }, { width: 1280, height: 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["monthPage", OWNER, { search: "month=2026-11" }]);
  await run.page.waitForSelector('[data-testid="month-list"]');
  await counter(run.page, "Камол Эргашев").click();
  assert.equal(await text(run.page, "owner-remarks-loading"), "Загрузка…");
  await run.page.getByTestId("owner-remark").first().waitFor();
  assert.equal(await run.page.getByTestId("owner-remarks-loading").count(), 0);
  await run.page.close();
});

test("a list that is not a list (the server answered something else): the failure, not «замечаний нет»", async () => {
  const { page } = await open({ fail: null });
  await page.close();
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", (request) => (request.path === "/auth/org/payroll/remarks" ? { json: { items: "x" } } : ownerServer({})(request)), { width: 1280, height: 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["monthPage", OWNER, { search: "month=2026-11" }]);
  await run.page.waitForSelector('[data-testid="month-list"]');
  await counter(run.page, "Камол Эргашев").click();
  await dialog(run.page).getByRole("button", { name: "Повторить" }).waitFor();
  assert.equal(await run.page.getByTestId("owner-remarks-none").count(), 0);
  await run.page.close();
});

test("closed remarks (from the first read): below the open ones, folded; the closed card has the reply and NO field, NO «Разобрано»", async () => {
  const remarks = body("owner_list_of_teacher_A").items;
  remarks[1].status = "resolved";
  remarks[1].reply = "Проверили: урок в расчёте";
  remarks[1].resolved_on = "2026-11-27";
  const { page } = await open({ remarks });
  await counter(page, "Камол Эргашев").click();
  await page.getByTestId("owner-remark").first().waitFor();
  assert.equal(plain(await page.getByTestId("owner-remarks-closed").locator("summary").innerText()), "Разобранные · 1");
  assert.equal(await page.getByTestId("owner-remarks-closed").evaluate((node) => node.open), false);
  await page.getByTestId("owner-remarks-closed").locator("summary").click();
  const closed = page.locator('[data-testid="owner-remark"][data-status="resolved"]');
  assert.equal(plain(await closed.getByTestId("owner-remark-closed").innerText()), "Разобрано 27.11: Проверили: урок в расчёте");
  assert.equal(await closed.getByTestId("owner-remark-reply").count() + await closed.getByTestId("owner-remark-resolve").count(), 0);
  assert.equal(await page.locator('[data-testid="owner-remark"][data-status="open"]').count(), 1);
  await page.close();
});

for (const width of WIDTHS) {
  test(`${width}: a long name, a 500-letter text and a long reply wrap in the window and in the row: no sideways scroll, nothing cut`, async () => {
    const remarks = body("owner_list_of_teacher_A").items;
    const long = "Очень-длинное-слово-без-пробелов-".repeat(6) + " " + "и ещё много слов в тексте замечания ".repeat(12);
    remarks[1].text = long.slice(0, 500);
    remarks[0].group_name = null;
    const { page, errors } = await open({ remarks }, { width });
    await counter(page, "Камол Эргашев").click();
    await page.getByTestId("owner-remark").first().waitFor();
    await addReply(page.getByTestId("owner-remark").nth(1), "Ответ-".repeat(70));
    assert.equal(plain(await page.getByTestId("owner-remark-text").nth(1).innerText()), plain(long.slice(0, 500)));
    await noSideways(page);
    const box = await dialog(page).boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1, "the window is not cut");
    await shot(page, "P7e-long", { asIs: true, viewportOnly: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("the text and the reply are TEXT: markup in them is shown as it is, never made into elements", async () => {
  const remarks = body("owner_list_of_teacher_A").items;
  remarks[1].text = "<img src=x onerror=\"window.__hacked=1\"> <b>жирный</b>";
  const { page } = await open({ remarks });
  await counter(page, "Камол Эргашев").click();
  await page.getByTestId("owner-remark").first().waitFor();
  assert.equal(plain(await page.getByTestId("owner-remark-text").nth(1).innerText()), "<img src=x onerror=\"window.__hacked=1\"> <b>жирный</b>");
  assert.equal(await dialog(page).locator("img, b").count(), 0);
  assert.equal(await page.evaluate(() => window.__hacked), undefined);
  await page.close();
});

test("the owner's page reads no remark of a role that is not the owner: the teacher is shown the forbidden state (no counter, no signal asked)", async () => {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", ownerServer({}), { width: 1280, height: 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["monthPage", { role: "teacher", org_role: "teacher" }, { search: "month=2026-11" }]);
  await run.page.waitForTimeout(500);
  assert.equal(await run.page.getByTestId("teacher-remarks").count(), 0);
  assert.equal(await run.page.getByTestId("month-list").count(), 0);
  assert.equal(signals(run.calls).length, 0, "the signal over the months is not even asked");
  await run.page.close();
});
