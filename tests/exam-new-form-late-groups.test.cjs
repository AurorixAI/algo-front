// The form «Создать экзамен» (/teacher/exams/new): the answer with the groups of the teacher comes AFTER the first keystroke and BEFORE the next show of the page.
// The real page, the server answered through `route`.  The group and the class that the answer put in must not be wiped by the field written next (spec 81).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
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

const GROUP = { id: "g1", name: "Алгебра 9-А", class_level: 9, teacher_id: "t1", is_active: true };
const TREE = [{ id: "n1", level: "L1", name: "Algebra", name_ru: "Алгебра", importance: 1, tasks_count: 4, children: [
  { id: "n2", level: "L2", name: "Eq", name_ru: "Уравнения", parent_id: "n1", importance: 1, tasks_count: 4, children: [
    { id: "n3", level: "L3", name: "Lin", name_ru: "Линейные уравнения", parent_id: "n2", importance: 1, tasks_count: 4, children: [] }] }] }];
const BOOK = { textbook_id: "b1", title: "Алгебра 9", authors: ["Автор"], class_level: 9, digitization_status: "done", digitization_progress: 100, tasks_extracted: 10 };
const TOC = [{ id: 1, parent_id: null, node_type: "chapter", display_name: "Глава 1", sort_order: 1, tasks_count: 4, children: [
  { id: 2, parent_id: 1, node_type: "paragraph", display_number: "1", display_name: "Линейные уравнения", sort_order: 1, tasks_count: 4, children: [] }] }];
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

// The window of the defect: the answer has put the group into the state (a queued update) but the page is not shown again yet.  The scheduler's port is held by the test:
// while `__hold` is up, a render of the page waits; a keystroke (a discrete event) is handled at once by the handler of the LAST SHOWN page.
const HOLD = () => {
  window.__hold = false; window.__held = [];
  const Orig = window.MessageChannel;
  window.MessageChannel = function () {
    const channel = new Orig();
    const post = channel.port2.postMessage.bind(channel.port2);
    channel.port2.postMessage = (message) => { if (window.__hold) window.__held.push(() => post(message)); else post(message); };
    return channel;
  };
};

async function open(gate) {
  const run = await openPage(browser, "exam-new.entry.tsx", (r) => {
    if (r.path.endsWith("/org/groups")) return gate.promise.then(() => ({ json: [GROUP] }));
    if (r.path.endsWith("/textbooks/skills/tree")) return { json: TREE };
    if (r.path.endsWith("/textbooks")) return { json: [BOOK] };
    if (r.path.endsWith("/textbooks/b1/toc/tree")) return { json: TOC };
    return null;
  }, { initScript: HOLD });
  await run.page.evaluate(() => window.mountNewExam());
  await run.page.waitForSelector("text=Создать экзамен");
  return run;
}
/** Let the answer come and stop the page between «the answer queued the group» and «the page shown again». */
async function answerInTheWindow(page, gate) {
  await page.evaluate(() => { window.__hold = true; });
  const arrived = page.waitForResponse((r) => r.url().endsWith("/org/groups"));
  gate.resolve();
  await arrived;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 150)));   // the answer is handled by the page (timers are not held)
  await page.waitForFunction(() => window.__held.length > 0);
}
async function release(page) {
  await page.evaluate(() => { window.__hold = false; const held = window.__held.splice(0); held.forEach((f) => f()); });
  await page.waitForFunction(() => !document.body.innerText.includes("Загрузка групп"));   // the answer is fully shown
}
const GROUP_LINE = /Экзамен назначен группе «Алгебра 9-А»/;

test("the name typed in the window of the groups answer: the group and its class stay", async () => {
  const gate = deferred();
  const { page, errors } = await open(gate);
  await answerInTheWindow(page, gate);
  assert.ok(await page.locator("text=Загрузка групп").count() > 0, "the window is open: the answer is handled, the page is not shown again yet");
  await page.getByLabel("Название экзамена").fill("Зачёт по уравнениям");
  await release(page);
  assert.match(await page.locator("body").innerText(), GROUP_LINE, "the group from the answer is on the page");
  assert.equal(await page.getByLabel("Название экзамена").inputValue(), "Зачёт по уравнениям");
  assert.match(await page.locator("body").innerText(), /9 класс/, "the class of the group is chosen");
  assert.deepEqual(errors.filter((t) => !/404|Failed to load resource/.test(t)), []);
  await page.close();
});

test("the class chosen in the window of the groups answer: the group stays (the class is the person's, the group is the answer's)", async () => {
  const gate = deferred();
  const { page } = await open(gate);
  await answerInTheWindow(page, gate);
  assert.ok(await page.locator("text=Загрузка групп").count() > 0, "the window is open: the answer is handled, the page is not shown again yet");
  await page.getByText("Выберите класс для базы заданий").click();
  await page.getByRole("option", { name: "8 класс" }).click();
  await release(page);
  assert.match(await page.locator("body").innerText(), GROUP_LINE);
  assert.match(await page.locator("body").innerText(), /8 класс/, "the class chosen by the person is not replaced by the group's");
  await page.close();
});

