// READY-1 11.2: the exam block of the teacher's HOME screen (/teacher/dashboard) - the poll of the live summary is the guarded one (one ask at a time, 10 s limit with a cancel, a late answer is dropped),
// the block has three states (loading / nothing / cards), and the banner before the first answer is «Не удалось загрузить экзамены. Повторяем…».
// The two timers of the poll (the 15 s tick, the 10 s limit) are taken over by the test: it fires them by hand, nothing waits for the real time (LESSONS 210).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const LIMIT = { timeout: 60_000 };
const SUMMARY = /\/teacher\/dashboard\/summary$/;
const SHOTS = process.env.R1B_SHOTS || "";
const BANNER = "Не удалось загрузить экзамены. Повторяем…";
const mk = (id, title, group) => ({ exam_id: id, title, status: "active", group_name: group, time_remaining_seconds: 1800, delivery_mode: "online" });
const EXAM = mk("ex1", "Итоговая работа по алгебре", "Алгебра 9-А");
const LONG = mk("ex1", "Итоговая контрольная работа по алгебре и началам анализа за первое полугодие", "Алгебра и начала анализа, углублённый курс, 11-Б");
const summary = answer("teacher_dashboard_waiting_cancellation");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, what, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await check()) return; await sleep(50); } assert.fail(`not reached: ${what}`); };

/** The 15 s tick and the 10 s limit are kept by the page for the test. */
const takeTimers = () => {
  window.__t = { every: [], once: [] };
  const setInt = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...rest) => { if (ms === 15000) { window.__t.every.push(fn); return -1; } return setInt(fn, ms, ...rest); };
  const setTime = window.setTimeout.bind(window);
  const clearTime = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms, ...rest) => { if (ms === 10000) { window.__t.once.push(fn); return -window.__t.once.length; } return setTime(fn, ms, ...rest); };
  window.clearTimeout = (id) => { if (typeof id === "number" && id < 0) { window.__t.once[-id - 1] = null; return; } clearTime(id); };
};
const tickNow = (page) => page.evaluate(() => { const f = window.__t.every.at(-1); if (f) f(); return window.__t.every.length; });
const limitRunsOut = (page) => page.evaluate(() => { const ids = window.__t.once.map((f, i) => (f ? i : -1)).filter((i) => i >= 0); ids.forEach((i) => { const f = window.__t.once[i]; window.__t.once[i] = null; f(); }); return ids.length; });

const EMPTY_DAY = { ...summary, todayLessons: [], scheduleWindow: [], openAttendanceActions: [], attendanceStates: [] };
const server = (liveSummary, day) => (r) => {
  if (SUMMARY.test(r.path)) return { json: day };
  if (r.path === "/exams/live-summary") return liveSummary(r);
  return null;
};
const asks = (calls) => calls.filter((c) => c.path === "/exams/live-summary").length;
async function open(liveSummary, width = 1280, day = summary) {
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", server(liveSummary, day), { width, height: width === 375 ? 800 : 900, today: summary.businessDate, initScript: takeTimers });
  await run.page.evaluate(() => window.mount("dashboard"));
  await run.page.waitForSelector("text=Расписание на сегодня");
  return run;
}
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const block = (page) => page.locator('[data-testid="dashboard-exams"]');
async function shot(page, name, width) {
  if (!SHOTS) return;
  await block(page).screenshot({ path: `${SHOTS}/dash_${name}_${width}.png` });
}

