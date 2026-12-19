// ALGO-95 (screens): the line «Уроки считаются с …» of «Расписание группы» (frames B1, B1n, B1t, B2, C6), the window that opens over the card after the schedule was saved, and the lessons that went before the
// students were added (frame D, the journal).  The REAL schedule of a group in a real DOM; the server answers by the contract 3а.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const WEEK = [W.lesson("2027-01-15")];
const NOTE = "Урок прошёл до того, как учеников добавили. Отмечать не нужно, в сумму месяца он входит.";
const noMoneyQuestion = (cardText) => W.startAnswer({ canEdit: false, question: { cardText, askText: null, answerBy: null, suggested: null } });

/** the schedule host: `start` = the answer(s) of the GET lessons-start, `lessons` = the week */
const host = ({ start = W.startAnswer(), lessons = WEEK, extra = () => null } = {}) => (r) => {
  const own = extra(r);
  if (own) return own;
  if (W.isRead(r)) return typeof start === "function" ? start(r) : { json: start };
  if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(lessons) };
  if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
  return null;
};
const schedule = (answer, over = {}) => W.mount(ctx, "schedule", answer, { width: over.width ?? 1280, user: over.user ?? W.OWNER, props: { viewerRole: over.viewerRole ?? "owner", archived: over.archived } });
const lineOf = (run) => run.page.locator('[data-testid="lessons-start-line"]');
const logOf = (run) => run.page.evaluate(() => window.__log.slice());

for (const width of [1280, 375]) {
  test(`B1 (${width}): the question waits - the yellow line with the words of the server and «Ответить»; the week is drawn without waiting for it; «Ответить» opens the window, closing it keeps the question`, LIMIT, async () => {
    const run = await schedule(host(), { width });
    await lineOf(run).waitFor();
    assert.equal(await lineOf(run).getAttribute("data-kind"), "question");
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-question"]').innerText()).startsWith(W.QUESTION.cardText), true);
    assert.equal(await run.page.locator('[data-testid="schedule-card"]').count(), 1);
    await run.page.locator('[data-testid="lessons-start-answer"]').click();
    await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor();
    await run.page.getByRole("button", { name: "Отмена" }).click();
    await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor({ state: "detached", timeout: 3000 });
    assert.equal(await lineOf(run).getAttribute("data-kind"), "question", "closing the window loses nothing");
    assert.equal(run.calls.filter(W.isProbe).length + run.calls.filter(W.isWrite).length, 0, "nothing was asked or written");
    await run.page.close();
  });
}

test("the read of the start is APART: a slow answer does not hold the week, a failed one (503) draws nothing and no error", LIMIT, async () => {
  const run = await schedule(host({ start: () => W.B503 }));
  await run.page.waitForSelector('[data-testid="schedule-card"]');
  await sleep(400);
  assert.equal(await lineOf(run).count(), 0);
  assert.equal(await run.page.getByText("Не удалось загрузить").count(), 0);
  assert.deepEqual(run.errors.filter((e) => !/503/.test(e)), []);
  await run.page.close();
});

test("an older server without the route (404): nothing is drawn, no error, the week as before", LIMIT, async () => {
  const run = await schedule(host({ start: () => ({ status: 404, json: { detail: "Not Found" } }) }));
  await run.page.waitForSelector('[data-testid="schedule-card"]');
  await sleep(300);
  assert.equal(await lineOf(run).count(), 0);
  await run.page.close();
});

test("no schedule (date null) and a body of another shape: nothing is drawn", LIMIT, async () => {
  for (const body of [{ date: null, lineText: null, setText: null, confirmed: false, canEdit: true, question: null }, { date: 5 }, "x"]) {
    const run = await schedule(host({ start: body }));
    await run.page.waitForSelector('[data-testid="schedule-card"]');
    await sleep(300);
    assert.equal(await lineOf(run).count(), 0);
    await run.page.close();
  }
});

