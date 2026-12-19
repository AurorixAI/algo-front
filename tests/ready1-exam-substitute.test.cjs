// §88 (19.12, M41 Д20): a SUBSTITUTE teacher opens the page of the exam of the lesson he substitutes in.  The exam service refuses him `GET /exams/:id/draft` (the tasks and the keys are not his: 403
// «Заменяющий преподаватель может только проводить экзамен своего урока»), but lets him run the exam (`SUBSTITUTE_EXAM_OPS`: get, open-lobby, lobby-status, start-live, close, sessions, kick, cancel-delivery, report).
// The page then opens in the mode «заменяющий»: the lobby only, one line under the title, no task / results tabs, nothing asked that the server refuses him.  The REAL page in a real DOM; the server is played by the test
// with the bodies of exam-service (`ExamSummaryResponse`, `lobby-status`, `start-live`, `close`, `kick`, `delivery/cancel`) and of the cabinet (`/auth/org/groups/:id/attendance`).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const LIMIT = { timeout: 90_000 };
const SHOTS = process.env.ST88_SHOTS || "";
const DENIAL = "Заменяющий преподаватель может только проводить экзамен своего урока";
const LINE = "Вы проводите этот экзамен на замене. Задания и результаты видит преподаватель группы.";
const TODAY = "2026-11-27";
const LONG_TITLE = "Итоговая контрольная работа по алгебре и началам анализа за первое полугодие для углублённого потока";
const LONG_NAME = "Абдурахмонов-Мирзакаримов Абдулазизхон Бахтиёржонович";

/** `GET /exams/:id` = `ExamSummaryResponse` of exam-service (no tasks, no variants). */
const summary = (over = {}) => ({
  exam_id: "E1", title: "Итоговая работа по алгебре", status: "lobby", delivery_mode: "online", access_code: "K7M2QX", tasks_per_variant: 10, variants_count: 2,
  group_id: "G1", group_name: "Алгебра 9-А", class_level: 9, teacher_name: "Нигора Рахимова", scheduled_lesson_id: "L1", scheduled_lesson_date: TODAY, is_pinned: false, source_exam_id: null,
  total_sessions: 0, skills_covered: [], pass_threshold_pct: 60, recent_events: [], total_time_minutes: 45, created_at: "2026-11-20T08:00:00Z", ...over,
});
const student = (id, name, status = "waiting") => ({ session_id: id, student_id: `AL-${id}`, display_id: `AL-${id}`, student_name: name, status, variant_number: 1, answered_count: 0, total_tasks: 10, score: 0, max_score: 10, started_at: null, submitted_at: null });

/** The stand: the exam service as it answers a substitute (draft refused, the run allowed) + the cabinet.  `world.exam` changes with start-live / close like the real one. */
function stand(world) {
  return (r) => {
    const { method, path } = r;
    if (path === "/exams/E1/draft") return world.draft ? world.draft() : { status: 403, json: { detail: DENIAL } };
    if (method === "GET" && path === "/exams/E1") return world.get ? world.get() : { json: world.exam };
    if (path === "/exams/E1/lobby-status") return { json: { exam_id: "E1", title: world.exam.title, access_code: world.exam.access_code, status: world.exam.status, group_id: "G1", group_name: world.exam.group_name, total_time_minutes: 45, total_time_seconds: 2700, time_remaining_seconds: world.exam.status === "active" ? 2640 : world.exam.status === "closed" ? 0 : 2700, time_elapsed_seconds: 0, tasks_per_variant: 10, connected_count: world.students.length, students: world.students } };
    if (method === "POST" && path === "/exams/E1/start-live") { world.exam = { ...world.exam, status: "active" }; return { json: { status: "active", started_count: world.students.length } }; }
    if (method === "POST" && path === "/exams/E1/close") { world.exam = { ...world.exam, status: "closed" }; return { json: { exam_id: "E1", status: "closed" } }; }
    if (method === "DELETE" && path.startsWith("/exams/E1/sessions/")) { const id = path.split("/").pop(); world.students = world.students.filter((s) => s.session_id !== id); return { json: { ok: true, kicked_session_id: id } }; }
    if (method === "POST" && path === "/exams/E1/delivery/cancel") { world.exam = { ...world.exam, status: "draft", access_code: null, scheduled_lesson_id: null, scheduled_lesson_date: null }; return { json: { exam_id: "E1", status: "draft", delivery_mode: "online", requires_clone_for_print: false } }; }
    if (path === "/auth/org/groups") return { json: [] };
    if (path === "/auth/org/schedule/occurrences") return { json: [] };
    if (path === "/auth/org/groups/G1/attendance") return { json: { statuses: { [`${world.exam.scheduled_lesson_date}_L1`]: world.lessonStatus ?? "in_progress" } } };
    return null;
  };
}
const newWorld = (over = {}, students = [student("s1", "Алишер Каримов")]) => ({ exam: summary(over), students });
async function open(world, { width = 1280, search = "" } = {}) {
  const run = await openPage(ctx.browser, "ready1-front.entry.tsx", stand(world), { width, height: width === 375 ? 800 : 900, initScript: `window.__search = ${JSON.stringify(search)};` });
  await run.page.evaluate(() => window.mountHub("E1"));
  return run;
}
const count = (calls, method, path) => calls.filter((c) => c.method === method && c.path === path).length;
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true }); } };
const FORBIDDEN_PATHS = (p) => /\/analytics$|\/variants|\/alternatives|\/report$|\/print|\/pass-threshold|\/rename|\/entry-limits/.test(p) || p === "/exams/E1/sessions";
const forbiddenAsked = (calls) => calls.filter((c) => c.path.startsWith("/exams/E1") && FORBIDDEN_PATHS(c.path)).map((c) => `${c.method} ${c.path}`);
const bodyOf = (page) => page.locator("body").innerText();