for (const width of [1280, 375]) {
  test(`(${width}) LOADING: before the first answer the block says «Загружаем экзамены…» (a skeleton), not «Нет экзаменов»; the card «Ближайшее действие» does not say «всё закрыто»; then the answer replaces it`, LIMIT, async () => {
    const gate = deferred();
    const { page, errors } = await open(async () => { await gate.promise; return { json: [EXAM] }; }, width);
    await page.waitForSelector('[data-testid="dashboard-exams-loading"]');
    const text = plain(await block(page).textContent());
    assert.match(text, /Загружаем экзамены…/);
    assert.ok(!/Нет экзаменов, требующих внимания/.test(text), "«no exams» is not said while the answer is unknown");
    assert.ok(await page.locator('[data-testid="dashboard-exams-loading"] .animate-pulse').count() >= 2, "a skeleton of the design system");
    await shot(page, "loading", width);
    gate.resolve();
    await page.waitForSelector("text=Итоговая работа по алгебре");
    assert.equal(await page.locator('[data-testid="dashboard-exams-loading"]').count(), 0);
    assert.deepEqual(errors.filter((t) => !/404|Failed to load resource/.test(t)), []);
    await page.close();
  });

  test(`(${width}) EMPTY: an answer without exams gives «Нет экзаменов, требующих внимания»`, LIMIT, async () => {
    const { page } = await open(() => ({ json: [] }), width);
    await page.waitForSelector("text=Нет экзаменов, требующих внимания");
    assert.equal(await page.locator('[data-testid="dashboard-exams-loading"]').count(), 0);
    await shot(page, "empty", width);
    await page.close();
  });

  test(`(${width}) CARDS: a running exam shows its card (long names stay inside the box)`, LIMIT, async () => {
    const { page } = await open(() => ({ json: [LONG] }), width);
    await page.waitForSelector("text=Итоговая контрольная работа");
    assert.equal(await page.locator('[data-testid="dashboard-exams-loading"]').count(), 0);
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad.filter((l) => !/next-action-card|truncate/.test(l)), probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
    await shot(page, "cards", width);
    await page.close();
  });

  test(`(${width}) ERROR before the first answer: the banner alone says «${BANNER}» (role alert, yellow, no skeleton under it, no text of the server, no «последнее подтверждённое»)`, LIMIT, async () => {
    const { page } = await open(() => ({ status: 500, json: { detail: "Сервис временно недоступен" } }), width);
    await page.waitForSelector(`text=${BANNER}`);
    assert.equal(await page.locator('[data-testid="dashboard-exams-loading"]').count(), 0, "the banner stands alone, no «Загружаем экзамены…» under it");
    const banner = page.locator('[data-testid="dashboard-exams-not-loaded"]');
    assert.equal(await banner.getAttribute("role"), "alert");
    assert.equal(await banner.getAttribute("data-variant"), "warning");
    assert.ok(!/Сервис временно недоступен|Загружаем экзамены…|Повторить/.test(plain(await block(page).textContent())));
    const text = plain(await block(page).textContent());
    assert.ok(!/Нет экзаменов, требующих внимания|последнее подтверждённое|Не удалось обновить состояние/.test(text), text);
    await shot(page, "error", width);
    await page.close();
  });
}

test("ERROR before the first answer, the top card «Ближайшее действие» stays grey bars without the caption (aria-label stays); without error the caption is there", LIMIT, async () => {
  let fail = true;
  const { page } = await open(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: [EXAM] }), 1280, EMPTY_DAY);
  await page.waitForSelector(`text=${BANNER}`);
  const card = page.locator('[data-testid="live-exam-loading"]');
  assert.equal(await card.count(), 1, "the card stays a placeholder (grey bars)");
  assert.equal(await card.getAttribute("aria-label"), "Загружаем экзамены…", "the aria-label stays");
  assert.ok(!/Загружаем экзамены/.test(plain(await card.textContent())), "no caption under the banner: one message, not two");
  await page.close();
});

test("ERROR after the first answer: a fixed sentence, never the text of the server", LIMIT, async () => {
  let fail = false;
  const { page } = await open(() => (fail ? { status: 500, json: { detail: "Сервис временно недоступен" } } : { json: [EXAM] }));
  await page.waitForSelector("text=Итоговая работа по алгебре");
  fail = true;
  await tickNow(page); await tickNow(page);
  await page.waitForSelector("text=Показано последнее подтверждённое состояние");
  const text = plain(await block(page).textContent());
  assert.match(text, /Не удалось обновить состояние экзаменов\. Показано последнее подтверждённое состояние\./);
  assert.ok(!/Сервис временно недоступен|boom|Расписание и посещаемость продолжают/.test(text), text);
  await page.close();
});

test("ERROR before the first answer, then the next tick answers: the banner goes, the card comes", LIMIT, async () => {
  let fail = true;
  const { page } = await open(() => (fail ? { status: 500, json: { detail: "boom" } } : { json: [EXAM] }));
  await page.waitForSelector(`text=${BANNER}`);
  fail = false;
  await tickNow(page);
  await page.waitForSelector("text=Итоговая работа по алгебре");
  assert.equal(await page.locator(`text=${BANNER}`).count(), 0);
  await page.close();
});

test("OVERLAP: while an ask is going the 15 s tick asks nothing; after the answer the next tick asks again", LIMIT, async () => {
  const gate = deferred();
  let n = 0;
  const { page, calls } = await open(async () => { if (++n === 1) await gate.promise; return { json: [EXAM] }; });
  await until(() => asks(calls) === 1, "the first ask");
  await tickNow(page); await tickNow(page); await tickNow(page);
  await sleep(300);
  assert.equal(asks(calls), 1, "one request in flight, not four");
  gate.resolve();
  await page.waitForSelector("text=Итоговая работа по алгебре");
  await tickNow(page);
  await until(() => asks(calls) === 2, "the tick after the answer asks again");
  await page.close();
});