for (const [name, user, role, start, tail] of [
  ["B1n (admin without the money right)", W.ADMIN_NO_MONEY, "admin", noMoneyQuestion("По расписанию группа начинает 15.01, а 12 учеников платят раньше. Занималась ли она до 15.01, укажет владелец"), "укажет владелец"],
  ["B1t (teacher of the group)", W.TEACHER, "teacher", noMoneyQuestion("Занималась ли группа до 15.01, укажет владелец"), "укажет владелец"],
]) {
  test(`${name}: the same line without a button and without sums or dates of payment; no window can be opened, nothing is written`, LIMIT, async () => {
    const run = await schedule(host({ start }), { user, viewerRole: role });
    await lineOf(run).waitFor();
    const text = plain(await lineOf(run).innerText());
    assert.ok(text.endsWith(tail), text);
    assert.equal(await run.page.locator('[data-testid="lessons-start-answer"]').count(), 0);
    assert.equal(await run.page.getByRole("button", { name: "Ответить" }).count(), 0);
    assert.equal(run.calls.filter((c) => c.method === "PUT").length, 0);
    await run.page.close();
  });
}

for (const width of [1280, 375]) {
  test(`B2 (${width}): answered - the quiet line «Уроки считаются с 11.01.2027», «Изменить» and who said it; «Изменить» opens the window with the day it is now`, LIMIT, async () => {
    const run = await schedule(host({ start: W.answered() }), { width });
    await lineOf(run).waitFor();
    assert.equal(await lineOf(run).getAttribute("data-kind"), "quiet");
    assert.equal(plain(await lineOf(run).innerText()), "Уроки считаются с 11.01.2027 Изменить указал Валиев Р., 14.01");
    await run.page.locator('[data-testid="lessons-start-edit"]').click();
    await run.page.locator("#lessons-start-date").waitFor();
    assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027");
    await run.page.close();
  });
}

test("B2 for a role that cannot edit (teacher, admin without the right) and for an archived group: the line says the day, there is no «Изменить»", LIMIT, async () => {
  for (const [user, role, archived, start] of [[W.TEACHER, "teacher", false, W.answered({ canEdit: false })], [W.OWNER, "owner", true, W.answered()]]) {
    const run = await schedule(host({ start }), { user, viewerRole: role, archived });
    await lineOf(run).waitFor();
    assert.equal(plain(await lineOf(run).innerText()).startsWith("Уроки считаются с 11.01.2027"), true);
    assert.equal(await run.page.locator('[data-testid="lessons-start-edit"]').count(), 0);
    await run.page.close();
  }
});

// ─────────────────────────────────────────── after «Добавить в расписание»
async function addWeekly(run) {
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().click();
  const dialog = run.page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  for (const name of ["Пн Понедельник", "Ср Среда", "Пт Пятница"]) await dialog.getByRole("button", { name, exact: true }).click();
  await dialog.getByLabel("Начало").fill("15:00");
  await dialog.getByLabel("Окончание").fill("16:30");
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
}
const addServer = (afterSave) => {
  let saved = false;
  return host({
    start: () => ({ json: saved ? afterSave : { date: null, lineText: null, setText: null, confirmed: false, canEdit: true, question: null } }),
    lessons: [],
    extra: (r) => {
      if (r.method === "POST" && r.path === "/auth/org/schedule/lessons") {
        if (!r.body.dryRun) saved = true;
        return { json: { id: `l${r.body.dayOfWeek}`, groupId: "g1", groupName: "7-А", classLevel: 7, subject: "Математика", dayOfWeek: r.body.dayOfWeek, startTime: r.body.startTime, endTime: r.body.endTime, room: null, format: "offline", color: "blue" } };
      }
      if (W.isProbe(r)) return { json: W.probeAnswer({ date: r.body.date }) };
      if (W.isWrite(r)) return { json: W.probeAnswer({ dryRun: false, date: r.body.date, savedText: r.body.date === r.body.expected ? "Записано: до 15.01 группа не занималась" : "Уроки считаются с 11.01" }) };
      return null;
    },
  });
};

test("A1: the schedule is saved and the question is there - «Начало занятий» opens over the card at once (the toast «Расписание» stays); the answer closes it, the line turns quiet and says the sentence of the server", LIMIT, async () => {
  const run = await schedule(addServer(W.startAnswer()));
  await addWeekly(run);
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor({ timeout: 10_000 });
  assert.match(plain(await run.page.locator('[role="dialog"]').last().innerText()), /Группа занималась до 15\.01\?/);
  assert.equal(await run.page.locator('[data-tone="success"]').count() > 0, true, "the toast of the saved schedule is in view");
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  await run.page.waitForFunction(() => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; });
  await run.page.locator('[data-testid="lessons-start-save"]').click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor({ state: "detached", timeout: 5000 });
  assert.match(plain(await run.page.locator('[data-tone="success"]').last().innerText()), /Записано: до 15\.01 группа не занималась/);
  await run.page.close();
});

