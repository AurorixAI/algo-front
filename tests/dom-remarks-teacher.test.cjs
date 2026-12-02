// TEACHER-PAYROLL step 2 (screens): «Сообщить о неточности» of the TEACHER in a real browser (headless Chromium, the REAL components, the server answered by `route`) - one test per frame of the app
// (artifacts/design-teacher-payroll/frames: P6a, P6b, P6v, P6g, P6d, P6e, P6f) and per point of the lead's list, at 1280 and at 375, on the REAL answers of the server (tests/fixtures/remarks/s2-examples.json; the
// profile of Kamol, November 2026).  The day is fixed (LESSONS 212): 02.12.2026 - November is the previous month; the last day and the 1st have their own tests.  The expectations are counted by hand:
// the profile has 11 lessons in the groups and 4 that did not get in = 15 lessons + «Урока нет в списке» = 16 choices; a remark is sent about group + date + lesson; the money of the screen never moves (1 175 000 сум).
// FT2_SHOT=<dir> writes a snapshot of every frame at 1280 and 375 (tests/helpers/ft2-shot.cjs).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { variants } = require("./helpers/my-payroll-answers.cjs");
const { EXAMPLES, TODAY, body, clone, plain, profiles, refusal, teacherServer } = require("./helpers/remarks-answers.cjs");

const ctx = setup(test);
const NOISE = /Failed to load resource: the server responded with a status of (40[49]|422|429|500)/;
const WIDTHS = [1280, 375];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MATH_WED = { group_id: "fc465957-95de-5bb8-882b-131130fedc11", date: "2026-11-04", lesson_id: "lesson-wed" };
const MATH_FRI_20 = "пт, 20.11 · 17:00";