test("HANG: the ask has a 10 s limit and is cancelled; the hung ask no longer blocks the polling; the banner stands alone", LIMIT, async () => {
  const gate = deferred();
  let n = 0;
  const { page, calls } = await open(async () => { if (++n === 1) await gate.promise; return { json: [EXAM] }; });
  await until(() => asks(calls) === 1, "the first ask");
  assert.equal(await page.evaluate(() => window.__t.once.length), 1, "the limit of 10 s is set on the ask");
  assert.equal(await limitRunsOut(page), 1);
  await page.waitForSelector(`text=${BANNER}`);
  assert.equal(await page.locator('[data-testid="dashboard-exams-loading"]').count(), 0, "the banner stands alone");
  await tickNow(page);
  await until(() => asks(calls) === 2, "the next tick asks again");
  await page.waitForSelector("text=Итоговая работа по алгебре");
  gate.resolve();
  await page.close();
});

test("STALE: an answer of an ask that has run out of time does not overwrite the newer one", LIMIT, async () => {
  const gate = deferred();
  const A = mk("ex1", "Старая работа А", "Группа А");
  const B = mk("ex2", "Новая работа Б", "Группа Б");
  let n = 0;
  const { page, calls } = await open(async () => { if (++n === 1) { await gate.promise; return { json: [A] }; } return { json: [B] }; });
  await until(() => asks(calls) === 1, "the first ask");
  await limitRunsOut(page);
  await tickNow(page);
  await page.waitForSelector("text=Новая работа Б");
  gate.resolve();
  await sleep(500);
  assert.equal(await page.locator("text=Старая работа А").count(), 0, "the late old answer is dropped");
  assert.equal(await page.locator("text=Новая работа Б").count() > 0, true);
  await page.close();
});

test("LOADING of the card «Ближайшее действие»: on a day with nothing to do it is a skeleton until the first answer about exams (an exam may be running), then the quiet card or the exam", LIMIT, async () => {
  const gate = deferred();
  const { page } = await open(async () => { await gate.promise; return { json: [EXAM] }; }, 1280, EMPTY_DAY);
  await page.waitForSelector('[data-testid="live-exam-loading"]');
  assert.ok(!/всё закрыто|Всё закрыто|нет дел/i.test(plain(await page.locator("body").innerText())), "no «nothing to do» while the answer is unknown");
  if (SHOTS) await page.locator('[data-testid="live-exam-loading"]').screenshot({ path: `${SHOTS}/dash_next_loading_1280.png` });
  gate.resolve();
  await page.waitForSelector("text=Итоговая работа по алгебре");
  assert.equal(await page.locator('[data-testid="live-exam-loading"]').count(), 0);
  await page.close();
});

// UZ (walk of 22.12): on a phone the badge «Посещаемость не отмечена» stood beside the text and left it 60 px: the name of the group was cut to «M..» and the date broke into five lines.
test("(375) «Требуют действия»: the name of the group and the date have the width of the card, the badge stands under them; (1280) the badge is beside them", LIMIT, async () => {
  const name = "Алгебра 9-А";
  const day = { ...summary, openAttendanceActions: summary.openAttendanceActions.map((a) => ({ ...a, groupName: name, ageDays: 1, requiresAdmin: false, lessonDate: "2026-11-24" })) };
  for (const width of [375, 1280]) {
    const { page } = await open(() => ({ json: [] }), width, day);
    await page.getByRole("button", { name: "Открыть список уроков, требующих действия" }).click();
    const dialog = page.locator('[role="dialog"][aria-labelledby="action-centre-title"]');
    await dialog.waitFor();
    const seen = await dialog.evaluate((root, title) => {
      const head = [...root.querySelectorAll("button p")].find((p) => p.textContent === title);
      const date = head.nextElementSibling;
      const badge = head.parentElement.nextElementSibling;
      const lines = (el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight));
      return { cut: head.scrollWidth > head.clientWidth, dateLines: lines(date), badge: badge.textContent.trim(), under: badge.getBoundingClientRect().top >= date.getBoundingClientRect().bottom };
    }, name);
    assert.equal(seen.badge, "Посещаемость не отмечена");
    assert.deepEqual({ cut: seen.cut, under: seen.under }, { cut: false, under: width === 375 }, `${width}: ${JSON.stringify(seen)}`);
    assert.ok(seen.dateLines <= 2, `${width}: the date takes ${seen.dateLines} lines`);
    await page.close();
  }
});