test("a topic ticked in the window of the groups answer: the group, the class and the topic all stay", async () => {
  const gate = deferred();
  const { page, calls } = await open(gate);
  await page.getByLabel("Название экзамена").fill("Зачёт");
  await page.getByText("Выберите класс для базы заданий").click();
  await page.getByRole("option", { name: "9 класс" }).click();
  await page.getByRole("button", { name: /Далее/ }).click();
  await page.getByText("Алгебра", { exact: true }).waitFor();
  await page.getByText("Уравнения").click().catch(() => {});
  await page.getByText("Линейные уравнения").waitFor();
  await answerInTheWindow(page, gate);
  await page.locator('input[type="checkbox"]').first().check({ force: true });
  await release(page);
  await page.waitForFunction(() => /Выбрано навыков:\s*1/.test(document.body.innerText), null, { timeout: 5000 });   // the topic is ticked
  await page.getByRole("button", { name: /Назад/ }).click();
  assert.match(await page.locator("body").innerText(), GROUP_LINE, `the group is still the form's: ${JSON.stringify(calls.map((c) => c.path))}`);
  assert.match(await page.locator("body").innerText(), /9 класс/, "the class chosen before the window is still there");
  await page.close();
});

for (const [title, leafOnly] of [["a paragraph ticked", true], ["a whole chapter ticked", false]]) {
  test(`${title} in the window of the groups answer: the group, the class and the section stay`, async () => {
    const gate = deferred();
    const { page } = await open(gate);
    await page.getByLabel("Название экзамена").fill("Зачёт");
    await page.getByText("Выберите класс для базы заданий").click();
    await page.getByRole("option", { name: "9 класс" }).click();
    await page.getByRole("button", { name: /Далее/ }).click();
    await page.getByText("По учебнику").click();
    await page.getByText("Алгебра 9").click();
    await page.getByText("Линейные уравнения").waitFor();
    await answerInTheWindow(page, gate);
    await page.locator('input[type="checkbox"]').nth(leafOnly ? 1 : 0).check({ force: true });
    await release(page);
    await page.waitForFunction(() => /Выбрано параграфов:\s*1/.test(document.body.innerText), null, { timeout: 5000 });
    await page.getByRole("button", { name: /Назад/ }).click();
    assert.match(await page.locator("body").innerText(), GROUP_LINE);
    assert.match(await page.locator("body").innerText(), /9 класс/, "the class chosen before the window is still there");
    await page.close();
  });
}

// Spec 82 p.2: the list of the groups did not load, the address has the group («/teacher/exams/new?group_id=…»): the group is put in, the failure is said in words with «Повторить»;
// the form never goes silently to the Library.
async function openFailing(search, answerGroups) {
  const run = await openPage(browser, "exam-new.entry.tsx", (r) => {
    if (r.path.endsWith("/org/groups")) return answerGroups(r);
    if (r.path.endsWith("/textbooks/skills/tree")) return { json: TREE };
    if (r.path.endsWith("/textbooks")) return { json: [BOOK] };
    return null;
  }, { initScript: `window.__search = ${JSON.stringify(search)};` });
  await run.page.evaluate(() => window.mountNewExam());
  await run.page.waitForSelector("text=Создать экзамен");
  return run;
}
const DOWN = () => ({ status: 500, json: { detail: { code: "SERVER_ERROR", message: "Сервер недоступен" } } });

test("groups did not load, the address has the group and its name: the group is in the form, the failure is in words with «Повторить»; «Повторить» brings the class", async () => {
  let fail = true;
  const { page } = await openFailing("group_id=g1&group_name=%D0%90%D0%BB%D0%B3%D0%B5%D0%B1%D1%80%D0%B0%209-%D0%90", () => (fail ? DOWN() : { json: [GROUP] }));
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor();
  const text = await page.locator("body").innerText();
  assert.match(text, GROUP_LINE, "the group of the address is the group of the exam, not the Library");
  assert.doesNotMatch(text, /Без группы/);
  assert.ok(await page.getByRole("button", { name: "Повторить" }).count() > 0);
  fail = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor({ state: "detached" });
  assert.match(await page.locator("body").innerText(), /9 класс/, "after the retry the class of the group is put in");
  assert.match(await page.locator("body").innerText(), GROUP_LINE);
  await page.close();
});

test("groups did not load, the address has only the id: the group is still chosen (the name is not made up), and the exam goes to it", async () => {
  const { page, calls } = await openFailing("group_id=g1", DOWN);
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor();
  const text = await page.locator("body").innerText();
  assert.match(text, /Экзамен назначен выбранной группе/);
  assert.doesNotMatch(text, /undefined|Без группы/);
  assert.ok(calls.filter((c) => c.path.endsWith("/org/groups")).length >= 1);
  await page.close();
});