async function open(state, { width = 1280, search = "month=2026-11", today = TODAY, wait = '[data-testid="my-profile-summary"]' } = {}) {
  const run = await openPage(ctx.browser, "my-payroll.entry.tsx", teacherServer(state), { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate((s) => window.mount(s), search);
  if (wait) await run.page.waitForSelector(wait);
  return run;
}
const stand = (profile, extra = {}) => ({ profiles: { "2026-11": profile }, ...extra });
const text = async (page, testId) => plain(await page.getByTestId(testId).first().innerText());
const texts = async (page, testId) => (await page.getByTestId(testId).allInnerTexts()).map(plain);
/** The text a screen reader and a copy read (textContent as it is, no normalising): the words and the day are parted by ONE real space, not by a style gap. */
const rawTexts = async (page, testId) => page.getByTestId(testId).evaluateAll((nodes) => nodes.map((node) => node.textContent));
async function noSideways(page) {
  const probe = await page.evaluate(layoutProbe, "main");
  assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
}
const clean = (errors) => errors.filter((line) => !NOISE.test(line));
const posts = (calls) => calls.filter((call) => call.method === "POST" && call.path === "/auth/org/me/payroll/remarks");
const profileCalls = (calls) => calls.filter((call) => call.path === "/auth/org/me/payroll/profile");
/** Opens the window and (optionally) the list of lessons. */
async function openWindow(page, { list = false } = {}) {
  await page.getByTestId("my-remark-link").click();
  await page.getByTestId("my-remark-dialog").waitFor();
  if (list) await page.getByTestId("my-remark-lesson").click();
}
async function pick(page, label) {
  await page.getByTestId("my-remark-lesson").click();
  await page.getByRole("option", { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
}
async function write(page, value) { await page.getByTestId("my-remark-text-field").fill(value); }
const dialog = (page) => page.getByRole("dialog");

// ── P6a: the link ────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P6a ${width}: ONE quiet line «Нашли неточность? Сообщить центру» under «Не вошли в зарплату» - no button in any row of a lesson; the money of the screen is as it was`, async () => {
    const { page, errors } = await open(stand(profiles.none()), { width });
    assert.equal(await text(page, "my-remark-line"), "Нашли неточность? Сообщить центру");
    assert.equal(await page.getByTestId("my-remark-link").count(), 1);
    assert.equal(await page.getByTestId("my-remark-link").evaluate((node) => node.tagName), "BUTTON");
    const boxes = await page.evaluate(() => {
      const bottom = (id) => document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect().bottom;
      return { notCounted: bottom("my-not-counted"), link: bottom("my-remark-line") };
    });
    assert.ok(boxes.link > boxes.notCounted, "the line is under the block «Не вошли»");
    assert.equal(await page.locator('[data-testid="my-lesson-row"] [data-testid="my-remark-link"], [data-testid="my-not-counted"] [data-testid="my-remark-link"], [data-testid="my-groups"] [data-testid="my-remark-link"]').count(), 0);
    assert.match(await text(page, "my-profile-summary"), /1 175 000 сум/);
    assert.equal(await page.getByTestId("my-remarks").count(), 0, "no remark - no block «Замечания»");
    assert.ok((await page.getByTestId("my-remark-link").boundingBox()).height >= (width === 375 ? 44 : 24), "a 44 px tap zone on a phone");
    await noSideways(page);
    await shot(page, "P6a-link", { asIs: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P6a: with NO block «Не вошли» the line stands under the groups; a month without lessons has the line too (only «Урока нет в списке» is left to say)", async () => {
  const noBlock = profiles.none();
  Object.assign(noBlock, { not_counted: [], not_counted_count: 0 });
  const one = await open(stand(noBlock));
  assert.equal(await one.page.getByTestId("my-not-counted").count(), 0);
  const where = await one.page.evaluate(() => [document.querySelector('[data-testid="my-groups"]').getBoundingClientRect().bottom, document.querySelector('[data-testid="my-remark-line"]').getBoundingClientRect().top]);
  assert.ok(where[1] > where[0]);
  await one.page.close();
  const empty = profiles.none();
  Object.assign(empty, { total: 0, lessons_held: 0, lessons_in_pay: 0, not_counted_count: 0, groups: [], not_counted: [] });
  const two = await open(stand(empty), { wait: '[data-testid="my-profile-empty"]' });
  assert.equal(await two.page.getByTestId("my-remark-link").count(), 1);
  await openWindow(two.page, { list: true });
  assert.deepEqual(await two.page.getByRole("option").allInnerTexts().then((all) => all.map(plain)), ["Урока нет в списке"]);
  await two.page.close();
});

test("P6a: a month with NO sum (no rate yet) has the link; the window offers only «Урока нет в списке»", async () => {
  const noRate = profiles.none();
  Object.assign(noRate, { total: null, no_total_reason: "no_rate", lessons_in_pay: null, not_counted_count: 0, groups: [], not_counted: null, text: "Сумма появится, когда владелец задаст ставку" });
  const { page } = await open(stand(noRate), { wait: '[data-testid="my-profile-text"]' });
  assert.equal(await page.getByTestId("my-remark-link").count(), 1);
  await openWindow(page, { list: true });
  assert.equal(await page.getByRole("option").count(), 1);
  assert.equal(plain(await page.getByRole("option").first().innerText()), "Урока нет в списке");
  await page.close();
});

test("P6a: the link is in the CURRENT and the PREVIOUS month only - the 2nd, the 1st and the last day of December (LESSONS 212); October never; the turn of the year", async () => {
  for (const [today, month, want] of [["2026-12-02", "2026-11", 1], ["2026-12-01", "2026-11", 1], ["2026-12-31", "2026-11", 1], ["2026-12-31", "2026-12", 1], ["2026-12-01", "2026-10", 0], ["2026-12-31", "2026-10", 0], ["2027-01-01", "2026-12", 1], ["2027-01-01", "2026-11", 0]]) {
    const profile = profiles.none();
    Object.assign(profile, { month, title: month });
    const { page } = await open({ profiles: { [month]: profile } }, { search: `month=${month}`, today });
    assert.equal(await page.getByTestId("my-remark-link").count(), want, `${today} / ${month}`);
    await page.close();
  }
});

test("P6a: a centre that has not chosen what it pays for (409 PAYROLL_BASIS_REQUIRED) - no link, the existing state «центр не настроил расчёт»", async () => {
  const { page } = await open({ profiles: { "2026-11": () => refusal("refuse_409_PAYROLL_BASIS_REQUIRED_profile") } }, { wait: null });
  await page.getByText("Центр ещё не настроил расчёт зарплаты").first().waitFor();
  assert.equal(await page.getByTestId("my-remark-link").count(), 0);
  await page.close();
});

test("P6a: the payouts tab has no link (the line is at the bottom of «Уроки»)", async () => {
  const { page } = await open(stand(Object.assign(variants.saved(), { remarks: [], remarks_left_today: 10 })));
  assert.equal(await page.getByTestId("my-remark-link").count(), 1);
  await page.getByRole("tab", { name: "Выплаты" }).click();
  assert.equal(await page.getByTestId("my-remark-link").count(), 0);
  await page.close();
});

// ── P6b, P6v: the window ───────────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P6b/P6v ${width}: the window «Сообщить о неточности»: «Урок» is a choice of the 15 lessons of the month (each with where it is now) and «Урока нет в списке» last; «Что не так» has a counter; «Отправить» is off with its reason`, async () => {
    const { page, calls, errors } = await open(stand(profiles.open()), { width });
    await openWindow(page);
    assert.equal(plain(await dialog(page).getByRole("heading").first().innerText()), "Сообщить о неточности");
    assert.equal(plain(await dialog(page).locator("label").first().innerText()), "Урок");
    assert.equal(plain(await dialog(page).locator("label").nth(1).innerText()), "Что не так");
    assert.equal(await text(page, "my-remark-dialog"), (await text(page, "my-remark-dialog")), "read");
    assert.match(await dialog(page).innerText(), /0 из 500/);
    const send = page.getByTestId("my-remark-send");
    assert.equal(await send.isDisabled(), true);
    assert.match(plain(await dialog(page).innerText()), /Выберите урок/, "the line why it is off");
    await shot(page, "P6c-window-empty", { asIs: true, viewportOnly: true });
    await page.getByTestId("my-remark-lesson").click();
    const options = (await page.getByRole("option").allInnerTexts()).map(plain);
    assert.equal(options.length, 16);
    assert.equal(options[0], "ср, 25.11 · 17:00 Математика 7 · Перенесён на 27.11");
    assert.equal(options[1], "вт, 24.11 · 15:00 Индивидуально: Азизов · в зарплате · 25 000 сум");
    assert.equal(options[15], "Урока нет в списке");
    assert.deepEqual(await page.getByRole("option").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-disabled") === "true")).then((all) => all.map((flag, index) => (flag ? index : -1)).filter((index) => index >= 0)), [2, 14], "the lesson that waits for the centre (23.11) and the one with a remark (04.11)");
    assert.equal(options[2], "пн, 23.11 · 17:00 Математика 7 · Этот урок уже ждёт решения центра — ответ появится здесь.");
    assert.equal(options[14], "ср, 04.11 · 17:00 Математика 7 · По этому уроку замечание уже отправлено и ждёт ответа.");
    assert.equal(options[3], "пт, 20.11 · 17:00 Математика 7 · Без отметки · можно отметить самому");
    await shot(page, "P6b-lessons", { asIs: true, viewportOnly: true });
    await page.getByRole("option", { name: new RegExp(`^${MATH_FRI_20}`) }).click();
    await write(page, "Урок был: 20.11 провёл группу, посещаемость отметил в журнале на следующий день.");
    assert.match(await dialog(page).innerText(), /80 из 500/);
    assert.equal(await send.isDisabled(), false);
    await shot(page, "P6v-window-filled", { asIs: true, viewportOnly: true });
    await noSideways(page);
    assert.equal(posts(calls).length, 0, "nothing is sent while the window is being filled");
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P6b: a lesson that cannot be written about (a remark is waiting / the centre decides) is NOT chosen by a click; the phrase is the server's own", async () => {
  const { page, calls } = await open(stand(profiles.open()));
  await openWindow(page);
  await page.getByTestId("my-remark-lesson").click();
  await page.getByRole("option", { name: /^пн, 23.11/ }).click({ force: true });
  assert.match(await text(page, "my-remark-lesson"), /Выберите урок/, "still nothing chosen");
  await page.keyboard.press("Escape");
  await write(page, "Проверьте этот урок, пожалуйста");
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), true);
  assert.equal(posts(calls).length, 0);
  await page.close();
});

test("P6b: the text is 3-500: two letters keep «Отправить» off with its reason, three turn it on, the field takes no more than 500 (the counter says so)", async () => {
  const { page } = await open(stand(profiles.none()));
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "ab");
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), true);
  assert.match(plain(await dialog(page).innerText()), /Опишите, что не так: от 3 знаков/);
  await write(page, "abc");
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), false);
  await write(page, "я".repeat(600));
  assert.match(await dialog(page).innerText(), /500 из 500/);
  assert.equal((await page.getByTestId("my-remark-text-field").inputValue()).length, 500);
  await page.close();
});

