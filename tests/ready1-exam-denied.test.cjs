// READY-1 13.3: the exam summary answers 403 BEFORE its first good answer (a teacher taken off the centre, no right) on the teacher's schedule and home screens:
// the HOME shows one quiet muted line «Нет доступа к экзаменам» (never the server's sentence), the SCHEDULE shows nothing (not «Повторяем…»), the skeleton «Загружаем экзамены…» goes, the poll stops until the tab is looked at again or the page is reloaded.
// After a first good answer a 403 behaves as before (the last verified state stays, the usual banner). The two timers are taken over by the test (LESSONS 210).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, plain } = require("./helpers/lesson-rules-answers.cjs");

const ctx = setup(test);
const LIMIT = { timeout: 60_000 };
const DAY = "2026-11-25";
const world = answer("teacher_dashboard_waiting_cancellation");
const SHOTS = process.env.R1B_SHOTS || "";
const SENTENCE = "У вас нет доступа к экзаменам этого центра.";
const EXAM = { exam_id: "ex1", title: "Итоговая работа по алгебре", status: "active", group_name: "Алгебра 9-А", time_remaining_seconds: 1800, delivery_mode: "online" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, what, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await check()) return; await sleep(50); } assert.fail(`not reached: ${what}`); };
const asks = (calls) => calls.filter((c) => c.path === "/exams/live-summary").length;
const takeTick = () => {
  window.__t = [];
  const setInt = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...rest) => { if (ms === 15000) { window.__t.push(fn); return -1; } return setInt(fn, ms, ...rest); };
};
const tickNow = (page) => page.evaluate(() => { const f = window.__t.at(-1); if (f) f(); });
const backToTab = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
const denied = () => ({ status: 403, json: { detail: SENTENCE } });
const LINE = "Нет доступа к экзаменам";
/** The refusal has been answered and drawn: home - its quiet line; schedule - nothing (the ask is made once, the screen is ready). */
const refusalShown = async (page, name, calls) => {
  if (name === "dashboard") await page.waitForSelector(`[data-testid="dashboard-exams-denied"]`);
  else await until(() => asks(calls) === 1, "the schedule asked once");
  await sleep(300);
};

const SCREENS = {
  schedule: {
    entry: (page) => page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" })),
    ready: "text=Посещаемость сегодня",
    server: (live) => (r) => {
      if (r.path === "/auth/org/groups") return { json: world.groups };
      if (r.path === "/auth/org/schedule") return { json: [] };
      if (r.path === "/auth/org/schedule/occurrences") return { json: [] };
      if (r.path === "/auth/org/attendance/open-actions") return { json: [] };
      if (r.path === "/exams/live-summary") return live(r);
      return null;
    },
    skeletons: ['[data-testid="live-exam-loading"]'],
    area: "body",
  },
  dashboard: {
    entry: (page) => page.evaluate(() => window.mount("dashboard")),
    ready: "text=Расписание на сегодня",
    server: (live) => (r) => {
      if (/\/teacher\/dashboard\/summary$/.test(r.path)) return { json: world };
      if (r.path === "/exams/live-summary") return live(r);
      return null;
    },
    skeletons: ['[data-testid="dashboard-exams-loading"]', '[data-testid="live-exam-loading"]'],
    area: '[data-testid="dashboard-exams"]',
  },
};
async function open(name, live, width = 1280) {
  const s = SCREENS[name];
  const run = await openPage(ctx.browser, "lesson-tails.entry.tsx", s.server(live), { width, height: width === 375 ? 800 : 900, today: DAY, initScript: takeTick });
  await s.entry(run.page);
  await run.page.waitForSelector(s.ready);
  return run;
}
const skeletons = async (page, name) => { let n = 0; for (const sel of SCREENS[name].skeletons) n += await page.locator(sel).count(); return n; };

