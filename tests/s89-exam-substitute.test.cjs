// Spec 89 п.2, п.3, п.7 (the mode «заменяющий» of the exam page, found by Opus on 19.12): a PRINTED exam of a substitute has no blanks / copy / start / decision, one line stands instead and the finish on paper stays;
// after «Отменить экзамен» he goes back to the library with «Проведение отменено» and never sees «Открыть лобби»; a lobby poll that gets 403 (the substitution was taken away) stops and says the server's words.
// The REAL page; the exam service is played with the bodies of `exam-service` (the same stand as `ready1-exam-substitute`).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const LIMIT = { timeout: 90_000 };
const SHOTS = process.env.ST89_SHOTS || "";
const DENIAL = "Заменяющий преподаватель может только проводить экзамен своего урока";
const LOST = "Нет доступа к этой группе";
const PRINT_LINE = "Бланки и запуск печатного экзамена — у преподавателя группы.";
const TODAY = "2026-11-27";
const LONG_TITLE = "Итоговая контрольная работа по алгебре и началам анализа за первое полугодие для углублённого потока";
const LONG_NAME = "Абдурахмонов-Мирзакаримов Абдулазизхон Бахтиёржонович";
const summary = (over = {}) => ({
  exam_id: "E1", title: "Итоговая работа по алгебре", status: "lobby", delivery_mode: "online", access_code: "K7M2QX", tasks_per_variant: 10, variants_count: 2,
  group_id: "G1", group_name: "Алгебра 9-А", class_level: 9, teacher_name: "Нигора Рахимова", scheduled_lesson_id: "L1", scheduled_lesson_date: TODAY, is_pinned: false, source_exam_id: null,
  total_sessions: 0, skills_covered: [], pass_threshold_pct: 60, recent_events: [], total_time_minutes: 45, created_at: "2026-11-20T08:00:00Z", ...over,
});
const student = (id, name) => ({ session_id: id, student_id: `AL-${id}`, display_id: `AL-${id}`, student_name: name, status: "waiting", variant_number: 1, answered_count: 0, total_tasks: 10, score: 0, max_score: 10 });
function stand(world) {
  return (r) => {
    const { method, path } = r;
    if (path === "/exams/E1/draft") return { status: 403, json: { detail: DENIAL } };
    if (path === "/auth/org/groups") return { json: [] };
    if (path === "/auth/org/schedule/occurrences") return { json: [] };
    if (path === "/auth/org/groups/G1/attendance") return { json: { statuses: { [`${world.exam.scheduled_lesson_date}_L1`]: "in_progress" } } };
    if (!path.startsWith("/exams/E1")) return null;
    if (world.lost && path !== "/exams/E1/draft") return { status: 403, json: { detail: LOST } };
    if (method === "GET" && path === "/exams/E1") return { json: world.exam };
    if (path === "/exams/E1/lobby-status") return { json: { exam_id: "E1", title: world.exam.title, access_code: world.exam.access_code, status: world.exam.status, group_id: "G1", group_name: world.exam.group_name, total_time_seconds: 2700, time_remaining_seconds: 1200, students: world.students } };
    if (method === "POST" && path === "/exams/E1/delivery/cancel") { world.exam = { ...world.exam, status: "draft", access_code: null, scheduled_lesson_id: null, scheduled_lesson_date: null }; return { json: { exam_id: "E1", status: "draft", delivery_mode: world.exam.delivery_mode, requires_clone_for_print: false } }; }
    return { status: 403, json: { detail: DENIAL } };
  };
}
async function open(world, { width = 1280, search = "" } = {}) {
  const run = await openPage(ctx.browser, "ready1-front.entry.tsx", stand(world), { width, height: width === 375 ? 800 : 900, initScript: `window.__search = ${JSON.stringify(search)};` });
  await run.page.evaluate(() => window.mountHub("E1"));
  return run;
}
const buttons = async (page) => (await page.locator("button:visible").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
const bodyOf = (page) => page.locator("body").innerText();
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true }); } };
const FORBIDDEN = ["Выбрать занятие", "Создать копию", "Начать на бумаге", "Принять решение", "Аннулировать комплект", "Скачать бланк", "Ключ преподавателя", "Открыть лобби"];

for (const width of [1280, 375]) {
  for (const [status, over, name] of [
    ["print_ready", {}, "ready"],
    ["print_ready", { scheduled_lesson_date: "2026-11-20" }, "ready, the lesson has passed"],
    ["draft", { scheduled_lesson_id: null, scheduled_lesson_date: null, access_code: null }, "not assigned"],
  ]) {
    test(`spec 89 п.2 (${width}) a printed exam of a substitute, ${name}: no blanks / copy / start / decision / voiding, ONE line stands instead, no heading «Бланки и ключ готовы…», no lone tab`, LIMIT, async () => {
      const world = { exam: summary({ title: LONG_TITLE, status, delivery_mode: "print", access_code: null, ...over }), students: [] };
      const { page } = await open(world, { width });
      await page.getByText(PRINT_LINE).waitFor({ timeout: 30000 });
      await page.waitForTimeout(400);
      const labels = await buttons(page);
      for (const word of FORBIDDEN) assert.ok(!labels.some((l) => l.includes(word)), `no «${word}»: ${JSON.stringify(labels)}`);
      const body = await bodyOf(page);
      assert.equal(body.split(PRINT_LINE).length - 1, 1, "the line stands ONCE");
      assert.ok(!body.includes("Бланки и ключ готовы к занятию"), "no heading of the teacher");
      assert.equal(await page.getByRole("button", { name: /Печатный комплект/ }).count(), 0, "no lone tab");
      await shot(page, `print-${name.replace(/\W+/g, "-")}`, width);
    });
  }
  test(`spec 89 п.2 (${width}) a printed exam of a substitute, running: «Завершить экзамен на бумаге» stays (the server lets him), no blanks / start / decision`, LIMIT, async () => {
    const world = { exam: summary({ status: "active", delivery_mode: "print", access_code: null }), students: [] };
    const { page } = await open(world, { width });
    await page.getByRole("button", { name: "Завершить экзамен на бумаге" }).waitFor({ timeout: 30000 });
    const labels = await buttons(page);
    for (const word of FORBIDDEN) assert.ok(!labels.some((l) => l.includes(word)), `no «${word}»: ${JSON.stringify(labels)}`);
    assert.ok(!(await bodyOf(page)).includes(PRINT_LINE), "the line is for the exam that is not running");
    await shot(page, "print-running", width);
  });
}