// ── sending ──────────────────────────────────────────────────────────────────────────────────────────

test("sending a remark about a lesson: ONE POST with the month, the group, the date, the lesson and the text; an Idempotency-Key (a UUID); the window closes; the profile is read again and the block «Замечания» shows it", async () => {
  const state = { profiles: { "2026-11": () => ({ json: state.posts.length ? profiles.open() : profiles.none() }) } };
  const { page, calls, errors } = await open(state);
  const before = await text(page, "my-profile-summary");
  await openWindow(page);
  await pick(page, "ср, 04.11");
  await write(page, "  Урок не вошёл в зарплату, проверьте, пожалуйста  ");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(posts(calls).length, 1);
  assert.deepEqual(JSON.parse(posts(calls)[0].body ? JSON.stringify(posts(calls)[0].body) : "{}"), { month: "2026-11", ...MATH_WED, text: "Урок не вошёл в зарплату, проверьте, пожалуйста" });
  assert.match(posts(calls)[0].headers["idempotency-key"], UUID);
  await page.getByTestId("my-remark-state").first().waitFor();
  assert.equal(profileCalls(calls).length, 2, "the profile is read again after the success");
  assert.equal(await text(page, "my-profile-summary"), before, "the money of the screen is as it was");
  await page.getByTestId("my-remark-lesson").count();
  assert.deepEqual(clean(errors), []);
  await page.close();
});

test("sending «Урока нет в списке»: the body has the month and the text, NO group, date or lesson", async () => {
  const { page, calls } = await open(stand(profiles.none()));
  await openWindow(page);
  await pick(page, "Урока нет в списке");
  await write(page, "Моих уроков нет в списке");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.deepEqual(posts(calls).map((call) => call.body), [{ month: "2026-11", text: "Моих уроков нет в списке" }]);
  await page.close();
});

test("a double press is ONE request (the answer is slow); the button waits", async () => {
  const state = stand(profiles.none(), { create: async () => { await new Promise((resolve) => setTimeout(resolve, 600)); return { status: 201, json: body("create_201_about_a_lesson") }; } });
  const { page, calls } = await open(state);
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  const send = page.getByTestId("my-remark-send");
  await send.click();
  await send.click({ force: true }).catch(() => {});
  await page.keyboard.press("Enter");
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(posts(calls).length, 1);
  await page.close();
});

test("a repeat after a failure of the server (5xx: the first try may have got through) is the SAME key; after the refusals of the server it is the same key too (one key per opening); a NEW opening has a NEW key", async () => {
  const state = stand(profiles.none(), { create: (request, n) => (n === 1 ? { status: 500, json: { detail: { message: "Сервис не отвечает" } } } : n === 2 ? refusal("refuse_422_REMARK_TEXT_INVALID") : { status: 200, json: body("create_200_repeat_same_key_same_body") }) });
  const { page, calls } = await open(state);
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-refusal").waitFor();
  assert.equal(await text(page, "my-remark-refusal"), "Сервис не отвечает");
  await page.getByTestId("my-remark-send").click();
  await page.waitForFunction(() => /Опишите/.test(document.querySelector('[data-testid="my-remark-refusal"]')?.textContent ?? "") || document.querySelector('[data-testid="my-remark-refusal"]')?.textContent !== "Сервис не отвечает");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  const keys = posts(calls).map((call) => call.headers["idempotency-key"]);
  assert.equal(keys.length, 3);
  assert.equal(new Set(keys).size, 1, "the same key for the whole opening");
  await page.getByTestId("my-remark-link").click();
  await page.getByTestId("my-remark-dialog").waitFor();
  await pick(page, MATH_FRI_20);
  await write(page, "Ещё одно замечание");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  const fourth = posts(calls)[3].headers["idempotency-key"];
  assert.notEqual(fourth, keys[0]);
  assert.match(fourth, UUID);
  await page.close();
});

// every refusal of the server: its own words in the window, the window stays open, the text and the lesson stay, «Отправить» is there for another try
const REFUSALS = Object.keys(EXAMPLES).filter((name) => /^refuse_(409|422)_(REMARK_|MONTH_INVALID|IDEMPOTENCY)/.test(name) && !/NOT_FOUND|REPLY|IDEMPOTENCY|REMARK_EXISTS/.test(name));

