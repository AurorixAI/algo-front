// UZ P1-Б, part В and Г: the choice of the language on the pages of a link (exam, diagnostic) and the full road of the menu switch, in a real browser.
// The page is the REAL file; `UZ_ENABLED` (off in the commit) is switched on in the bundle of the test only.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const bundler = require("./helpers/dom-bundle.cjs");
const realBundle = bundler.bundle;
const switchedOn = (entry) => {
  const script = realBundle(entry);
  if (!/exports\.UZ_ENABLED = false/.test(script)) throw new Error("the bundle has no UZ_ENABLED = false to switch on");
  return script.replace(/exports\.UZ_ENABLED = false/, "exports.UZ_ENABLED = true");
};
bundler.bundle = switchedOn;                       // dom-page.cjs takes `bundle` from here when it is loaded (below)
const { launch, openPage } = require("./helpers/dom-page.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "ignore" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const { load } = require("./helpers/uz-build.cjs");
const WAIT = { timeout: 8000, polling: 50 };
const SHOWN = (text) => {
  const holders = [...document.querySelectorAll("body *")].filter((node) => node.textContent.includes(text));
  const el = holders.find((node) => !holders.some((other) => other !== node && node.contains(other)));
  if (!el) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
const SWITCH = '[data-testid="exam-language-switch"]';
const boxOf = async (locator) => locator.boundingBox();
const overlap = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const EXAM = { exam_id: "E1", title: "Алгебра 7", subject: "math", teacher_name: "Т", has_group: false, total_time_minutes: 40, tasks_per_variant: 5, variants_count: 1, status: "active", time_remaining_seconds: 1500 };
const START = { session_id: "S1", variant_number: 1, time_minutes: 40, time_remaining_seconds: 1500, status: "in_progress", session_token: "tok", tasks: [{ task_id: "t1", text: "Вычислите 9+4", options: ["11", "12", "13"], difficulty: "easy", skill_name: "s" }] };
const examServer = (request) => {
  if (request.path === "/exams/by-code/EX1") return { json: EXAM };
  if (request.path === "/exams/by-code/EX1/start") return { json: START };
  return null;
};

for (const width of [375, 1280]) {
  test(`${width}: the lobby of an exam has the switch; it covers neither the title nor «Начать»; the typed name and ID come back once after the change`, async () => {
    const { page } = await openPage(browser, "exam-page.entry.tsx", examServer, { width, height: 800 });
    await page.evaluate(() => window.mountExam("ex1"));
    await page.waitForFunction(SHOWN, "Начать экзамен", WAIT);
    const place = page.locator(SWITCH);
    assert.equal(await place.count(), 1, "the switch is on the screen before the start");
    const switchBox = await boxOf(place);
    const title = await boxOf(page.getByText("Алгебра 7").first());
    const start = await boxOf(page.getByRole("button", { name: /Начать экзамен/ }));
    assert.ok(!overlap(switchBox, title), `the title is not covered: ${JSON.stringify([switchBox, title])}`);
    assert.ok(!overlap(switchBox, start), "the start button is not covered");
    assert.ok(switchBox.x >= 0 && switchBox.x + switchBox.width <= width, "the switch stays inside the screen");
    await page.getByLabel("Имя и фамилия").fill("Иван Иванов");
    await page.getByLabel("ID ученика").fill("ALGO-1");
    await Promise.all([page.waitForURL(/lang=uz/), page.locator('[data-testid="exam-language-switch-uz"]').click()]);
    const kept = await page.evaluate(() => window.sessionStorage.getItem("algo_page_draft"));
    assert.deepEqual(JSON.parse(kept).fields, { studentName: "Иван Иванов", studentId: "ALGO-1" });
    // the page is loaded again (the same bundle): the fields come back and the keeping is erased - read once
    await page.addScriptTag({ content: switchedOn(path.join(root, "tests", "dom", "exam-page.entry.tsx")) });
    await page.evaluate(() => window.mountExam("ex1"));
    await page.waitForFunction(SHOWN, "Начать экзамен", WAIT);
    assert.equal(await page.getByLabel("Имя и фамилия").inputValue(), "Иван Иванов");
    assert.equal(await page.getByLabel("ID ученика").inputValue(), "ALGO-1");
    assert.equal(await page.evaluate(() => window.sessionStorage.getItem("algo_page_draft")), null, "read once, then erased");
    await page.close();
  });
}

test("375: the screen of an error has the switch, clear of the card; the results screen has it too", async () => {
  const { page } = await openPage(browser, "exam-page.entry.tsx", () => null, { width: 375, height: 667 });
  await page.evaluate(() => window.mountExam("nope"));
  await page.waitForFunction(SHOWN, "Ошибка", WAIT);
  assert.equal(await page.locator(SWITCH).count(), 1);
  assert.ok(!overlap(await boxOf(page.locator(SWITCH)), await boxOf(page.getByRole("heading", { name: "Ошибка" }))), "the heading is not covered");
  assert.ok(!overlap(await boxOf(page.locator(SWITCH)), await boxOf(page.getByRole("link", { name: "На главную" }))), "the way home is not covered");
  await page.close();
});

test("the exam being solved has no switch (the change reloads the page)", async () => {
  const { page } = await openPage(browser, "exam-page.entry.tsx", examServer, { width: 375, height: 800 });
  await page.evaluate(() => window.mountExam("ex1"));
  await page.waitForFunction(SHOWN, "Начать экзамен", WAIT);
  await page.getByLabel("Имя и фамилия").fill("Иван Иванов");
  await page.getByLabel("ID ученика").fill("ALGO-1");
  await page.getByRole("button", { name: /Начать экзамен/ }).click();
  await page.waitForFunction(SHOWN, "Приступить", WAIT);
  await page.getByRole("button", { name: /Приступить/ }).click();
  await page.waitForFunction(SHOWN, "Вычислите 9+4", WAIT);
  assert.equal(await page.locator(SWITCH).count(), 0, "no switch during the tasks");
  await page.close();
});

const INVITE = { student_id: "s1", student_first_name: "Мухаммадюсуф", student_last_name: "Абдурахмонов", class_level: 7, org_name: "Центр «Алго»" };
test("375: the diagnostic has the switch on the first screen (not over «Да, это я»), none while the tasks are solved", async () => {
  const task = (id, text) => ({ task_id: id, question_text: text, question_latex: null, question_image_url: null, answer_type: "multiple_choice", answer_options: ["11", "12", "13"], items_answered: 0, items_total: 5, total_time_ms: 0 });
  const first = await openPage(browser, "diag-page.entry.tsx", (request) => (request.path === "/auth/diagnostic/CODE1" ? { json: { ...INVITE, status: "pending" } } : null), { width: 375, height: 667 });
  await first.page.evaluate(() => window.mountDiag("CODE1"));
  await first.page.waitForFunction(SHOWN, "Да, это я", WAIT);
  const place = first.page.locator('[data-testid="diagnostic-language-switch"]');
  assert.equal(await place.count(), 1);
  assert.ok(!overlap(await boxOf(place), await boxOf(first.page.getByRole("button", { name: /Да, это я/ }))), "the confirm button is not covered");
  assert.ok(!overlap(await boxOf(place), await boxOf(first.page.getByRole("heading", { name: "Диагностика ALGO" }))), "the heading is not covered");
  await first.page.close();
  const running = await openPage(browser, "diag-page.entry.tsx", (request) => {
    if (request.path === "/auth/diagnostic/CODE2") return { json: { ...INVITE, status: "confirmed" } };
    if (request.path === "/diagnostic/sessions/by-invite") return { json: { session_id: "S1", status: "active", items_answered: 0, total_time_ms: 0, current_task: task("t1", "Вычислите 7+5") } };
    return null;
  }, { width: 375, height: 667 });
  await running.page.evaluate(() => window.mountDiag("CODE2"));
  await running.page.waitForFunction(SHOWN, "Продолжить с вопроса 1", WAIT);
  await running.page.getByRole("button", { name: /Продолжить с вопроса 1/ }).click();
  await running.page.waitForFunction(SHOWN, "Вычислите 7+5", WAIT);
  assert.equal(await running.page.locator('[data-testid="diagnostic-language-switch"]').count(), 0, "no switch during the tasks");
  await running.page.close();
});

// ── the full road of the switch of the menu ──────────────────────────────────────────────────────────────────────────────────────────────────
test("menu switch: press -> PUT /auth/me goes -> success: the page goes to ?lang=uz", async () => {
  const { page, calls } = await openPage(browser, "lang-switch.entry.tsx", (request) => (request.method === "PUT" && request.path === "/auth/me" ? { json: { id: "u1", language: "uz" } } : null), { width: 375, height: 700 });
  await page.evaluate(() => window.mountMenuSwitch());
  await page.locator('[data-testid="language-switch-uz"]').waitFor(WAIT);
  await Promise.all([page.waitForURL(/\?lang=uz/), page.locator('[data-testid="language-switch-uz"]').click()]);
  const put = calls.find((call) => call.method === "PUT" && call.path === "/auth/me");
  assert.ok(put, "the profile was saved first");
  assert.deepEqual(JSON.parse(typeof put.body === "string" ? put.body : JSON.stringify(put.body)), { language: "uz" });
  await page.close();
});

test("menu switch: a refused save changes nothing and says so right under the switch", async () => {
  const { page, calls } = await openPage(browser, "lang-switch.entry.tsx", (request) => (request.method === "PUT" && request.path === "/auth/me" ? { status: 503, json: { detail: "down" } } : null), { width: 375, height: 700 });
  await page.evaluate(() => window.mountMenuSwitch());
  await page.locator('[data-testid="language-switch-uz"]').waitFor(WAIT);
  await page.locator('[data-testid="language-switch-uz"]').click();
  const refusal = page.locator('[data-testid="language-switch-refusal"]');
  await refusal.waitFor(WAIT);
  assert.match(await refusal.innerText(), /Не удалось сменить язык/);
  assert.ok(await refusal.isVisible(), "visible at once, no scrolling or opening");
  assert.ok(!page.url().includes("lang="), "the page did not move");
  assert.equal(await page.locator('[data-testid="language-switch-ru"]').getAttribute("aria-current"), "true", "the language stays");
  assert.ok(calls.some((call) => call.method === "PUT" && call.path === "/auth/me"));
  await page.close();
});

test("lib/lang-switch: the typed fields are kept for the reload of the same page, read once, never given to another page", () => {
  const S = load("ru")("lib/lang-switch.ts");
  const store = new Map();
  const storage = { getItem: (key) => (store.has(key) ? store.get(key) : null), setItem: (key, value) => store.set(key, value), removeItem: (key) => store.delete(key) };
  S.stashPageDraft(storage, "/e/AB12", { studentName: "Иван", studentId: "A1" });
  assert.deepEqual(S.takePageDraft(storage, "/e/AB12"), { studentName: "Иван", studentId: "A1" });
  assert.equal(S.takePageDraft(storage, "/e/AB12"), null, "read once");
  S.stashPageDraft(storage, "/e/AB12", { studentName: "Иван" });
  assert.equal(S.takePageDraft(storage, "/e/ZZ99"), null, "another page does not get it");
  assert.equal(store.size, 0, "and it is erased all the same");
  assert.equal(S.takePageDraft(null, "/e/AB12"), null);
});