test("spec 89 п.2 the teacher of the group (the draft answers) at a printed exam: nothing changes - the heading, the line is not there", LIMIT, async () => {
  const world = { exam: summary({ status: "print_ready", delivery_mode: "print", access_code: null }), students: [] };
  const run = await openPage(ctx.browser, "ready1-front.entry.tsx", (r) => {
    if (r.path === "/exams/E1/draft") return { json: { ...world.exam, variants: [], print_package: null } };
    return stand(world)(r);
  }, { width: 1280, height: 900, initScript: 'window.__search = "";' });
  await run.page.evaluate(() => window.mountHub("E1"));
  await run.page.getByText("Бланки и ключ готовы к занятию").waitFor({ timeout: 30000 });
  assert.ok(!(await bodyOf(run.page)).includes(PRINT_LINE));
  assert.equal(await run.page.getByRole("button", { name: /Задания и Варианты/ }).count(), 1, "the tabs of the teacher are there");
});

for (const width of [1280, 375]) {
  test(`spec 89 п.3 (${width}) the cancel of the run by a substitute: the cancel goes out, he goes to the library with the notice in the address, «Открыть лобби» is never on his page`, LIMIT, async () => {
    const world = { exam: summary({ scheduled_lesson_date: "2026-11-20" }), students: [] };
    const { page, calls } = await open(world, { width });
    assert.equal(await page.getByRole("button", { name: "Открыть лобби" }).count(), 0, "not before");
    await page.getByRole("button", { name: "Принять решение" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Отменить экзамен").first().click();
    await dialog.locator("textarea").fill("Урок отменён");
    await dialog.getByRole("button", { name: "Отменить экзамен" }).last().click();
    await page.waitForFunction(() => (window.__push || []).length > 0, null, { timeout: 30000 });
    assert.equal(calls.filter((c) => c.path === "/exams/E1/delivery/cancel").length, 1);
    assert.deepEqual(await page.evaluate(() => window.__push), ["/teacher/exams?notice=delivery-cancelled"]);
    assert.equal(await page.getByRole("button", { name: "Открыть лобби" }).count(), 0, "never: it leads to the assignment, which is refused him");
  });
}

for (const width of [1280, 375]) test(`spec 89 п.3 (${width}) the library says «Проведение отменено» once and cleans the address`, LIMIT, async () => {
  const run = await openPage(ctx.browser, "ds.entry.tsx", (r) => {
    if (r.path === "/exams") return { json: { items: [], total: 0, page: 1, size: 50, has_more: false } };
    if (r.path === "/auth/org/groups") return { json: [] };
    return null;
  }, { width, height: width === 375 ? 800 : 900, initScript: 'window.__pathname = "/teacher/exams"; window.__search = "notice=delivery-cancelled";' });
  await run.page.evaluate((user) => window.mount("teacherExams", user), { id: "u1", role: "teacher", org_role: "teacher" });
  await run.page.getByText("Проведение отменено").first().waitFor({ timeout: 30000 });
  assert.deepEqual(await run.page.evaluate(() => window.__nav), ["/teacher/exams"], "the notice is gone from the address");
  await shot(run.page, "library-cancelled", width);
});

for (const width of [1280, 375]) {
  test(`spec 89 п.7 (${width}) the lobby poll gets 403 (the substitution was taken away): the poll stops, the server's words and «В библиотеку экзаменов» stand instead of the actions`, LIMIT, async () => {
    const world = { exam: summary({ title: LONG_TITLE }), students: [student("s1", LONG_NAME)] };
    const { page, calls } = await open(world, { width });
    await page.getByRole("button", { name: "Начать экзамен" }).waitFor({ timeout: 30000 });
    world.lost = true;
    await page.getByText(LOST).waitFor({ timeout: 30000 });
    const body = await bodyOf(page);
    assert.ok(body.includes("Не удалось открыть экзамен"));
    assert.equal(await page.getByRole("button", { name: "Начать экзамен" }).count(), 0, "no action is left");
    const link = page.getByRole("link", { name: "В библиотеку экзаменов" });
    assert.equal(await link.count(), 1);
    assert.equal(await link.getAttribute("href"), "/teacher/exams");
    const polls = () => calls.filter((c) => c.path === "/exams/E1/lobby-status").length;
    const before = polls();
    await page.waitForTimeout(6000);
    assert.equal(polls(), before, "the poll has stopped");
    await shot(page, "lost", width);
  });
}