test("the schedule is saved but nobody has a question (or this person may not answer it): no window opens over the card", LIMIT, async () => {
  for (const [user, role, after] of [[W.OWNER, "owner", W.answered()], [W.ADMIN_NO_MONEY, "admin", noMoneyQuestion("Занималась ли группа до 15.01, укажет владелец")]]) {
    const run = await schedule(addServer(after), { user, viewerRole: role });
    await addWeekly(run);
    await run.page.waitForFunction(() => document.querySelector('[data-testid="lessons-start-line"]'), null, { timeout: 8000 });
    await sleep(500);
    assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0);
    await run.page.close();
  }
});

// ─────────────────────────────────────────── lessons before the students were added
const BEFORE = [
  W.lesson("2027-01-11", { beforeStudents: true, beforeStudentsText: NOTE }),
  W.lesson("2027-01-13"),
  W.lesson("2027-01-15"),
];
test("D: a lesson that went before the students were added - the quiet grey label «Отмечать не нужно»; its sheet says the sentence of the server and offers no marking; an ordinary unmarked lesson stays «Не отмечен» with its action", LIMIT, async () => {
  const run = await schedule(host({ start: W.answered(), lessons: BEFORE }));
  await run.page.waitForSelector('[data-testid="schedule-card"]');
  const labels = (await run.page.locator('[data-testid="schedule-card"] span[title]').allInnerTexts()).map(plain);
  assert.deepEqual(labels, ["Отмечать не нужно", "Не отмечен", "Запланирован"]);
  await run.page.locator('[data-testid="schedule-card"]').first().click();
  await run.page.getByRole("dialog").waitFor();
  assert.equal(plain(await run.page.locator('[data-testid="sheet-before-students"]').innerText()), NOTE);
  assert.equal(await run.page.getByRole("button", { name: /Отметить посещаемость/ }).count(), 0);
  assert.equal(await run.page.locator('[data-testid="sheet-mark-locked"]').count(), 0);
  assert.doesNotMatch(plain(await run.page.locator('[role="dialog"]').innerText()), /Урока не было|Начать урок|ничего сделать нельзя/);
  await run.page.keyboard.press("Escape");
  await run.page.locator('[data-testid="schedule-card"]').nth(1).click();
  await run.page.getByRole("dialog").waitFor();
  assert.equal(await run.page.getByRole("button", { name: /Отметить посещаемость/ }).count(), 1, "an ordinary lesson keeps its action");
  await run.page.close();
});

test("D for an administrator without the money right: the same sentence, no marking, no «Урока не было»", LIMIT, async () => {
  const run = await schedule(host({ start: W.answered({ canEdit: false }), lessons: BEFORE }), { user: W.ADMIN_NO_MONEY, viewerRole: "admin" });
  await run.page.waitForSelector('[data-testid="schedule-card"]');
  await run.page.locator('[data-testid="schedule-card"]').first().click();
  await run.page.getByRole("dialog").waitFor();
  assert.equal(plain(await run.page.locator('[data-testid="sheet-before-students"]').innerText()), NOTE);
  assert.equal(await run.page.getByRole("button").filter({ hasText: /Отмет|не было/ }).count(), 0);
  await run.page.close();
});

test("D: the word «beforeStudents» is read as a boolean only (a string «true» is an ordinary lesson)", LIMIT, async () => {
  const run = await schedule(host({ start: W.answered(), lessons: [W.lesson("2027-01-11", { beforeStudents: "true", beforeStudentsText: NOTE })] }));
  await run.page.waitForSelector('[data-testid="schedule-card"]');
  assert.equal(plain(await run.page.locator('[data-testid="schedule-card"] span[title]').first().innerText()), "Не отмечен");
  await run.page.close();
});

test("a question with its full words but WITHOUT the right to edit (canEdit false): no «Ответить», the window is never mounted (no right = no button, whatever the words)", LIMIT, async () => {
  const run = await schedule(host({ start: W.startAnswer({ canEdit: false }) }), { user: W.ADMIN_NO_MONEY, viewerRole: "admin" });
  await lineOf(run).waitFor();
  assert.equal(await run.page.locator('[data-testid="lessons-start-answer"]').count(), 0);
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0);
  await run.page.close();
});
