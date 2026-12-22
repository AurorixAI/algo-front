// UZ P1-Д, В1 and М4: the results screen of an exam link has no switch of the language (the reload loses it); the diagnostic keeps it and the result is restored; «closed» is told by the status.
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


const SUBMITTED = { session_id: "S1", score: 1, max_score: 1, correct_count: 1, answered_count: 1, total_tasks: 1, percentage: 100 };
const RESULT = { ...SUBMITTED, exam_title: "Алгебра 7", student_name: "Иван Иванов", variant_number: 1, time_spent_seconds: 60, submitted_at: "2026-10-15T08:00:00" };
const solvedServer = (request) => {
  if (request.method === "POST" && request.path === "/exam-sessions/S1/submit") return { json: SUBMITTED };
  if (request.path === "/exam-sessions/S1/results") return { json: RESULT };
  return examServer(request);
};

for (const width of [375, 1280]) {
  test(`В1 ${width}: the results screen of an exam link has no switch of the language (the lobby has one)`, async () => {
    const { page } = await openPage(browser, "exam-page.entry.tsx", solvedServer, { width, height: 800 });
    await page.evaluate(() => window.mountExam("ex1"));
    await page.waitForFunction(SHOWN, "Начать экзамен", WAIT);
    assert.equal(await page.locator(SWITCH).count(), 1, "the lobby has the switch");
    await page.getByLabel("Имя и фамилия").fill("Иван Иванов");
    await page.getByLabel("ID ученика").fill("ALGO-1");
    await page.getByRole("button", { name: /Начать экзамен/ }).click();
    await page.waitForFunction(SHOWN, "Приступить", WAIT);
    await page.getByRole("button", { name: /Приступить/ }).click();
    await page.waitForFunction(SHOWN, "Вычислите 9+4", WAIT);
    await page.getByRole("button", { name: /Завершить/ }).click();
    await page.waitForFunction(SHOWN, "Остались неотвеченные вопросы", WAIT);
    await page.getByRole("button", { name: /Отправить как есть/ }).click();
    await page.waitForFunction(SHOWN, "Спасибо за прохождение", WAIT);
    assert.equal(await page.locator(SWITCH).count(), 0, "no switch on the result of the exam");
    await page.close();
  });
}

test("М4: an exam closed by the teacher while the student waits is «closed» by the status of the answer, whatever words the message has (the Uzbek message has none of the Russian markers)", async () => {
  const server = (request) => {
    if (request.path === "/exams/by-code/EX1") return { json: { ...EXAM, status: "lobby" } };
    if (request.path === "/exams/by-code/EX1/start") return { json: { session_id: "S1", variant_number: 1, status: "waiting", session_token: "tok", tasks: [] } };
    if (request.path === "/exams/by-code/EX1/session-status/S1") return { json: { status: "closed", message: "Mashgʻulot bekor qilindi" } };
    return null;
  };
  const { page } = await openPage(browser, "exam-page.entry.tsx", server, { width: 375, height: 667 });
  await page.evaluate(() => window.mountExam("ex1"));
  await page.waitForFunction(SHOWN, "Присоединиться к лобби", WAIT);
  await page.getByLabel("Имя и фамилия").fill("Иван Иванов");
  await page.getByLabel("ID ученика").fill("ALGO-1");
  await page.getByRole("button", { name: /Присоединиться к лобби/ }).click();
  await page.waitForFunction(SHOWN, "Mashgʻulot bekor qilindi", { timeout: 20000, polling: 100 });
  assert.equal(await page.getByRole("heading", { name: "Экзамен завершён" }).count(), 1, "closed by the status");
  assert.equal(await page.getByRole("heading", { name: "Ошибка" }).count(), 0);
  await page.close();
});

test("М4: a plain error is not «closed»; an exam with a status that is not active/lobby is", async () => {
  const other = await openPage(browser, "exam-page.entry.tsx", () => null, { width: 375, height: 667 });
  await other.page.evaluate(() => window.mountExam("nope"));
  await other.page.waitForFunction(SHOWN, "Ошибка", WAIT);
  assert.equal(await other.page.getByRole("heading", { name: "Экзамен завершён" }).count(), 0, "a plain error is not «closed»");
  await other.page.close();
  const { page } = await openPage(browser, "exam-page.entry.tsx", (request) => (request.path === "/exams/by-code/EX9" ? { json: { ...EXAM, status: "finished" } } : null), { width: 375, height: 667 });
  await page.evaluate(() => window.mountExam("ex9"));
  await page.waitForFunction(SHOWN, "Экзамен завершён", WAIT);
  await page.close();
});

const INVITE = { student_id: "s1", student_first_name: "Мухаммадюсуф", student_last_name: "Абдурахмонов", class_level: 7, org_name: "Центр «Алго»" };
test("В1: the diagnostic result keeps the switch, and after the change of the language the result is restored in its place", async () => {
  const server = (request) => {
    if (request.path === "/auth/diagnostic/CODE3") return { json: { ...INVITE, status: "confirmed" } };
    if (request.path === "/diagnostic/sessions/by-invite") return { json: { session_id: "S1", status: "completed", total_time_ms: 125000 } };
    return null;
  };
  const { page } = await openPage(browser, "diag-page.entry.tsx", server, { width: 375, height: 700 });
  await page.evaluate(() => window.mountDiag("CODE3"));
  await page.waitForFunction(SHOWN, "Тест завершён", WAIT);
  assert.equal(await page.locator('[data-testid="diagnostic-language-switch"]').count(), 1, "the switch is on the result of the diagnostic");
  await Promise.all([page.waitForURL(/lang=uz/), page.locator('[data-testid="diagnostic-language-switch-uz"]').click()]);
  // the page is loaded again (the same bundle): the result is read from the server and stands in its place
  await page.addScriptTag({ content: switchedOn(path.join(root, "tests", "dom", "diag-page.entry.tsx")) });
  await page.evaluate(() => window.mountDiag("CODE3"));
  await page.waitForFunction(SHOWN, "Тест завершён", WAIT);
  assert.equal(await page.locator('[data-testid="diagnostic-language-switch"]').count(), 1);
  await page.close();
});