for (const name of REFUSALS) {
  test(`refusal ${name}: the words of the server in the window (a notice), the window stays, the lesson and the text stay, the profile is not read again`, async () => {
    const { page, calls, errors } = await open(stand(profiles.none(), { create: () => refusal(name) }));
    await openWindow(page);
    await pick(page, MATH_FRI_20);
    await write(page, "Проверьте, пожалуйста");
    await page.getByTestId("my-remark-send").click();
    await page.getByTestId("my-remark-refusal").waitFor();
    assert.equal(await text(page, "my-remark-refusal"), plain(EXAMPLES[name].body.detail.message));
    assert.equal(await page.getByTestId("my-remark-dialog").count(), 1);
    assert.equal(await page.getByTestId("my-remark-text-field").inputValue(), "Проверьте, пожалуйста");
    assert.match(await text(page, "my-remark-lesson"), /пт, 20.11 · 17:00/);
    assert.equal(await page.getByTestId("my-remark-send").isDisabled(), false, "another try is possible");
    assert.equal(profileCalls(calls).length, 1);
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

// the remark about this lesson is already there (a second tab, a repeat with a key that was used): nothing to fix in the window - it closes, the profile is read again, ONE calm line, no word about a key
for (const name of ["refuse_409_REMARK_EXISTS_lesson", "refuse_409_REMARK_EXISTS_no_lesson", "refuse_409_IDEMPOTENCY_MISMATCH"]) {
  test(`${name}: the window closes, the profile is read again, a calm line (the server's words for REMARK_EXISTS, «Замечание по этому уроку уже отправлено» for the key) - no technical word`, async () => {
    const { page, calls } = await open(stand(profiles.none(), { create: () => refusal(name) }));
    await openWindow(page);
    await pick(page, MATH_FRI_20);
    await write(page, "Проверьте, пожалуйста");
    await page.getByTestId("my-remark-send").click();
    await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
    const want = name.includes("IDEMPOTENCY") ? "Замечание по этому уроку уже отправлено" : plain(EXAMPLES[name].body.detail.message);
    assert.equal(plain(await page.getByTestId("my-remark-sent-note").innerText()), want);
    assert.doesNotMatch(await page.getByTestId("my-remark-sent-note").innerText(), /ключ|idempot/i);
    assert.equal(profileCalls(calls).length, 2);
    assert.equal(await page.getByTestId("my-remark-refusal").count(), 0);
    await page.close();
  });
}

test("one key per opening WHILE the body is the same; a changed text or a changed lesson after a failed try is a NEW key (no dead end: the server never sees one key with two bodies)", async () => {
  const state = stand(profiles.none(), { create: (request, n) => (n < 4 ? { status: 500, json: { detail: { message: "Сервис не отвечает" } } } : { status: 201, json: body("create_201_about_a_lesson") }) });
  const { page, calls } = await open(state);
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  const send = async () => { await page.getByTestId("my-remark-send").click(); await page.getByTestId("my-remark-refusal").waitFor(); };
  await send();
  await page.getByTestId("my-remark-text-field").fill("  Проверьте, пожалуйста  ");   // the same body (the ends are cut)
  await send();
  await write(page, "Проверьте внимательнее");                                         // a changed text
  await send();
  await pick(page, "ср, 04.11");                                         // a changed lesson, the text as it was
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  const sent = posts(calls).map((call) => ({ key: call.headers["idempotency-key"], body: JSON.stringify(call.body) }));
  assert.equal(sent.length, 4);
  assert.equal(sent[0].key, sent[1].key, "the same body - the same key");
  assert.equal(sent[0].body, sent[1].body);
  assert.notEqual(sent[2].key, sent[1].key, "a changed text - a new key");
  assert.notEqual(sent[3].key, sent[2].key, "a changed lesson - a new key");
  for (const item of sent) assert.match(item.key, UUID);
  assert.equal(new Set(sent.map((item) => item.key + item.body)).size, 3, "no key ever goes with two different bodies");
  await page.close();
});

test("the limit of the day is told by the CODE only: another 429 (the general limiter of the rate) is an ordinary refusal - the form and the typed text stay, a repeat is possible", async () => {
  const state = stand(profiles.none(), { create: (request, n) => (n === 1 ? { status: 429, json: { detail: { message: "Слишком много запросов. Подождите минуту." } } } : { status: 201, json: body("create_201_about_a_lesson") }) });
  const { page, calls } = await open(state);
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-refusal").waitFor();
  assert.equal(await text(page, "my-remark-refusal"), "Слишком много запросов. Подождите минуту.");
  assert.equal(await page.getByTestId("my-remark-limit").count(), 0, "no «предел дня»");
  assert.equal(await page.getByTestId("my-remark-text-field").inputValue(), "Проверьте, пожалуйста");
  assert.match(await text(page, "my-remark-lesson"), /пт, 20.11 · 17:00/);
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), false);
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(posts(calls).length, 2);
  await page.close();
});

test("a lesson with no id is not offered in the window (a remark cannot be taken without it): 15 lessons + «Урока нет в списке» = 16, minus the lesson of 20.11 with no id", async () => {
  const raw = profiles.none();
  const item = raw.not_counted.find((entry) => entry.date === "2026-11-20");
  delete item.lesson_id;
  const { page } = await open(stand(raw));
  await openWindow(page, { list: true });
  assert.equal(await page.getByRole("option").count(), 15);
  assert.equal(await page.getByRole("option", { name: /^пт, 20.11/ }).count(), 0);
  await page.close();
});

test("the lesson chosen in the window became unavailable after the quiet reread (the centre decided meanwhile): the choice is cleared, the field says «Выберите урок», the hint under the button says the same", async () => {
  const first = profiles.none();
  const later = profiles.none();
  const unmarked = later.not_counted.find((entry) => entry.date === "2026-11-20");
  Object.assign(unmarked, { can_remark: false, remark_blocked_text: "Этот урок уже ждёт решения центра — ответ появится здесь." });
  let reads = 0;
  const { page } = await open({ profiles: { "2026-11": () => { reads += 1; return { json: reads === 1 ? first : later }; } } });
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  assert.match(await text(page, "my-remark-lesson"), /пт, 20.11 · 17:00/);
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), false);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /Выберите урок/.test(document.querySelector('[data-testid="my-remark-lesson"]')?.textContent ?? ""));
  assert.equal(await page.getByTestId("my-remark-send").isDisabled(), true);
  assert.match(plain(await dialog(page).innerText()), /Выберите урок/);
  assert.equal(await page.getByTestId("my-remark-text-field").inputValue(), "Проверьте, пожалуйста", "the text stays");
  await page.close();
});