for (const width of [1280, 375]) {
  test(`(${width}) the draft is refused (403), GET /exams/:id answers: the page opens as «заменяющий» - the title, the status, the line, the lobby; no error; draft asked once, then get once`, LIMIT, async () => {
    const world = newWorld();
    const { page, calls } = await open(world, { width });
    await page.getByText(LINE).waitFor({ timeout: 30000 });
    await page.getByText("Алишер Каримов").first().waitFor({ timeout: 30000 });      // the lobby answers on its own poll: the student is awaited, then the text is read
    const body = await bodyOf(page);
    assert.ok(!body.includes("Не удалось открыть экзамен") && !body.includes("Экзамен не найден"), "no refusal screen");
    assert.ok(body.includes("Итоговая работа по алгебре") && body.includes("Ожидает старта") && body.includes("Алгебра 9-А"), "title, status, group");
    assert.equal(count(calls, "GET", "/exams/E1/draft"), 1, "the draft is asked once and never again");
    assert.equal(count(calls, "GET", "/exams/E1"), 1, "the summary is asked once");
    assert.deepEqual(forbiddenAsked(calls), [], "nothing the server refuses him is asked");
    assert.equal(await page.getByRole("button", { name: /Задания и Варианты/ }).count(), 0, "no tab «Задания»");
    assert.equal(await page.getByRole("button", { name: /Результаты и Аналитика/ }).count(), 0, "no tab «Аналитика»");
    assert.equal(await page.getByRole("button", { name: /Лобби \/ Live/ }).count(), 0, "spec 89 п.8: the lone tab «Лобби / Live Комната» is not drawn - the lobby IS the page (its content is checked below)");
    assert.equal(await page.getByRole("button", { name: "Начать экзамен" }).count(), 1, "the lobby is the page: its main action stands");
    assert.ok(body.includes("K7M2QX") || (await page.getByRole("button", { name: "Скопировать ссылку для учеников" }).count()) === 1, "the code / the link of the entry is there");
    assert.equal(await page.getByRole("button", { name: "Начать экзамен" }).count(), 1, "the start");
    assert.ok(body.includes("Алишер Каримов"), "the students of the lobby");
    await shot(page, "01-lobby", width);
  });
}

for (const search of ["tab=analytics", "tab=tasks"]) {
  test(`?${search} in the mode «заменяющий» opens the lobby; analytics / sessions / variants are never asked`, LIMIT, async () => {
    const world = newWorld();
    const { page, calls } = await open(world, { search });
    await page.getByText(LINE).waitFor({ timeout: 30000 });
    await page.getByRole("button", { name: "Начать экзамен" }).waitFor({ timeout: 30000 });
    await page.getByText("Алишер Каримов").first().waitFor({ timeout: 30000 });
    assert.equal(await page.getByText("Алишер Каримов").count(), 1, "the lobby is on screen");
    assert.deepEqual(forbiddenAsked(calls), [], "nothing the server refuses him is asked");
    assert.equal(count(calls, "GET", "/exams/E1/draft"), 1);
  });
}