test("groups did not load and the address has no group: the failure is said, the Library line is true (no group was asked for)", async () => {
  const { page } = await openFailing("", DOWN);
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor();
  assert.match(await page.locator("body").innerText(), /Без группы/);
  assert.match(await page.locator("body").innerText(), /Группу пока не выбрать/);
  await page.close();
});

// Spec 83 p.6: the summary of step 4 names the group of the address when there is no list; the banner speaks only of the class; the failure stays on the screen until an answer comes («Обновляем…» is seen).
async function toSummary(page) {
  await page.getByLabel("Название экзамена").fill("Зачёт");
  const picked = await page.getByText("9 класс").count();
  if (!picked) { await page.getByText("Выберите класс для базы заданий").click(); await page.getByRole("option", { name: "9 класс" }).click(); }
  await page.getByRole("button", { name: /Далее/ }).click();
  await page.getByText("Алгебра", { exact: true }).waitFor();
  await page.getByText("Уравнения").click().catch(() => {});
  await page.getByText("Линейные уравнения").waitFor();
  await page.locator('input[type="checkbox"]').first().check({ force: true });
  await page.getByRole("button", { name: /Далее/ }).click();
  await page.getByRole("button", { name: /Далее/ }).click();
  await page.waitForSelector('[data-testid="exam-summary-group"]', { timeout: 5000 });
}

test("п.6 groups did not load, the address has the name: the summary of step 4 names that group", async () => {
  const { page } = await openFailing("group_id=g1&group_name=%D0%90%D0%BB%D0%B3%D0%B5%D0%B1%D1%80%D0%B0%209-%D0%90", DOWN);
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor();
  await toSummary(page);
  assert.equal((await page.locator('[data-testid="exam-summary-group"]').innerText()).trim(), "Алгебра 9-А");
  await page.close();
});

test("п.6 groups did not load, the address has only the id: the summary says «выбранная группа» (no name is made up)", async () => {
  const { page } = await openFailing("group_id=g1", DOWN);
  await page.getByRole("alert").getByText("Список групп не загрузился").waitFor();
  await toSummary(page);
  assert.equal((await page.locator('[data-testid="exam-summary-group"]').innerText()).trim(), "выбранная группа");
  await page.close();
});

test("п.6 the banner speaks only of the class; the failure stays while the retry goes («Обновляем…»), and goes with the good answer", async () => {
  const retry = deferred();
  let calls = 0;
  const { page } = await openFailing("group_id=g1&group_name=%D0%90%D0%BB%D0%B3%D0%B5%D0%B1%D1%80%D0%B0%209-%D0%90", () => { calls += 1; return calls === 1 ? DOWN() : retry.promise.then(() => ({ json: [GROUP] })); });
  const alert = page.getByRole("alert").filter({ hasText: "Список групп не загрузился" });
  await alert.waitFor();
  const text = (await alert.innerText()).replace(/\s+/g, " ");
  assert.match(text, /Класс группы не подставился — повторите загрузку или выберите класс сами\./);
  assert.doesNotMatch(text, /название/);
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.getByRole("button", { name: "Обновляем…" }).waitFor();
  assert.equal(await alert.count(), 1, "the failure is not taken off before the answer: the retry is seen");
  retry.resolve();
  await alert.waitFor({ state: "detached" });
  assert.match(await page.locator("body").innerText(), /9 класс/);
  await page.close();
});

// Spec 85: the ONLY group of the list is put in by itself only when the address names no group; a group of the address that is not in the list stays as it is.
test("spec 85 the list has ONE group, the address names ANOTHER one: the group of the address stays (not replaced by the only one of the list)", async () => {
  const { page } = await openFailing("group_id=g2&group_name=%D0%93%D0%B5%D0%BE%D0%BC%D0%B5%D1%82%D1%80%D0%B8%D1%8F%208-%D0%91", () => ({ json: [GROUP] }));
  await page.waitForFunction(() => !document.body.innerText.includes("Загрузка групп"));
  const text = await page.locator("body").innerText();
  assert.match(text, /Экзамен назначен группе «Геометрия 8-Б»/, "the group of the address is the group of the exam");
  assert.doesNotMatch(text, /Алгебра 9-А/, "the only group of the list did not take its place");
  await page.close();
});

test("spec 85 the list has ONE group and the address names none: the only group is put in by itself", async () => {
  const { page } = await openFailing("", () => ({ json: [GROUP] }));
  await page.waitForFunction(() => /Экзамен назначен группе «Алгебра 9-А»/.test(document.body.innerText), null, { timeout: 5000 });
  await page.close();
});