for (const width of WIDTHS) {
  test(`P6e ${width}: the 11th remark of the day (429 REMARK_LIMIT): the server's phrase in the window, nothing to fill, ONE button «Закрыть»`, async () => {
    const { page, errors } = await open(stand(profiles.none(), { create: () => refusal("refuse_429_REMARK_LIMIT") }), { width });
    await openWindow(page);
    await pick(page, MATH_FRI_20);
    await write(page, "Проверьте, пожалуйста");
    await page.getByTestId("my-remark-send").click();
    await page.getByTestId("my-remark-limit").waitFor();
    assert.equal(await text(page, "my-remark-limit"), plain(EXAMPLES.refuse_429_REMARK_LIMIT.body.detail.message));
    assert.equal(await page.getByTestId("my-remark-limit").getAttribute("data-variant"), "info", "the limit is a state of the day, not a failure: a calm notice");
    assert.equal(await page.getByTestId("my-remark-limit").getAttribute("role"), "status", "never an alert");
    assert.equal(await page.getByTestId("my-remark-send").count(), 0);
    assert.equal(await page.getByTestId("my-remark-lesson").count(), 0);
    assert.deepEqual((await dialog(page).getByRole("button").allInnerTexts()).map(plain).filter((name) => name && !/^Закрыть/.test(name) === false), ["Закрыть"]);
    await shot(page, "P6e-limit", { asIs: true, viewportOnly: true });
    await noSideways(page);
    assert.deepEqual(clean(errors), []);
    await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).first().click();
    await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
    await page.close();
  });
}

test("the limit is known BEFORE a try (`remarks_left_today` = 0): the window says it at once, with no lesson to choose", async () => {
  const empty = profiles.none();
  empty.remarks_left_today = 0;
  const { page, calls } = await open(stand(empty));
  await openWindow(page);
  assert.match(await text(page, "my-remark-limit"), /Предел замечаний на сегодня исчерпан/);
  assert.equal(await page.getByTestId("my-remark-limit").getAttribute("data-variant"), "info");
  assert.equal(await page.getByTestId("my-remark-lesson").count(), 0);
  assert.equal(posts(calls).length, 0);
  await page.close();
});

test("9 left today is no limit: the window is the usual one", async () => {
  const profile = profiles.none();
  profile.remarks_left_today = 1;
  const { page } = await open(stand(profile));
  await openWindow(page);
  assert.equal(await page.getByTestId("my-remark-limit").count(), 0);
  assert.equal(await page.getByTestId("my-remark-lesson").count(), 1);
  await page.close();
});

test("«Отмена» and the cross close the window with nothing sent", async () => {
  const { page, calls } = await open(stand(profiles.none()));
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  await dialog(page).getByRole("button", { name: "Отмена" }).click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(posts(calls).length, 0);
  await page.getByTestId("my-remark-link").click();
  assert.match(await text(page, "my-remark-lesson"), /Выберите урок/, "a new opening is empty");
  await page.close();
});