for (const width of [1280, 375]) {
  test(`(${width}) the run: start -> running (timer, «⋯» has only the finish and the link) -> finish -> «Завершён» with the same line, no error; kick of a student goes out`, LIMIT, async () => {
    const world = newWorld({ title: LONG_TITLE }, [student("s1", LONG_NAME), student("s2", "Алишер Каримов")]);
    const { page, calls } = await open(world, { width });
    await page.getByText(LINE).waitFor({ timeout: 30000 });
    await page.getByText(LONG_NAME).waitFor({ timeout: 30000 });
    // in the lobby «⋯» has nothing a substitute may do (the link is a button of its own)
    assert.equal(await page.getByRole("button", { name: "Опции экзамена" }).count(), 0, "no empty «⋯» in the lobby");
    // a student is removed: the question of the platform, then DELETE
    await page.getByRole("button", { name: `Удалить из экзамена: ${LONG_NAME}` }).click({ force: true });
    await page.getByRole("button", { name: "Убрать", exact: true }).click();
    await page.waitForFunction((name) => !document.body.innerText.includes(name), LONG_NAME, { timeout: 30000 });
    assert.equal(count(calls, "DELETE", "/exams/E1/sessions/s1"), 1, "the kick went out");
    // start
    await page.getByRole("button", { name: "Начать экзамен" }).click();
    await page.getByText("Идёт экзамен").first().waitFor({ timeout: 30000 });
    assert.equal(count(calls, "POST", "/exams/E1/start-live"), 1, "the start went out");
    await page.getByText("Осталось").waitFor({ timeout: 30000 });
    await shot(page, "02-running", width);
    await page.getByRole("button", { name: "Опции экзамена" }).click();
    const menu = await page.locator("#exam-actions-menu").innerText();
    assert.ok(menu.includes("Завершить досрочно") && menu.includes("Скопировать ссылку для учеников"), "finish and link");
    assert.doesNotMatch(menu, /Изменить название|Изменить порог|Сменить группу|Создать копию|Закрепить|Открепить|архив|Разблокировать/, "nothing the server refuses him");
    await page.getByRole("button", { name: /Завершить досрочно/ }).click();
    const sure = page.getByRole("dialog");
    await sure.getByRole("button", { name: /Завершить/ }).last().click();
    await page.getByText("Завершён", { exact: true }).first().waitFor({ timeout: 30000 });
    assert.equal(count(calls, "POST", "/exams/E1/close"), 1, "the finish went out");
    const body = await bodyOf(page);
    assert.ok(body.includes(LINE), "the line stays after the finish");
    assert.ok(!body.includes("Не удалось"), "no error after the finish");
    assert.equal(await page.getByRole("button", { name: /Открыть отчёт/ }).count(), 0, "no way to the results");
    assert.deepEqual(forbiddenAsked(calls), [], "nothing the server refuses him is asked");
    await shot(page, "03-closed", width);
  });
}

test("the lesson passed and the exam was not run: «Принять решение» offers only «Отменить экзамен» (no move: it is not his); the cancel goes out", LIMIT, async () => {
  const world = newWorld({ scheduled_lesson_date: "2026-11-20" });
  const { page, calls } = await open(world);
  await page.getByText(LINE).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "Принять решение" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Как поступить с экзаменом?").waitFor({ timeout: 30000 });
  assert.equal(await dialog.getByText("Перенести экзамен").count(), 0, "no move to another lesson");
  assert.equal(await page.getByText(/Перенесите его/).count(), 0, "the banner does not offer a move either");
  await dialog.getByText("Отменить экзамен").first().click();
  await dialog.locator("textarea").fill("Урок отменён");
  await dialog.getByRole("button", { name: "Отменить экзамен" }).last().click();
  await page.waitForFunction(() => !document.body.innerText.includes("Как поступить с экзаменом?"), null, { timeout: 30000 });
  assert.equal(count(calls, "POST", "/exams/E1/delivery/cancel"), 1, "the cancel went out");
  assert.deepEqual(calls.find((c) => c.path === "/exams/E1/delivery/cancel").body, { reason: "Урок отменён" });
});

