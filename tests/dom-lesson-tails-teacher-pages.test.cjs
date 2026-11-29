// LESSON-TAILS Э6: «Расписание на сегодня» of the dashboard: a lesson whose cancellation WAITS says the server's word (`attendanceStates[].stateLabel`), a decided cancellation stays «Отменён».
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const SUMMARY = /\/teacher\/dashboard\/summary$/;
const noise = (errors) => errors.filter((text) => !/404|Failed to load resource|409|422|500/.test(text));

const server = (summary) => (r) => {
  if (SUMMARY.test(r.path)) return { json: summary };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openDashboard(summary, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server(summary), { width, height: width === 375 ? 800 : 900, today: summary.businessDate });
  await run.page.evaluate(() => window.mount("dashboard"));
  await run.page.waitForSelector("text=Расписание на сегодня");
  return run;
}

for (const width of [1280, 375]) {
  test(`Э6 (${width}): the lesson with a waiting cancellation says «Отмена ждёт подтверждения» (amber), not «Отменён» (the real answer teacher_dashboard_waiting_cancellation)`, async () => {
    const summary = answer("teacher_dashboard_waiting_cancellation");
    assert.deepEqual([summary.attendanceStates[0].cancellationKind, summary.attendanceStates[0].stateLabel], ["unconfirmed", "Отмена ждёт подтверждения"]);
    const { page, errors } = await openDashboard(summary, width);
    await page.waitForSelector('[data-testid="cancellation-waiting"]');
    assert.equal(plain(await page.textContent('[data-testid="cancellation-waiting"]')), "Отмена ждёт подтверждения");
    const card = page.locator('[data-testid="cancellation-waiting"]').locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
    assert.ok(!/тменён/i.test(plain(await card.textContent())), "the card of the lesson says neither «Отменён» nor the chip «Урок отменён» (it would contradict the waiting)");
    const name = await card.locator("p").first().evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(name[0] <= name[1], `the name of the group is not cut by the label (${name})`);
    assert.match(await page.getAttribute('[data-testid="cancellation-waiting"]', "class"), /bg-warning-50/, "the amber (warn) tone of the design system: somebody has to act");
    const probe = await page.evaluate(layoutProbe, "body");
    // the card «Ближайшее действие» cuts its long title with an ellipsis by design (not a part of this task): the rest of the page must not leave its box
    assert.deepEqual([probe.bad.filter((line) => !/next-action-card/.test(line)), probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э6: a DECIDED cancellation (the state has another kind, no label) stays «Отменён»; a waiting kind with the label in other words shows the server's words", async () => {
  const summary = answer("teacher_dashboard_waiting_cancellation");
  const decided = { ...summary, attendanceStates: summary.attendanceStates.map((s) => ({ ...s, cancellationKind: "centre", stateLabel: null })) };
  const one = await openDashboard(decided);
  await one.page.waitForSelector("text=Отменён");
  assert.equal(await one.page.locator('[data-testid="cancellation-waiting"]').count(), 0);
  await one.page.close();
  const reworded = { ...summary, attendanceStates: summary.attendanceStates.map((s) => ({ ...s, stateLabel: "Слова сервера" })) };
  const two = await openDashboard(reworded);
  await two.page.waitForSelector('[data-testid="cancellation-waiting"]');
  assert.equal(plain(await two.page.textContent('[data-testid="cancellation-waiting"]')), "Слова сервера");
  await two.page.close();
});

test("Э6: a lesson a substitute leads is still grey «Ведёт замена» (the new branch does not take it)", async () => {
  const summary = answer("teacher_dashboard_waiting_cancellation");
  const led = { ...summary, attendanceStates: [], todayLessons: summary.todayLessons.map((l) => ({ ...l, replacedBy: { id: "s1", name: "Каримов Н." }, substitutionOutcome: null })) };
  const { page } = await openDashboard(led);
  await page.waitForSelector('[data-testid="led-by-substitute"]');
  assert.equal(await page.locator('[data-testid="cancellation-waiting"]').count(), 0);
  await page.close();
});

// ── Э7: the schedule of the teacher, «Посещаемость сегодня» ─────────────────────────────────────────────────────
const DAY = "2026-11-25";                      // Wednesday; the page clock stands at noon of it, the lessons are in the afternoon (before the start: no minute of the border matters)
const world = answer("teacher_dashboard_waiting_cancellation");
const GROUPS = world.groups;
const lessonOf = (n, over = {}) => ({
  ...world.todayLessons[0], id: `lesson-${n}`, startTime: `${14 + n}:00`, endTime: `${14 + n}:45`, occurrenceDate: DAY, dayOfWeek: 3, teacherId: "u1",
  substitutionRequest: null, substitutionOutcome: null, waiting: false, reportedBy: null, canWithdraw: null, ...over,
});
const scheduleServer = (lessons, statuses = {}) => (r) => {
  if (r.path === "/auth/org/groups") return { json: GROUPS };
  if (r.path === "/auth/org/schedule") return { json: [] };
  if (r.path === "/auth/org/schedule/occurrences") return { json: lessons };
  if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
  if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(r.path)) return { json: { records: {}, statuses, versions: {}, rosterStudentIds: {} } };
  if (r.path === "/exams/live-summary") return { json: [] };
  return null;
};
async function openSchedule(lessons, statuses = {}, width = 1280) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", scheduleServer(lessons, statuses), { width, height: width === 375 ? 800 : 900, today: DAY });
  await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
  await run.page.waitForSelector("text=Посещаемость сегодня");
  return run;
}
const attendanceTile = async (page) => plain(await page.locator("p:has-text('Посещаемость сегодня')").locator("xpath=..").textContent());

for (const width of [1280, 375]) {
  test(`Э7 (${width}): three lessons a SUBSTITUTE leads today are not in the plan of the main teacher: «0 / 0», «Нет занятий для отметки», no «не отмечен»; each card says «Ведёт замена: …»`, async () => {
    const lessons = [1, 2, 3].map((n) => lessonOf(n, { replacedBy: { id: "s1", name: "Каримов Н." } }));
    const { page, errors } = await openSchedule(lessons, {}, width);
    await page.waitForSelector('[data-testid="led-by-substitute"]');
    assert.equal(await page.locator('[data-testid="led-by-substitute"]').count(), 3);
    assert.equal(plain(await page.locator('[data-testid="led-by-substitute"]').first().textContent()), "Ведёт замена: Каримов Н.");
    const tile = await attendanceTile(page);
    assert.match(tile, /0 \/ 0/);
    assert.match(tile, /Нет занятий для отметки/);
    assert.ok(!/не отмечен|Нужно отметить|Сначала начните|Отмечено/.test(tile), tile);
    assert.ok(!/Начать урок/.test(plain(await page.textContent("body"))), "nothing to start in a lesson a substitute leads");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

test("Э7: the SUBSTITUTE has the same three lessons in his list (no `replacedBy`): they count - «3 / 3» after the marks", async () => {
  const lessons = [1, 2, 3].map((n) => lessonOf(n, { isSubstitution: true, replacedBy: null }));
  const statuses = Object.fromEntries([1, 2, 3].map((n) => [`${DAY}_lesson-${n}`, "completed"]));
  const { page } = await openSchedule(lessons, statuses);
  assert.match(await attendanceTile(page), /3 \/ 3/);
  assert.match(await attendanceTile(page), /Все занятия отмечены/);
  await page.close();
});

test("Э7: the main teacher with one lesson of his own and one led by a substitute: the plan counts ONE, the cancelled count stays apart", async () => {
  const lessons = [lessonOf(1), lessonOf(2, { replacedBy: { id: "s1", name: "Каримов Н." } })];
  const { page } = await openSchedule(lessons);
  assert.match(await attendanceTile(page), /0 \/ 1/);
  assert.match(plain(await page.textContent("body")), /Вы ведёте 1 занятие · ведёт замена: 1/, "ЭФ3: the line of the day says both numbers when a substitute leads some");
  assert.doesNotMatch(plain(await page.textContent("body")), /Всего запланировано/);
  await page.close();
});

// ── ЭФ2 / ЭФ3: ONE rule on the whole page - a lesson a substitute leads is in no counter of «my» lessons, and the page SAYS who leads it ──
const tab = async (page, name) => plain(await page.locator("button", { hasText: name }).filter({ has: page.locator("span.rounded-full") }).first().textContent());
const tile = async (page, title) => plain(await page.locator(`p:text-is('${title}')`).locator("xpath=..").textContent());
// LESSON-TAILS-2 Э3 (LESSONS 197): the numbers of the WEEK are a dash until the week is read - wait for the VISIBLE number of the tile, not for the page
const weekNumberShown = (page) => page.locator("p:text-is('План недели')").locator("xpath=..").getByText(/^\d+\s*урок/).first().waitFor();
for (const width of [1280, 375]) {
  test(`ЭФ2 / ЭФ3 (${width}): three lessons a SUBSTITUTE leads: the tile «Сегодня» 0 with «Ведёт замена: 3» (not «На сегодня занятий нет»), the tabs 0 / 0, «План недели» 0, the line of the day «Вы ведёте 0 занятий · ведёт замена: 3»; the cards stay in the order of the time with the mark; the SUBSTITUTE has 3 / 3`, async () => {
    const lessons = [1, 2, 3].map((n) => lessonOf(n, { replacedBy: { id: "s1", name: "Каримов Н." } }));
    const { page, errors } = await openSchedule(lessons, {}, width);
    await page.waitForSelector('[data-testid="led-by-substitute"]');
    await weekNumberShown(page);
    const today = await tile(page, "Сегодня");
    assert.match(today, /^Сегодня\s*0\s*уроков/);
    assert.match(today, /Ведёт замена: 3/);
    assert.doesNotMatch(today, /На сегодня занятий нет/);
    assert.match(await tile(page, "План недели"), /^План недели\s*0\s*уроков.*Ведёт замена: 3/, "the plan of the week counts none of them");
    assert.match(await tab(page, "Сегодня"), /Сегодня\s*0$/);
    assert.match(await tab(page, "На неделю"), /На неделю\s*0$/);
    assert.match(plain(await page.textContent("body")), /Вы ведёте 0 занятий · ведёт замена: 3/);
    const starts = await page.locator('[data-testid="led-by-substitute"]').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top) * 10000 + Math.round(el.getBoundingClientRect().left)));
    assert.deepEqual([...starts].sort((x, y) => x - y), starts, "the cards stay in the order of the time");
    assert.deepEqual(noise(errors), []);
    await page.close();
    const sub = await openSchedule([1, 2, 3].map((n) => lessonOf(n, { isSubstitution: true, replacedBy: null })), Object.fromEntries([1, 2, 3].map((n) => [`${DAY}_lesson-${n}`, "completed"])), width);
    await weekNumberShown(sub.page);
    assert.match(await tab(sub.page, "Сегодня"), /Сегодня\s*3$/);
    assert.match(await tab(sub.page, "На неделю"), /На неделю\s*3$/);
    assert.match(await tile(sub.page, "План недели"), /^План недели\s*3\s*урока/);
    assert.match(plain(await sub.page.textContent("body")), /Всего запланировано 3 занятия/, "M = 0: the line as before");
    await sub.page.close();
  });
}

// ── ЭФ6: the waiting cancellation says only the server's word; only the chip «Урок отменён» is dropped ──
test("ЭФ6: a waiting EXTRA lesson on the dashboard: «Отмена ждёт подтверждения» AND «Дополнительный» are both seen, «Урок отменён» is not; a waiting kind WITHOUT the server's word says no mark of our own", async () => {
  const summary = answer("teacher_dashboard_waiting_cancellation");
  const extra = { ...summary, todayLessons: summary.todayLessons.map((l) => ({ ...l, purpose: "extra", purposeLabel: "Дополнительный", substitutionOutcome: { kind: "cancelled" } })) };
  const one = await openDashboard(extra);
  await one.page.waitForSelector('[data-testid="cancellation-waiting"]');
  const card = one.page.locator('[data-testid="cancellation-waiting"]').locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
  const text = plain(await card.textContent());
  assert.match(text, /Отмена ждёт подтверждения/);
  assert.match(text, /Дополнительный/);
  assert.doesNotMatch(text, /Урок отменён/);
  await one.page.close();
  const noWord = { ...extra, attendanceStates: extra.attendanceStates.map((s) => ({ ...s, stateLabel: null })) };
  const two = await openDashboard(noWord);
  await two.page.waitForSelector("text=Отменён");
  assert.equal(await two.page.locator('[data-testid="cancellation-waiting"]').count(), 0, "no field - no mark; the screen has no copy of the words");
  await two.page.close();
});

// ── LESSON-TAILS-2 Э8: the counters say the number of the cards «Ведёт замена» ──
for (const width of [1280, 375]) {
  test(`Э8 (${width}): 4 lessons a substitute leads + 1 he was to lead but it is cancelled: «Ведёт замена: 4» on the tiles and in the line of the day = the 4 cards with the mark; the fifth says «Отменён», in no counter`, async () => {
    const who = { id: "s1", name: "Каримов Н." };
    const lessons = [1, 2, 3, 4, 5].map((n) => lessonOf(n, { replacedBy: who }));
    const { page, errors } = await openSchedule(lessons, { [`${DAY}_lesson-5`]: "cancelled" }, width);
    await page.waitForSelector('[data-testid="led-by-substitute"]');
    await weekNumberShown(page);
    assert.equal(await page.locator('[data-testid="led-by-substitute"]').count(), 4, "four cards with the mark");
    assert.match(await tile(page, "Сегодня"), /^Сегодня\s*0\s*уроков.*Ведёт замена: 4$/);
    assert.match(await tile(page, "План недели"), /^План недели\s*0\s*уроков.*Ведёт замена: 4$/);
    assert.match(plain(await page.textContent("body")), /Вы ведёте 0 занятий · ведёт замена: 4/);
    assert.doesNotMatch(plain(await page.textContent("body")), /ведёт замена: 5/);
    assert.match(plain(await page.textContent("body")), /Отменён/);
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}

// ── LESSON-TAILS-2 Э7: the marks of the card of the dashboard are SEEN (geometry), not only in the DOM: the name of the group is cut by itself, the marks stand under it ──
const LONG_GROUP_NAME = "Индивидуальный курс подготовки к олимпиаде по математике М23П З Замена";
for (const [label, width, column] of [["column 254", 1280, 254], ["phone", 375, null]]) {
  test(`Э7 (${label}): a waiting EXTRA lesson with a long name of the group - the mark «Дополнительный» is seen whole: inside the card, not covered, its parent is not cut; the name alone is cut`, async () => {
    const summary = answer("teacher_dashboard_waiting_cancellation");
    const extra = { ...summary, todayLessons: summary.todayLessons.map((l) => ({ ...l, groupName: LONG_GROUP_NAME, purpose: "extra", purposeLabel: "Дополнительный", substitutionOutcome: { kind: "cancelled" } })) };
    const { page, errors } = await openDashboard(extra, width);
    await page.waitForSelector('[data-testid="cancellation-waiting"]');
    const card = page.locator('[data-testid="cancellation-waiting"]').locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");
    if (column) await card.evaluate((el, w) => { el.style.width = `${w}px`; el.style.maxWidth = `${w}px`; }, column);
    const chip = card.locator("span", { hasText: /^Дополнительный$/ }).first();
    await chip.waitFor();
    await chip.scrollIntoViewIfNeeded();
    const geo = await chip.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const card = el.closest("div.rounded-2xl").getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      let cutByAncestor = false;
      for (let node = el.parentElement; node && !node.classList.contains("rounded-2xl"); node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.scrollWidth > node.clientWidth + 1 && style.overflow !== "visible") cutByAncestor = true;
        if (/truncate|line-clamp/.test(node.className)) cutByAncestor = true;
      }
      return { inside: rect.left >= card.left - 0.5 && rect.right <= card.right + 0.5 && rect.top >= card.top && rect.bottom <= card.bottom, uncovered: top === el || el.contains(top), cutByAncestor, width: rect.width, scroll: [el.parentElement.scrollWidth, el.parentElement.clientWidth], text: el.scrollWidth <= el.clientWidth };
    });
    assert.deepEqual([geo.inside, geo.uncovered, geo.cutByAncestor, geo.text], [true, true, false, true], JSON.stringify(geo));
    assert.ok(geo.scroll[0] <= geo.scroll[1], `the parent of the mark is not cut (${geo.scroll})`);
    const name = await card.locator("p.truncate").first().evaluate((el) => [el.scrollWidth, el.clientWidth, el.textContent]);
    assert.ok(name[0] > name[1] && name[2] === LONG_GROUP_NAME, "the name of the group is cut by itself (and holds no mark)");
    assert.deepEqual(noise(errors), []);
    await page.close();
  });
}