// ── P6g, P6d, P6e: the trace ────────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P6g ${width}: the lesson with a remark says only «замечание отправлено» (no text, no reply) under «в расчёте»; the block «Замечания · 2» at the bottom holds ALL remarks of the month, the newest first: the snapshot of the lesson or «Урока нет в списке», the text, the state`, async () => {
    const raw = profiles.open();
    const [free, wed] = [raw.remarks.find((item) => !item.lesson_id), raw.remarks.find((item) => item.lesson_id)];
    free.sent_on = "2026-11-26";
    wed.sent_on = "2026-11-30";
    const { page, errors } = await open(stand(raw), { width });
    await page.getByTestId("my-group-toggle").first().click();   // «Математика 7» opens: the lesson of 04.11 is in it
    const rows = page.getByTestId("my-lesson-row");
    await rows.first().waitFor();
    const row = rows.filter({ hasText: "ср, 04.11" });
    assert.equal(plain(await row.getByTestId("my-remark-trace").innerText()), "замечание отправлено");
    assert.doesNotMatch(await row.innerText(), /проверьте, пожалуйста|Замечание отправлено 26/, "the row of the lesson does not carry the text of the remark");
    assert.equal(await page.getByTestId("my-remark-trace").count(), 1, "one trace: under the lesson");
    assert.equal(await rows.filter({ hasText: "пт, 06.11" }).getByTestId("my-remark-trace").count(), 0);
    assert.equal(plain(await page.getByTestId("my-remarks").locator("h2").innerText()), "Замечания · 2");
    assert.deepEqual(await texts(page, "my-remark-title"), ["Математика 7 · ср, 04.11 · 17:00", "Урока нет в списке"], "ALL remarks, with a lesson and without; the newest first");
    assert.deepEqual(await texts(page, "my-remark-state"), ["Замечание отправлено 30.11", "Замечание отправлено 26.11"]);
    assert.deepEqual(await rawTexts(page, "my-remark-state"), ["Замечание отправлено 30.11", "Замечание отправлено 26.11"], "one real space between the words and the day");
    assert.equal(await page.getByTestId("my-remark-text").count(), 2);
    assert.equal(await page.getByTestId("my-remark-state").first().locator("svg").count(), 0, "a sent one has no tick");
    const where = await page.evaluate(() => [document.querySelector('[data-testid="my-remarks"]').getBoundingClientRect().top, document.querySelector('[data-testid="my-remark-line"]').getBoundingClientRect().top, document.querySelector('[data-testid="my-not-counted"]').getBoundingClientRect().bottom]);
    assert.ok(where[0] >= where[2] && where[1] > where[0], "«Замечания» are under «Не вошли», the link is under them");
    await noSideways(page);
    await shot(page, "P6g-trace", { asIs: true });
    await shot(page, "P6-remarks-block", { asIs: true });
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P6g: the remark about a lesson of «Не вошли в зарплату» stands as the third quiet line of that row", async () => {
  const raw = profiles.none();
  const unmarked = raw.not_counted.find((item) => item.reason_code === "unmarked");
  raw.remarks = [{ ...body("owner_list_of_teacher_A").items[1], group_id: unmarked.group_id, date: unmarked.date, lesson_id: unmarked.lesson_id, group_name: unmarked.group_name }].map(({ id, month, group_id, date, lesson_id, group_name, start, end, text, status, sent_on, reply, resolved_on }) => ({ id, month, group_id, date, lesson_id, group_name, start, end, text, status, sent_on, reply, resolved_on }));
  const { page } = await open(stand(raw));
  const row = page.getByTestId("my-not-counted").locator("li").filter({ hasText: "пт, 20.11" });
  assert.equal(plain(await row.getByTestId("my-remark-trace").innerText()), "замечание отправлено");
  assert.equal(await page.getByTestId("my-remarks").count(), 1, "the block holds ALL remarks of the month, this one too");
  assert.equal(plain(await page.getByTestId("my-remarks").locator("h2").innerText()), "Замечания · 1");
  await page.close();
});

for (const width of WIDTHS) {
  test(`P6d ${width}: the closed remark: under its lesson only «замечание разобрано» (the long reply does not grow the row); in the block «Разобрано 27.11» with a tick in the main tone, the reply of the centre on a line of its own (text-sm), the date small; the reply is TEXT, never markup; a sent one is quieter`, async () => {
    const raw = profiles.resolved();
    const hostile = "<img src=x onerror=\"window.__hacked=1\"> " + "Очень-длинный-ответ-без-пробелов-".repeat(8) + " и ещё слова, которые переносятся на следующую строку";
    raw.remarks[0] = { ...raw.remarks[0], status: "resolved", reply: hostile, resolved_on: "2026-11-27" };
    const { page, errors } = await open(stand(raw), { width });
    await page.getByTestId("my-group-toggle").first().click();
    await page.getByTestId("my-lesson-row").first().waitFor();
    const wed = page.getByTestId("my-lesson-row").filter({ hasText: "ср, 04.11" });
    assert.equal(plain(await wed.getByTestId("my-remark-trace").innerText()), "замечание разобрано");
    assert.doesNotMatch(await wed.innerText(), /Проверили/, "the reply is read in the block only");
    const free = page.getByTestId("my-remark-row").filter({ hasText: "Урока нет в списке" });
    const state = free.getByTestId("my-remark-state");
    assert.equal(plain(await state.innerText()), "Разобрано 27.11");
    assert.equal(await state.locator("svg").count(), 1, "a small tick");
    assert.equal(plain(await free.getByTestId("my-remark-reply").innerText()), plain(hostile));
    assert.match(await free.getByTestId("my-remark-reply").getAttribute("class"), /text-sm/);
    const tone = await page.evaluate(() => {
      const color = (node) => getComputedStyle(node).color;
      const row = [...document.querySelectorAll('[data-testid="my-remark-row"]')][0];
      const done = row.querySelector('[data-testid="my-remark-state"]');
      return { done: color(done.querySelector("span")), date: getComputedStyle(done.querySelector("[data-testid=my-remark-day]")).fontSize, text: getComputedStyle(row.querySelector('[data-testid="my-remark-reply"]')).fontSize, bg: getComputedStyle(done).backgroundColor };
    });
    assert.ok(parseFloat(tone.date) < parseFloat(tone.text), `the date is smaller than the reply (${tone.date} < ${tone.text})`);
    assert.equal(tone.bg, "rgba(0, 0, 0, 0)", "no fill");
    assert.equal(await page.locator("main img").count(), 0);
    assert.equal(await page.evaluate(() => window.__hacked), undefined);
    await noSideways(page);
    await shot(page, "P6d-closed", { asIs: true });
    const noReply = profiles.resolved();
    noReply.remarks[1].reply = null;
    const second = await open(stand(noReply), { width });
    await second.page.getByTestId("my-group-toggle").first().click();
    await second.page.getByTestId("my-lesson-row").first().waitFor();
    assert.equal(plain(await second.page.getByTestId("my-lesson-row").filter({ hasText: "ср, 04.11" }).getByTestId("my-remark-trace").innerText()), "замечание разобрано");
    assert.equal(await second.page.getByTestId("my-remark-row").filter({ hasText: "Математика 7 · ср, 04.11" }).getByTestId("my-remark-reply").count(), 0, "no reply - no line of it");
    assert.deepEqual(clean(errors), []);
    await second.page.close();
    await page.close();
  });
}