test("403 on the draft AND on GET /exams/:id: the old refusal screen with the old words, no «Повторить»; asked once each", LIMIT, async () => {
  const world = newWorld();
  world.get = () => ({ status: 403, json: { detail: DENIAL } });
  const { page, calls } = await open(world);
  await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 30000 });
  const body = await bodyOf(page);
  assert.ok(body.includes(DENIAL), "the words of the server");
  assert.ok(!body.includes(LINE), "not the substitute mode");
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.equal(count(calls, "GET", "/exams/E1/draft"), 1);
  assert.equal(count(calls, "GET", "/exams/E1"), 1);
});

test("404 on the draft: «Экзамен не найден» as before, GET /exams/:id is NOT asked", LIMIT, async () => {
  const world = newWorld();
  world.draft = () => ({ status: 404, json: { detail: "Экзамен не найден" } });
  const { page, calls } = await open(world);
  await page.getByText("Экзамен не найден").first().waitFor({ timeout: 30000 });
  assert.equal(count(calls, "GET", "/exams/E1"), 0, "no second ask");
});

test("503 on the draft: «Не удалось открыть экзамен» with «Повторить» as before, GET /exams/:id is NOT asked", LIMIT, async () => {
  const world = newWorld();
  world.draft = () => ({ status: 503, json: { detail: "Сервис занят. Повторите через минуту." } });
  const { page, calls } = await open(world);
  await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 40000 });
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 1);
  assert.equal(count(calls, "GET", "/exams/E1"), 0, "no second ask");
});

test("403 on the draft, GET /exams/:id answers 503: «Не удалось открыть экзамен» with «Повторить» (the repeat can help), the mode is not entered", LIMIT, async () => {
  const world = newWorld();
  let busy = true;
  world.get = () => (busy ? { status: 503, json: { detail: "Сервис занят. Повторите через минуту." } } : { json: world.exam });
  const { page } = await open(world);
  await page.getByText("Не удалось открыть экзамен").waitFor({ timeout: 40000 });
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 1);
  busy = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.getByText(LINE).waitFor({ timeout: 30000 });
});

test("the teacher of the group (the draft answers): nothing changes - no GET /exams/:id, the tabs and the menu are all there, no line", LIMIT, async () => {
  const world = newWorld();
  world.draft = () => ({ json: { ...summary(), settings: {}, attached: true, variants: [], skills_covered: [] } });
  const { page, calls } = await open(world);
  await page.getByRole("button", { name: /Задания и Варианты/ }).waitFor({ timeout: 30000 });
  assert.equal(await page.getByRole("button", { name: /Результаты и Аналитика/ }).count(), 1);
  assert.equal(count(calls, "GET", "/exams/E1"), 0, "the summary is not asked");
  assert.ok(!(await bodyOf(page)).includes(LINE));
  assert.equal(await page.getByRole("button", { name: "Опции экзамена" }).count(), 1);
});

// ── the library (§88 п.4, п.5) ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// E1 = the exam of the lesson he SUBSTITUTES in (group G1, not his), E2 = the exam of his own group G2.  `GET /auth/org/groups` of a teacher = the groups he teaches; the journal `GET /auth/org/groups/:id/attendance`
// of a substitute is restricted by the cabinet to his lessons (`restrict_journal`: `statuses` keep the keys of those lessons) - the two exams stand on the tab by the SAME rule (`examListState`).
const TEACHER = { id: "u1", role: "teacher", org_role: "teacher" };
const libExam = (id, title, group, lesson) => ({ ...summary({ exam_id: id, title, group_id: group, group_name: group === "G1" ? "Алгебра 9-А" : "Геометрия 8-Б", scheduled_lesson_id: lesson }), tasks_count: 10 });
async function openLibrary(lessonStatus, { search = "status=lobby", groupsAnswer = { json: [{ id: "G2", name: "Геометрия 8-Б", teacher_id: "u1" }] }, width = 1280 } = {}) {
  const exams = [libExam("E1", "Итоговая работа по алгебре", "G1", "L1"), libExam("E2", "Контрольная по геометрии", "G2", "L2")];
  const run = await openPage(ctx.browser, "ds.entry.tsx", (r) => {
    if (r.path === "/exams") return { json: { items: exams, total: 2, page: 1, size: 50, has_more: false } };
    if (r.path === "/auth/org/groups") return groupsAnswer;
    if (r.path === "/auth/org/groups/G1/attendance") return { json: { statuses: lessonStatus ? { [`${TODAY}_L1`]: lessonStatus } : {} } };
    if (r.path === "/auth/org/groups/G2/attendance") return { json: { statuses: lessonStatus ? { [`${TODAY}_L2`]: lessonStatus } : {} } };
    return null;
  }, { width, height: width === 375 ? 800 : 900, initScript: `window.__pathname = "/teacher/exams"; window.__search = ${JSON.stringify(search)};` });
  await run.page.evaluate((user) => window.mount("teacherExams", user), TEACHER);
  return run;
}
const cardOf = (page, title) => page.locator("a", { hasText: title }).first();