for (const name of Object.keys(SCREENS)) {
  for (const width of [1280, 375]) {
    test(`${name} (${width}) 403 before the first answer: ${name === "dashboard" ? "one quiet line, no server sentence" : "nothing at all"}, no skeleton, no «Повторяем…», no «Повторить»`, LIMIT, async () => {
      const { page, calls } = await open(name, denied, width);
      await refusalShown(page, name, calls);
      assert.equal(await skeletons(page, name), 0, "the skeleton «Загружаем экзамены…» is gone");
      const body = plain(await page.locator("body").innerText());
      assert.ok(!body.includes(SENTENCE), "the sentence of the server is never shown to a person");
      assert.ok(!/Повторяем…/.test(body), "nothing is repeated, so nothing says «Повторяем…»");
      assert.ok(!/Загружаем экзамены…/.test(body));
      assert.equal(await page.getByRole("button", { name: /повторить/i }).count(), 0, "no retry button");
      if (name === "dashboard") {
        const line = page.locator('[data-testid="dashboard-exams-denied"]');
        assert.equal(plain(await line.textContent()), LINE);
        assert.equal(await line.getAttribute("role"), "status");
        assert.ok(/text-slate-500/.test(await line.getAttribute("class")), "a muted tone, not a banner");
        assert.equal(await page.locator('[data-testid="dashboard-exams"] [role="alert"]').count(), 0, "not an alert, not yellow, not red");
      } else {
        assert.ok(!body.includes(LINE), "the schedule says nothing to a person without the right");
        assert.equal(await page.locator('[role="alert"]').count(), 0, "no banner on the schedule");
      }
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual([probe.bad.filter((l) => !/next-action-card|truncate/.test(l)), probe.scroll > 0], [[], false], `nothing leaves its box at ${width}`);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/denied_${name}_${width}.png`, fullPage: true });
      await page.close();
    });
  }

  test(`${name}: after the 403 the 15 s tick asks nothing; the tab coming back asks again and a good answer clears the sentence`, LIMIT, async () => {
    let ok = false;
    const { page, calls } = await open(name, () => (ok ? { json: [EXAM] } : denied()));
    await refusalShown(page, name, calls);
    await until(() => asks(calls) === 1, "one ask");
    await tickNow(page); await tickNow(page);
    await sleep(400);
    assert.equal(asks(calls), 1, "the poll is stopped, not retried every tick");
    ok = true;
    await backToTab(page);
    await until(() => asks(calls) === 2, "the tab coming back asks once more");
    await page.waitForSelector("text=Итоговая работа по алгебре");
    assert.equal(await page.locator(`text=${LINE}`).count(), 0, "a good answer clears the quiet line");
    await until(async () => { if (asks(calls) < 3) await tickNow(page); return asks(calls) >= 3; }, "after a good answer the poll is the usual one again");
    await page.close();
  });

  test(`${name}: after the 403 the tab comes back and the server is busy (not 403): the quiet line «Нет доступа к экзаменам» goes, the one «Повторяем…» banner stays alone`, LIMIT, async () => {
    let busy = false;
    const { page, calls } = await open(name, () => (busy ? { status: 500, json: { detail: "Сервер занят, попробуйте позже." } } : denied()));
    await refusalShown(page, name, calls);
    busy = true;
    await backToTab(page);
    await page.waitForSelector("text=Не удалось загрузить экзамены. Повторяем…");        // the usual state of a first load that fails for another reason: the refusal is over
    assert.equal(await page.locator(`text=${LINE}`).count(), 0, "the refusal does not stand over the banner of a busy server");
    assert.equal(await page.locator('text=Сервер занят').count(), 0, "the text of the server is not shown");
    assert.equal(await page.getByRole("button", { name: /повторить/i }).count(), 0, "no retry button");
    await page.close();
  });

  test(`${name}: a 403 AFTER the first good answer is the old behaviour (the poll goes on, the skeleton does not come back)`, LIMIT, async () => {
    let n = 0;
    const { page, calls } = await open(name, () => (++n === 1 ? { json: [EXAM] } : denied()));
    await page.waitForSelector("text=Итоговая работа по алгебре");
    await tickNow(page);
    await until(() => asks(calls) === 2, "the second ask");
    // a tick that comes while the answer of the second ask is still on its way asks nothing (one ask at a time): the tick is given until the next ask is made - «the poll goes on»
    await until(async () => { if (asks(calls) < 3) await tickNow(page); return asks(calls) >= 3; }, "the poll is not stopped after a first success");
    assert.equal(await skeletons(page, name), 0, "the skeleton does not come back after a first answer");
    await page.close();
  });
}