test("a closed remark is in the main tone and a sent one is muted (the colours differ; no green fill)", async () => {
  const raw = profiles.resolved();
  raw.remarks[0] = { ...raw.remarks[0], status: "open", reply: null, resolved_on: null };
  const { page } = await open(stand(raw));
  const colors = await page.evaluate(() => [...document.querySelectorAll('[data-testid="my-remark-row"]')].map((row) => {
    const state = row.querySelector('[data-testid="my-remark-state"]');
    return { status: row.dataset.status, color: getComputedStyle(state.querySelector("span")).color, bg: getComputedStyle(state).backgroundColor };
  }));
  const [sent, done] = [colors.find((item) => item.status === "open"), colors.find((item) => item.status === "resolved")];
  assert.notEqual(sent.color, done.color);
  assert.deepEqual([sent.bg, done.bg], ["rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"]);
  await page.close();
});

test("P6d: the remark whose lesson is not in the profile any more stands in the block with the group and the day of its snapshot (the title is the same as before the lesson fell out); no trace under any lesson", async () => {
  const raw = profiles.resolved();
  raw.groups[0].lessons = raw.groups[0].lessons.filter((lesson) => lesson.date !== "2026-11-04");
  raw.groups[0].lessons_count = raw.groups[0].lessons.length;
  const { page } = await open(stand(raw));
  await page.getByTestId("my-remarks").waitFor();
  assert.deepEqual(await texts(page, "my-remark-title"), ["Урока нет в списке", "Математика 7 · ср, 04.11 · 17:00"]);
  assert.deepEqual(await texts(page, "my-remark-state"), ["Замечание отправлено 26.11", "Разобрано 26.11"]);
  assert.deepEqual(await rawTexts(page, "my-remark-state"), ["Замечание отправлено 26.11", "Разобрано 26.11"], "one real space between the words and the day");
  assert.deepEqual(await texts(page, "my-remark-reply"), ["Проверили: урок в расчёте"]);
  assert.equal(await page.getByTestId("my-remark-trace").count(), 0);
  await page.close();
});

test("the teacher sees ONLY his remarks: the profile of another teacher carries his own (one, about 16.11, which is a lesson in the block «Не вошли»? no - in the group): the screen shows what the server gave", async () => {
  const { page } = await open(stand(profiles.other()));
  await page.getByTestId("my-profile-summary").waitFor();
  assert.equal(await page.getByTestId("my-remark-trace").count(), 1);
  assert.equal(plain(await page.getByTestId("my-remarks").locator("h2").innerText()), "Замечания · 1", "the block holds the remark of a lesson too");
  await page.close();
});

test("the close of the window after a success: the lesson that had a remark can no longer be chosen again (the profile says `can_remark: false`) - one remark at a time", async () => {
  const state = { profiles: { "2026-11": () => ({ json: state.posts.length ? profiles.open() : profiles.none() }) } };
  const { page } = await open(state);
  await openWindow(page);
  await pick(page, "ср, 04.11");
  await write(page, "Проверьте, пожалуйста");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  await page.getByTestId("my-remark-state").first().waitFor();
  await openWindow(page, { list: true });
  const disabled = await page.getByRole("option", { name: /^ср, 04.11/ }).getAttribute("aria-disabled");
  assert.equal(disabled, "true");
  await page.close();
});

/** The profile is read once, then every reread fails: the success of the send must stay on the screen (LESSONS 215). */
const failingReread = (profile) => { let reads = 0; return () => { reads += 1; return reads === 1 ? { json: profile } : { status: 500, json: { detail: { message: "Сервис не отвечает" } } }; }; };

test("the send went through but the reread of the profile FAILED: the remark is on the screen at once (the block «Замечания» and the mark under its lesson), the strip says «показаны данные на ЧЧ:ММ», the lesson cannot be chosen again, the day's counter went down; the money and the link stay", async () => {
  const profile = profiles.none();
  profile.remarks_left_today = 1;
  const { page } = await open({ profiles: { "2026-11": failingReread(profile) } });
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  await page.getByText(/Не удалось обновить — показаны данные на \d{2}:\d{2}/).first().waitFor();
  assert.match(await text(page, "my-profile-summary"), /1 175 000 сум/);
  assert.equal(plain(await page.getByTestId("my-remarks").locator("h2").innerText()), "Замечания · 1");
  assert.deepEqual(await texts(page, "my-remark-title"), ["Математика 7 · " + MATH_FRI_20]);
  assert.match((await texts(page, "my-remark-state"))[0], /^Замечание отправлено \d{2}\.\d{2}$/);
  assert.equal(await page.getByTestId("my-remark-text").first().innerText(), "Проверьте, пожалуйста");
  assert.equal(plain(await page.getByTestId("my-not-counted").locator("li").filter({ hasText: "пт, 20.11" }).getByTestId("my-remark-trace").innerText()), "замечание отправлено");
  await openWindow(page);
  assert.match(await text(page, "my-remark-limit"), /Предел замечаний на сегодня исчерпан/, "1 left today - 1 sent = 0 left (the counter went down)");
  await dialog(page).getByRole("button", { name: "Закрыть", exact: true }).first().click();
  const more = profiles.none();
  const { page: second } = await open({ profiles: { "2026-11": failingReread(more) } });
  await openWindow(second);
  await pick(second, MATH_FRI_20);
  await write(second, "Проверьте, пожалуйста");
  await second.getByTestId("my-remark-send").click();
  await second.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  await second.getByText(/Не удалось обновить/).first().waitFor();
  await openWindow(second, { list: true });
  assert.equal(await second.getByRole("option", { name: /^пт, 20.11/ }).getAttribute("aria-disabled"), "true", "one remark at a time: the lesson cannot be chosen again");
  assert.equal(await second.getByTestId("my-remark-link").count(), 1);
  await second.close();
  await page.close();
});