for (const width of [1280, 375]) {
  test(`(${width}) п.4: the card of the exam he only substitutes in has NO «⋯» (every item of it is refused him), the card of his own exam has it; the card still opens`, LIMIT, async () => {
    const { page } = await openLibrary("in_progress", { width });
    await cardOf(page, "Итоговая работа по алгебре").waitFor({ timeout: 30000 });
    await cardOf(page, "Контрольная по геометрии").waitFor({ timeout: 30000 });
    assert.equal(await page.getByRole("button", { name: "Опции экзамена" }).count(), 1, "one «⋯»: of his own exam only");
    const own = page.locator("div.group", { hasText: "Контрольная по геометрии" }).first();
    assert.equal(await own.getByRole("button", { name: "Опции экзамена" }).count(), 1);
    assert.match(await cardOf(page, "Итоговая работа по алгебре").getAttribute("href"), /^\/teacher\/exams\/E1\?return_to=/, "the card leads to the page of the exam");
    await shot(page, "04-library", width);
  });
}

test("п.4: the list of his groups did not come (a failed read): no card is taken for a substitute's - every «⋯» stays", LIMIT, async () => {
  const { page } = await openLibrary("in_progress", { groupsAnswer: { status: 500, json: { detail: "x" } } });
  await cardOf(page, "Итоговая работа по алгебре").waitFor({ timeout: 40000 });
  await page.waitForTimeout(500);
  assert.equal(await page.getByRole("button", { name: "Опции экзамена" }).count(), 2);
});

for (const [lessonStatus, tab, other] of [["in_progress", "lobby", "scheduled"], [undefined, "scheduled", "lobby"]]) {
  test(`п.5: the lesson is ${lessonStatus ?? "not started"}: the exam of the substitute and the exam of the group's teacher stand on the SAME tab «${tab === "lobby" ? "Лобби" : "Запланированы"}»`, LIMIT, async () => {
    const run = await openLibrary(lessonStatus, { search: `status=${tab}` });
    await cardOf(run.page, "Итоговая работа по алгебре").waitFor({ timeout: 30000 });
    await cardOf(run.page, "Контрольная по геометрии").waitFor({ timeout: 30000 });
    const away = await openLibrary(lessonStatus, { search: `status=${other}` });
    await away.page.getByText(/нет экзаменов|пусто/).first().waitFor({ timeout: 30000 });
    assert.equal(await cardOf(away.page, "Итоговая работа по алгебре").count(), 0);
    assert.equal(await cardOf(away.page, "Контрольная по геометрии").count(), 0);
  });
}

// frames for the review (ST88_SHOTS=<folder>): before the lobby is open (the lesson has not begun), the lobby with long names, the lesson that passed; 1280 and 375
for (const width of [1280, 375]) {
  test(`frames (${width})`, { ...LIMIT, skip: !SHOTS }, async () => {
    const before = newWorld({ title: LONG_TITLE }, [student("s1", LONG_NAME)]);
    before.lessonStatus = "scheduled";
    const a = await open(before, { width });
    await a.page.getByText(LINE).waitFor({ timeout: 30000 });
    await a.page.getByText(LONG_NAME).waitFor({ timeout: 30000 });
    await shot(a.page, "00-before-lobby-long", width);
    const open2 = newWorld({ title: LONG_TITLE }, [student("s1", LONG_NAME), student("s2", "Алишер Каримов")]);
    const b = await open(open2, { width });
    await b.page.getByText(LINE).waitFor({ timeout: 30000 });
    await b.page.getByText(LONG_NAME).waitFor({ timeout: 30000 });
    await shot(b.page, "01b-lobby-long", width);
    const past = newWorld({ scheduled_lesson_date: "2026-11-20" });
    const c = await open(past, { width });
    await c.page.getByText(LINE).waitFor({ timeout: 30000 });
    await shot(c.page, "05-lesson-passed", width);
    await c.page.getByRole("button", { name: "Принять решение" }).click();
    await c.page.getByText("Как поступить с экзаменом?").waitFor({ timeout: 30000 });
    await shot(c.page, "06-decision", width);
  });
}