test("the server said «создано», but the answer cannot be read as a remark: the window closes, the profile is read again, ONE calm line «Замечание отправлено» - no failure, no refusal", async () => {
  const state = { profiles: { "2026-11": () => ({ json: profiles.none() }) }, create: () => ({ status: 201, json: { ok: true } }) };
  const { page, calls } = await open(state);
  await openWindow(page);
  await pick(page, MATH_FRI_20);
  await write(page, "Проверьте, пожалуйста");
  await page.getByTestId("my-remark-send").click();
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(plain(await page.getByTestId("my-remark-sent-note").innerText()), "Замечание отправлено");
  assert.equal(profileCalls(calls).length, 2, "the profile is read again");
  assert.equal(await page.getByTestId("my-remark-refusal").count(), 0);
  assert.equal(await page.getByText(/Не удалось/).count(), 0);
  await page.close();
});

test("the window is a dialog the keyboard can leave: Escape closes it, nothing is sent", async () => {
  const { page, calls } = await open(stand(profiles.none()));
  await openWindow(page);
  await page.keyboard.press("Escape");
  await page.getByTestId("my-remark-dialog").waitFor({ state: "detached" });
  assert.equal(posts(calls).length, 0);
  await page.close();
});

// ── the focus and the keyboard of the window ───────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`${width}: the window opens with the focus on the choice of the lesson (not in the text field: no keyboard on a phone)`, async () => {
    const { page } = await open(stand(profiles.none()), { width });
    await openWindow(page);
    await page.waitForTimeout(150);
    assert.deepEqual(await page.evaluate(() => [document.activeElement && document.activeElement.getAttribute("data-testid"), document.activeElement && document.activeElement.tagName]), ["my-remark-lesson", "BUTTON"]);
    await page.close();
  });
}

test("a lesson that cannot be chosen is `aria-disabled` and never takes the focus of the list: the arrows, Home and End and the mouse skip it", async () => {
  const { page } = await open(stand(profiles.open()));
  await openWindow(page);
  await page.getByTestId("my-remark-lesson").press("ArrowDown");
  const state = () => page.evaluate(() => {
    const trigger = document.querySelector('[data-testid="my-remark-lesson"]');
    const active = document.getElementById(trigger.getAttribute("aria-activedescendant") || "");
    const options = [...document.querySelectorAll('[role="option"]')];
    return { index: options.indexOf(active), disabled: active ? active.getAttribute("aria-disabled") === "true" : null };
  });
  const seen = [];
  for (let step = 0; step < 17; step += 1) { seen.push(await state()); await page.keyboard.press("ArrowDown"); }
  assert.ok(seen.every((item) => item.disabled === false), JSON.stringify(seen));
  assert.deepEqual(seen.slice(0, 4).map((item) => item.index), [0, 1, 3, 4], "the third lesson (23.11) waits for the centre: skipped");
  assert.ok(!seen.some((item) => item.index === 14), "the lesson with a remark is skipped too");
  for (const key of ["Home", "End", "ArrowUp"]) { await page.keyboard.press(key); assert.equal((await state()).disabled, false, key); }
  const disabledOption = page.getByRole("option").nth(2);
  await disabledOption.hover();
  await page.mouse.move(1, 1);
  await disabledOption.hover();
  assert.notEqual((await state()).index, 2, "the mouse does not put the focus on a disabled lesson");
  await disabledOption.click({ force: true });
  assert.match(await text(page, "my-remark-lesson"), /Выберите урок/, "a click on it chooses nothing");
  await page.close();
});

// ── FIX4 (walk M35, 02.12): the closed field keeps the day and the time; the open list ends above the footer of the window ──
for (const width of WIDTHS) {
  test(`FIX4 @${width}: the chosen lesson in the closed field shows the day and the time (not cut to the group); the options: day-time first, the group opens the second line`, async () => {
    const { page } = await open(stand(profiles.open()), { width });
    await openWindow(page);
    await page.getByTestId("my-remark-lesson").click();
    const first = page.getByRole("option").nth(3);
    const lines = await first.locator("div.break-words > div").allInnerTexts();
    assert.deepEqual(lines.map(plain), ["пт, 20.11 · 17:00", "Математика 7 · Без отметки · можно отметить самому"]);
    assert.match(plain(await first.getAttribute("aria-label") ?? await first.innerText()), /пт, 20.11 · 17:00.*Математика 7/);
    await first.click();
    const shown = await page.getByTestId("my-remark-lesson").evaluate((node) => {
      const row = node.querySelector("span.truncate");
      return { text: row.textContent, cut: row.scrollWidth > row.clientWidth, box: node.getBoundingClientRect().width };
    });
    assert.equal(plain(shown.text), "пт, 20.11 · 17:00");
    assert.equal(shown.cut, false, "the row of the day and the time is not cut");
    await page.close();
  });

  test(`FIX4 @${width}: the open list ends above the footer of the window; the last option is reached by the scroll and seen whole`, async () => {
    const { page } = await open(stand(profiles.open()), { width });
    await openWindow(page, { list: true });
    const list = page.getByRole("listbox");
    await list.waitFor();
    const rect = async (locator) => locator.evaluate((node) => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    const footer = await rect(page.locator('[data-modal-part="footer"]'));
    const box = await rect(list);
    assert.ok(box.bottom <= footer.top, `the list (bottom ${box.bottom}) ends above the footer (top ${footer.top})`);
    const scrolls = await list.evaluate((node) => node.scrollHeight > node.clientHeight);
    assert.equal(scrolls, true, "16 options do not fit: the list scrolls inside");
    await list.evaluate((node) => { node.scrollTop = node.scrollHeight; });
    const lastOption = page.getByRole("option").last();
    const last = await rect(lastOption);
    const now = await rect(list);
    assert.ok(last.top >= now.top - 0.5 && last.bottom <= now.bottom + 0.5 && last.bottom <= footer.top, "the last option is whole inside the list, above the footer");
    assert.equal(plain(await lastOption.innerText()), "Урока нет в списке");
    await page.close();
  });
}
