// READY-1 (ALGO-74), part Ф: a busy server is waited for, not shown as an error.
//   Ф1  the student's entry into a diagnostic (the code, «Да, это я», the session) - lib/busy-retry.ts, ENTRY_RETRY;
//   Ф2  the print of an exam and the preview of a draft - PRINT_RETRY, «Готовится…», 180 s by the clock.
// The pages are the REAL ones in headless Chromium, the server is the test (`route`).  The world runs 50 times faster (FAST: timers, Date.now and AbortSignal.timeout share one
// factor), so the 30 s and 180 s windows and the pauses of 1..10 s are measured on the page's own clock without real minutes (LESSONS 212, 247).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const ts = require("typescript");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");

const root = path.join(__dirname, "..");
const SHOTS = process.env.R1_SHOTS || "";   // a folder: the states are photographed there (1280 and 375)

// ───────────── the rule itself (node, no browser) ─────────────
require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const retry = require(path.join(root, "src/lib/busy-retry.ts"));
const { ENTRY_RETRY, PRINT_RETRY, GiveUp, busyDelayMs, isBusyRefusal, retryWithin, LONG_RETRY_AFTER_S } = retry;
const refusal = (status, retryAfter) => Object.assign(new Error("x"), { status, retryAfter });
const clock = () => { const state = { now: 1_000_000, slept: [] }; return { state, now: () => state.now, sleep: async (ms) => { state.slept.push(ms); state.now += ms; } }; };

test("что повторяется: нет ответа, 429 и 503 с коротким Retry-After или без него; длинный Retry-After и всё прочее — нет", () => {
  for (const e of [refusal(0), refusal(429, 2), refusal(503), refusal(503, 2), refusal(503, 10), refusal(429, undefined)]) assert.equal(isBusyRefusal(e), true, JSON.stringify(e));
  for (const e of [refusal(429, 11), refusal(503, 60), refusal(429, 3600), refusal(400), refusal(401), refusal(403), refusal(404), refusal(410), refusal(500), refusal(502), refusal(504), new Error("plain"), null, undefined]) assert.equal(isBusyRefusal(e), false, JSON.stringify(e));
  assert.equal(LONG_RETRY_AFTER_S, 10);
});

test("пауза: Retry-After в пределах входа 1–4 с и печати 3–10 с, без заголовка — 2 и 5 с; разброс 0,5–1,5 всегда", () => {
  const at = (policy, retryAfter, random) => busyDelayMs(refusal(503, retryAfter), policy, () => random);
  // the middle of the spread is the base itself, the ends are -50 % and +50 %
  assert.equal(at(ENTRY_RETRY, 2, 0.5), 2000);
  assert.equal(at(ENTRY_RETRY, 2, 0), 1000);
  assert.equal(at(ENTRY_RETRY, 2, 1), 3000);
  assert.equal(at(ENTRY_RETRY, undefined, 0.5), 2000, "old nginx: no header - 1..3 s");
  assert.equal(at(ENTRY_RETRY, 0.2, 0.5), 1000, "kept at 1 s");
  assert.equal(at(ENTRY_RETRY, 9, 0.5), 4000, "kept at 4 s");
  assert.equal(at(PRINT_RETRY, 5, 0.5), 5000);
  assert.equal(at(PRINT_RETRY, 1, 0.5), 3000, "kept at 3 s");
  assert.equal(at(PRINT_RETRY, 10, 0.5), 10000);
  assert.equal(at(PRINT_RETRY, undefined, 0.5), 5000);
  // never the same pause for everyone: 200 students with Retry-After 2 spread over 1..3 s
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) { const ms = busyDelayMs(refusal(429, 2), ENTRY_RETRY); assert.ok(ms >= 1000 && ms <= 3000, String(ms)); seen.add(ms); }
  assert.ok(seen.size > 100, `a spread, not one wave (${seen.size} different pauses)`);
});

test("429, 429, потом 200 — одна и та же работа повторена дважды, пауз две; результат отдан", async () => {
  const world = clock();
  const answers = [refusal(429, 2), refusal(429, 2), "ok"];
  const waits = [];
  const out = await retryWithin(async (n) => { const a = answers.shift(); if (a instanceof Error) throw a; return `${a}:${n}`; }, ENTRY_RETRY, { ...world, random: () => 0.5, onWait: (e, ms) => waits.push(ms) });
  assert.equal(out, "ok:3");
  assert.deepEqual(world.state.slept, [2000, 2000]);
  assert.deepEqual(waits, [2000, 2000], "the screen is told before each pause");
});

test("число попыток входа — не больше 6; последняя ошибка отдана как есть", async () => {
  const world = clock();
  let calls = 0;
  const last = refusal(503, 2);
  await assert.rejects(retryWithin(async () => { calls += 1; throw last; }, ENTRY_RETRY, { ...world, random: () => 0 }), (e) => e === last);
  assert.equal(calls, 6);
  assert.equal(world.state.slept.length, 5);
});

test("окно шага 30 с важнее числа попыток: пауза, которая закончилась бы за окном, не берётся", async () => {
  const world = clock();
  let calls = 0;
  await assert.rejects(retryWithin(async () => { calls += 1; world.state.now += 12_000; throw refusal(503, 4); }, ENTRY_RETRY, { ...world, random: () => 0.5 }));
  // 12 s + 4 s pause + 12 s = 28 s; the next pause 4 s would end at 32 s > 30 s
  assert.equal(calls, 2);
  assert.ok(world.state.now - 1_000_000 <= 30_000);
});

test("Retry-After больше 10 с — без повторов; не-«занято» (400, 403) — без повторов", async () => {
  for (const e of [refusal(429, 60), refusal(503, 11), refusal(400), refusal(403)]) {
    const world = clock();
    let calls = 0;
    await assert.rejects(retryWithin(async () => { calls += 1; throw e; }, ENTRY_RETRY, world));
    assert.equal(calls, 1);
    assert.deepEqual(world.state.slept, []);
  }
});

test("GiveUp: запрос-бюджет шага исчерпан — отдана ошибка из GiveUp, без пауз; экран покинут (shouldStop) — тоже стоп", async () => {
  const world = clock();
  const real = refusal(503);
  await assert.rejects(retryWithin(async () => { throw new GiveUp(real); }, ENTRY_RETRY, world), (e) => e === real);
  assert.deepEqual(world.state.slept, []);
  let calls = 0;
  await assert.rejects(retryWithin(async () => { calls += 1; throw refusal(503); }, ENTRY_RETRY, { ...world, shouldStop: () => calls >= 2 }));
  assert.equal(calls, 2);
});

test("печать: окно 180 с по времени, а не по числу запросов; счёт попыток не ограничен", async () => {
  const world = clock();
  let calls = 0;
  await assert.rejects(retryWithin(async () => { calls += 1; throw refusal(503, 5); }, PRINT_RETRY, { ...world, random: () => 0.5 }));
  assert.equal(PRINT_RETRY.windowMs, 180_000);
  assert.equal(calls, 36, "5 s pauses: the 36th pause would end exactly at the window");
  assert.ok(world.state.now - 1_000_000 < 180_000);
});

test("одно правило, одна копия: помощник один; api() не повторяет внутри шага (noRepeat), печать не идёт через fetchExamStaff", () => {
  const api = fs.readFileSync(path.join(root, "src/lib/api.ts"), "utf8");
  const page = fs.readFileSync(path.join(root, "src/app/d/[code]/page.tsx"), "utf8");
  assert.match(api, /getInfo: \(code: string, signal\?: AbortSignal\) =>\s*api<any>\(`\/auth\/diagnostic\/\$\{encodePathId\(code\)\}`, \{ noAuth: true, signal, noRepeat: true \}\)/);
  assert.match(api, /response\.status === 503 && !noRepeat && repeats < AUTH_READ_REPEATS/);
  const printFns = api.slice(api.indexOf("async function downloadExamPrintPdf"), api.indexOf("/** Fetch wrapper for diagnostic-service"));
  assert.ok(!/fetchExamStaff/.test(printFns), "print does not nest the staff repeats");
  assert.equal((printFns.match(/fetchPrintPdf\(/g) || []).length, 2, "the download and the preview wait through ONE function");
  assert.ok(/retryWithin\(/.test(page) && /ENTRY_RETRY/.test(page));
  // the open answer of a code lost `id` and `org_id` (contract 1): the screen reads neither
  assert.ok(!/inviteInfo\??\.(id|org_id)\b/.test(page) && !/info\??\.(id|org_id)\b/.test(page));
  assert.ok(/inviteInfo\?\.student_id/.test(page), "student_id stays");
});

// ───────────── the pages (headless Chromium) ─────────────
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "ignore" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const K = 50;
/** The world of the page runs K times faster: pauses, the clock of the windows and the abort limits keep their proportions. */
const FAST = (k, scaleLimits = true) => {
  const setT = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...rest) => setT(fn, ms >= 100 ? ms / k : ms, ...rest);
  const t0 = performance.now(), d0 = Date.now();
  Date.now = () => d0 + (performance.now() - t0) * k;
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  AbortSignal.timeout = (ms) => timeout(scaleLimits && ms >= 1000 ? ms / k : ms);
};
const fastInit = `(${FAST.toString()})(${K})`;
// the same world, but the abort limit of a check keeps its real length: a test that holds an answer for the time of a photograph
const fastInitHeld = `(${FAST.toString()})(${K}, false)`;
/** `FAST` plus a lost answer: the first request whose address contains `part` never reaches the server (a phone that lost the network). */
const dropFirst = (part) => `${fastInit};(() => { const real = window.fetch.bind(window); let dropped = false; window.fetch = (url, init) => { if (!dropped && String(url).includes(${JSON.stringify(part)})) { dropped = true; return Promise.reject(new TypeError("Failed to fetch")); } return real(url, init); }; })()`;
const WAIT = { timeout: 15000, polling: 50 };
const SHOWN = (text) => {
  const holders = [...document.querySelectorAll("body *")].filter((node) => node.textContent.includes(text));
  const el = holders.find((node) => !holders.some((other) => other !== node && node.contains(other)));
  if (!el) return false;
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0;
};
const BUSY = "Много входов одновременно — подождите несколько секунд";
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); } };
const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const INVITE = { student_id: "s1", student_first_name: "Мухаммадюсуф", student_last_name: "Абдурахмонов", class_level: 7, org_name: "Центр «Алго»" };
const TASK = (id, text, answered) => ({ task_id: id, question_text: text, question_latex: null, question_image_url: null, answer_type: "multiple_choice", answer_options: ["11", "12", "13"], items_answered: answered, items_max: 10 });
const RESOLVED = { session_id: "S1", status: "active", items_answered: 0, total_time_ms: 0, current_task: TASK("t1", "Вычислите 7+5", 0) };
const refused = (status, retryAfter) => ({ status, headers: retryAfter === undefined ? {} : { "Retry-After": String(retryAfter) }, json: { detail: status === 429 ? "Слишком много запросов. Повторите позже." : "Сервис временно недоступен. Повторите попытку." } });
const count = (calls, method, p) => calls.filter((c) => c.method === method && c.path === p).length;
const mountDiag = (code) => (page) => page.evaluate((c) => window.mountDiag(c), code);

/** An answer function built from a script: `steps[path]` is a list of answers given one by one; the last one repeats. */
const scripted = (steps) => {
  const seen = {};
  return (request) => {
    const key = `${request.method} ${request.path}`;
    const list = steps[key];
    if (!list) return null;
    const i = seen[key] = (seen[key] ?? -1) + 1;
    const step = list[Math.min(i, list.length - 1)];
    return typeof step === "function" ? step(i) : step;
  };
};

// ──────────────── Ф1: the entry of a student ────────────────

test("Ф1: 429 ×2, потом 200 — ученик дошёл до «Да, это я» без красной ошибки; текст ожидания был виден; запросов шага не больше 6", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C1": [refused(429, 2), refused(429, 2), () => held.then(() => ({ json: { ...INVITE, status: "pending" } }))],
  }), { width: 375, height: 800, initScript: fastInitHeld });
  await mountDiag("C1")(page);
  // the third answer is held by the test: the page is between two tries and shows the calm text
  await page.waitForFunction(SHOWN, BUSY, WAIT);
  assert.equal(await page.locator(".bg-red-50, [role=alert]").count(), 0, "no red error while it waits");
  assert.equal(await page.locator('[data-testid="entry-busy-wait"]').getAttribute("role"), "status");
  await shot(page, "entry-wait-375");
  release();
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  assert.equal(await page.locator('[data-testid="entry-busy-wait"]').count(), 0, "the text is gone with the wait");
  assert.equal(await page.locator(".bg-red-50").count(), 0);
  assert.equal(count(calls, "GET", "/auth/diagnostic/C1"), 3);
  assert.ok(count(calls, "GET", "/auth/diagnostic/C1") <= 6);
  await page.close();
});

test("Ф1: то же на 1280 — текст ожидания виден (снимок)", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C1W": [refused(429, 2), () => held.then(() => ({ json: { ...INVITE, status: "pending" } }))],
  }), { width: 1280, height: 800, initScript: fastInitHeld });
  await mountDiag("C1W")(page);
  await page.waitForFunction(SHOWN, BUSY, WAIT);
  await shot(page, "entry-wait-1280");
  release();
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await page.close();
});

test("Ф1: «Да, это я» при занятом сервере — текст ожидания над кнопкой, кнопка в загрузке, потом экран приветствия", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C1B": [{ json: { ...INVITE, status: "pending" } }, { json: { ...INVITE, status: "pending" } }],
    "POST /auth/diagnostic/C1B/confirm": [refused(503), () => held.then(() => ({ json: { status: "confirmed" } }))],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C1B")(page);
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await page.getByRole("button", { name: /Да, это я/ }).click();
  await page.waitForFunction(SHOWN, BUSY, WAIT);
  assert.equal(await page.getByRole("button", { name: /Да, это я/ }).getAttribute("aria-busy"), "true");
  assert.equal(await page.locator(".bg-red-50").count(), 0);
  await shot(page, "confirm-wait-375");
  release();
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  // after the first refusal the page asked the code BEFORE the second confirm (the first answer may have been lost)
  const order = calls.filter((c) => c.path.startsWith("/auth/diagnostic/C1B")).map((c) => `${c.method} ${c.path.endsWith("/confirm") ? "confirm" : "code"}`);
  assert.deepEqual(order, ["GET code", "POST confirm", "GET code", "POST confirm"]);
  await page.close();
});

test("Ф1: длинное имя ученика — текст ожидания и кнопка в одну колонку, без горизонтальной прокрутки на 375 и 1280", { timeout: 60000 }, async () => {
  for (const width of [375, 1280]) {
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const LONG = { ...INVITE, student_first_name: "Мухаммадюсуфхонов-Абдурахмоналиев", student_last_name: "Нурмухаммедов-Саидакбарходжаев", org_name: "Образовательный центр дополнительного математического образования «Алго»" };
    const { page } = await openPage(browser, "diag-page.entry.tsx", scripted({
      "GET /auth/diagnostic/CL": [{ json: { ...LONG, status: "pending" } }],
      "POST /auth/diagnostic/CL/confirm": [refused(503), () => held.then(() => ({ json: { status: "confirmed" } }))],
    }), { width, height: 800, initScript: fastInit });
    await mountDiag("CL")(page);
    await page.waitForFunction(SHOWN, "Да, это я", WAIT);
    await page.getByRole("button", { name: /Да, это я/ }).click();
    await page.waitForFunction(SHOWN, BUSY, WAIT);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, `${width}: no horizontal scroll`);
    await shot(page, `confirm-wait-long-${width}`);
    release();
    await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
    await page.close();
  }
});

test("Ф1: 503 без Retry-After (старый nginx) ×2, потом 200 — ученик проходит", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C2": [refused(503), refused(503), { json: { ...INVITE, status: "pending" } }],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C2")(page);
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  assert.equal(count(calls, "GET", "/auth/diagnostic/C2"), 3);
  await page.close();
});

test("Ф1: Retry-After 60 — без повторов, слова сервера и кнопка; ни одного лишнего запроса", { timeout: 60000 }, async () => {
  for (const status of [429, 503]) {
    const code = `C3${status}`;
    const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
      [`GET /auth/diagnostic/${code}`]: [{ status, headers: { "Retry-After": "60" }, json: { detail: "Слишком много неудачных попыток. Попробуйте через минуту." } }],
    }), { width: 375, height: 800, initScript: fastInit });
    await mountDiag(code)(page);
    await page.waitForFunction(SHOWN, "Слишком много неудачных попыток. Попробуйте через минуту.", WAIT);
    await page.waitForTimeout(300);
    assert.equal(count(calls, "GET", `/auth/diagnostic/${code}`), 1, `${status}: not repeated`);
    assert.equal(await page.locator('[data-testid="entry-busy-wait"]').count(), 0);
    await page.close();
  }
});

test("Ф1: сервер занят всё время — ровно 6 запросов шага (api() не повторяет внутри), потом прежняя ошибка с кнопкой", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C4": [refused(503, 2)],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C4")(page);
  await page.waitForFunction(SHOWN, "Повторить проверку состояния", WAIT);
  assert.equal(count(calls, "GET", "/auth/diagnostic/C4"), 6, "6, not 18");
  assert.ok(await page.getByText("Сервис временно недоступен. Повторите попытку.").count() >= 1, "the server's own words stay");
  assert.equal(await page.locator('[data-testid="entry-busy-wait"]').count(), 0, "the wait text is gone");
  await shot(page, "entry-error-375");
  // the button asks again: a new step, a new budget
  await page.getByRole("button", { name: /Повторить проверку состояния/ }).click();
  await page.waitForFunction(SHOWN, BUSY, WAIT);
  await page.close();
});

test("Ф1: предел шага 30 с исчерпан запросами, которые идут долго — прежняя ошибка с кнопкой, запросов меньше 6", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", async (request) => {
    if (request.path !== "/auth/diagnostic/C5") return null;
    await sleepReal(400);   // 400 ms of the test = 20 s of the page
    return refused(503, 4);
  }, { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C5")(page);
  await page.waitForFunction(SHOWN, "Повторить проверку состояния", { timeout: 20000, polling: 50 });
  const n = count(calls, "GET", "/auth/diagnostic/C5");
  assert.ok(n >= 1 && n <= 2, `within 30 s only ${n} tries fit`);
  await page.close();
});

test("Ф1: подтверждение ушло, ответ потерян (обрыв) — сначала просмотр кода: «confirmed» — дальше, второго подтверждения нет", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", (() => {
    let confirmed = false;
    return (request) => {
      if (request.path === "/auth/diagnostic/C6/confirm") { confirmed = true; return { json: { status: "confirmed" } }; }
      if (request.path === "/auth/diagnostic/C6") return { json: { ...INVITE, status: confirmed ? "confirmed" : "pending" } };
      return null;
    };
  })(), {
    width: 375, height: 800,
    // the server did the confirmation, the answer never came: the answer is dropped AFTER the request left
    initScript: `${fastInit};(() => { const real = window.fetch.bind(window); let first = true; window.fetch = async (url, init) => { const response = await real(url, init); if (first && String(url).endsWith("/confirm")) { first = false; throw new TypeError("Failed to fetch"); } return response; }; })()`,
  });
  await mountDiag("C6")(page);
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await page.getByRole("button", { name: /Да, это я/ }).click();
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  assert.equal(count(calls, "POST", "/auth/diagnostic/C6/confirm"), 1, "one confirm in all");
  assert.equal(count(calls, "GET", "/auth/diagnostic/C6"), 2, "the code was asked before going on");
  await page.close();
});

test("Ф1: обрыв подтверждения, код всё ещё «pending» — подтверждение повторено один раз; сессия уже начата — путь resolveSession", { timeout: 60000 }, async () => {
  const one = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C7": [{ json: { ...INVITE, status: "pending" } }],
    "POST /auth/diagnostic/C7/confirm": [{ json: { status: "confirmed" } }],
  }), { width: 375, height: 800, initScript: dropFirst("/confirm") });
  await mountDiag("C7")(one.page);
  await one.page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await one.page.getByRole("button", { name: /Да, это я/ }).click();
  await one.page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  assert.equal(count(one.calls, "POST", "/auth/diagnostic/C7/confirm"), 1, "the dropped one never reached the server; the repeat did");
  await one.page.close();

  // the code now says the attempt is already running: no second confirm, the page goes the way of «open the link again»
  const two = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C8": [{ json: { ...INVITE, status: "pending" } }, { json: { ...INVITE, status: "in_progress" } }, { json: { ...INVITE, status: "in_progress" } }],
    "POST /auth/diagnostic/C8/confirm": [refused(503)],
    "GET /diagnostic/sessions/by-invite": [{ json: RESOLVED }],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C8")(two.page);
  await two.page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await two.page.getByRole("button", { name: /Да, это я/ }).click();
  await two.page.waitForFunction(SHOWN, "Вычислите 7+5", WAIT);
  assert.equal(count(two.calls, "POST", "/auth/diagnostic/C8/confirm"), 1, "no second confirm");
  assert.equal(count(two.calls, "GET", "/diagnostic/sessions/by-invite"), 1, "the running attempt is picked up");
  await two.page.close();
});

test("Ф1: createSession — 429, потом 200: вопрос на экране; запросов createSession 2", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C9": [{ json: { ...INVITE, status: "confirmed" } }],
    "GET /diagnostic/sessions/by-invite": [{ status: 404, json: { detail: { code: "SESSION_NOT_FOUND", message: "Попытка не найдена." } } }],
    "POST /diagnostic/sessions": [refused(429, 2), { json: { session_id: "S9", first_task: TASK("t9", "Вычислите 9+9", 0) } }],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C9")(page);
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  await page.getByRole("button", { name: /Начать диагностику/ }).click();
  await page.waitForFunction(SHOWN, "Вычислите 9+9", WAIT);
  assert.equal(count(calls, "POST", "/diagnostic/sessions"), 2);
  assert.equal(calls.find((c) => c.method === "POST" && c.path === "/diagnostic/sessions").body.student_id, "s1", "student_id comes from the open answer");
  await page.close();
});

test("Ф1: createSession — ответ потерян, повтор получает «уже начата» — экран идёт путём resolveSession и продолжает", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C10": [{ json: { ...INVITE, status: "confirmed" } }, { json: { ...INVITE, status: "confirmed" } }],
    "GET /diagnostic/sessions/by-invite": [{ status: 404, json: { detail: { code: "SESSION_NOT_FOUND", message: "Попытка не найдена." } } }, { json: RESOLVED }],
    "POST /diagnostic/sessions": [{ status: 400, json: { detail: { code: "SESSION_ALREADY_STARTED", message: "Диагностика уже начата." } } }],
  }), { width: 375, height: 800, initScript: dropFirst("/diagnostic/sessions") });
  await mountDiag("C10")(page);
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  await page.getByRole("button", { name: /Начать диагностику/ }).click();
  await page.waitForFunction(SHOWN, "Вычислите 7+5", WAIT);
  assert.equal(count(calls, "POST", "/diagnostic/sessions"), 1, "the dropped one never arrived, the repeat was told «already started»");
  await page.close();
});

test("Ф1: resolveSession — 503 ×2, потом 200: экран продолжения; запросов шага 3", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C11": [{ json: { ...INVITE, status: "confirmed" } }],
    "GET /diagnostic/sessions/by-invite": [refused(503), refused(429, 2), { json: RESOLVED }],
  }), { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C11")(page);
  await page.waitForFunction(SHOWN, "Продолжить с вопроса 1", WAIT);
  assert.equal(count(calls, "GET", "/diagnostic/sessions/by-invite"), 3);
  assert.equal(count(calls, "GET", "/auth/diagnostic/C11"), 1, "the code is not asked again");
  await page.close();
});

test("Ф1: предел проверки 30 с (было 20): запрос, который не отвечает, кончается ошибкой с кнопкой не раньше и не позже предела", { timeout: 60000 }, async () => {
  const { page } = await openPage(browser, "diag-page.entry.tsx", (request) => (request.path === "/auth/diagnostic/C12" ? new Promise(() => {}) : null), { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => { window.__limits = []; const t = AbortSignal.timeout; AbortSignal.timeout = (ms) => { window.__limits.push(ms); return t(ms); }; });
  await mountDiag("C12")(page);
  await page.waitForFunction(SHOWN, "Не удалось открыть диагностику. Проверьте связь и повторите.", WAIT);
  assert.deepEqual(await page.evaluate(() => window.__limits), [30000], "the one limit of the check is 30 s");
  await page.close();
});

/** Records every AbortSignal.timeout limit the page asks for (the limits of requests are told apart from the pauses). */
const recordLimits = (page) => page.evaluate(() => { window.__limits = []; const t = AbortSignal.timeout; AbortSignal.timeout = (ms) => { window.__limits.push(ms); return t(ms); }; });
const HANG = () => new Promise(() => {});
/** Wraps an answer function and writes down WHEN (real ms) each request arrived: the time of the page's world is real ms times K - measured between two requests, not around a click. */
const stamped = (inner) => { const marks = []; return { marks, answer: (r) => { marks.push({ key: `${r.method} ${r.path}`, at: Date.now() }); return inner(r); }, gapsOf: (key) => { const at = marks.filter((m) => m.key === key).map((m) => m.at); return at.slice(1).map((v, i) => (v - at[i]) * K); } }; };

test("Ф1: «Да, это я» — первый confirm не отвечает: через 15 с часов страницы обрыв, сначала просмотр кода (pending), потом ОДИН повтор confirm; дальше «Начать диагностику»", { timeout: 60000 }, async () => {
  const stamp = stamped(scripted({
    "GET /auth/diagnostic/C20": [{ json: { ...INVITE, status: "pending" } }],
    "POST /auth/diagnostic/C20/confirm": [HANG, { json: { status: "confirmed" } }],
  }));
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", stamp.answer, { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C20")(page);
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await recordLimits(page);
  await page.getByRole("button", { name: /Да, это я/ }).click();
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  const [took] = stamp.gapsOf("POST /auth/diagnostic/C20/confirm");
  assert.ok(took >= 14_000 && took <= 30_000, `the hung confirm was cut after ${Math.round(took / 1000)} s of the page's clock (15 plus a look at the code)`);
  const limits = await page.evaluate(() => window.__limits);
  assert.equal(limits[0], 15000, "the limit of ONE request is 15 s, not the 30 s of the step");
  assert.equal(count(calls, "POST", "/auth/diagnostic/C20/confirm"), 2, "the hung one and one repeat");
  assert.equal(count(calls, "GET", "/auth/diagnostic/C20"), 2, "the code was asked BEFORE the repeat (whether the first went through is unknown)");
  await page.close();
});

test("Ф1: «Да, это я» — confirm не отвечает никогда: ошибка со словами о связи и свободная кнопка в пределах шага 30 с; запросов не больше 6", { timeout: 60000 }, async () => {
  const stamp = stamped(scripted({
    "GET /auth/diagnostic/C21": [{ json: { ...INVITE, status: "pending" } }],
    "POST /auth/diagnostic/C21/confirm": [HANG],
  }));
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", stamp.answer, { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C21")(page);
  await page.waitForFunction(SHOWN, "Да, это я", WAIT);
  await page.getByRole("button", { name: /Да, это я/ }).click();
  await page.waitForFunction(SHOWN, "Не удалось подключиться к сервису", WAIT);
  const first = stamp.marks.find((m) => m.key === "POST /auth/diagnostic/C21/confirm").at;
  const took = (Date.now() - first) * K;
  assert.ok(took >= 14_000 && took <= 38_000, `the button was held ${Math.round(took / 1000)} s of the page's clock: not longer than the 30 s of the step (+ slack)`);
  assert.equal(await page.getByRole("button", { name: /Да, это я/ }).isDisabled(), false, "the button is free");
  assert.ok(count(calls, "POST", "/auth/diagnostic/C21/confirm") + count(calls, "GET", "/auth/diagnostic/C21") <= 7, "6 of the step + the first look at the code");
  await page.close();
});

test("Ф1: createSession не отвечает — через 15 с повтор по правилу «неизвестно, прошло ли»: вопрос на экране; запросов createSession 2", { timeout: 60000 }, async () => {
  const stamp = stamped(scripted({
    "GET /auth/diagnostic/C22": [{ json: { ...INVITE, status: "confirmed" } }],
    "GET /diagnostic/sessions/by-invite": [{ status: 404, json: { detail: { code: "SESSION_NOT_FOUND", message: "Попытка не найдена." } } }],
    "POST /diagnostic/sessions": [HANG, { json: { session_id: "S22", first_task: TASK("t22", "Вычислите 22+22", 0) } }],
  }));
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", stamp.answer, { width: 375, height: 800, initScript: fastInit });
  await mountDiag("C22")(page);
  await page.waitForFunction(SHOWN, "Начать диагностику", WAIT);
  await recordLimits(page);
  await page.getByRole("button", { name: /Начать диагностику/ }).click();
  await page.waitForFunction(SHOWN, "Вычислите 22+22", WAIT);
  const [took] = stamp.gapsOf("POST /diagnostic/sessions");
  assert.ok(took >= 14_000 && took <= 30_000, `${Math.round(took / 1000)} s of the page's clock between the two requests`);
  assert.equal((await page.evaluate(() => window.__limits))[0], 15000);
  assert.equal(count(calls, "POST", "/diagnostic/sessions"), 2);
  await page.close();
});

test("Ф1: resolveSession не отвечает — через 15 с повтор в окне проверки: экран продолжения; запросов шага 2, лимиты 30 с (проверка) и 15 с (запрос)", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "diag-page.entry.tsx", scripted({
    "GET /auth/diagnostic/C23": [{ json: { ...INVITE, status: "confirmed" } }],
    "GET /diagnostic/sessions/by-invite": [HANG, { json: RESOLVED }],
  }), { width: 375, height: 800, initScript: fastInit });
  await recordLimits(page);
  await mountDiag("C23")(page);
  await page.waitForFunction(SHOWN, "Продолжить с вопроса 1", WAIT);
  assert.equal(count(calls, "GET", "/diagnostic/sessions/by-invite"), 2);
  const limits = await page.evaluate(() => window.__limits);
  assert.ok(limits.includes(30000) && limits.includes(15000), `limits asked: ${limits}`);
  await page.close();
});

// ──────────────── Ф2: print and preview ────────────────

const DRAFT = { exam_id: "E1", title: "Алгебра 7", status: "print_ready", total_time_minutes: 40, variants_count: 1, tasks_per_variant: 5, settings: {}, delivery_mode: "print", print_package: { version: 1, status: "ready" }, skills_covered: [], created_at: "2026-12-01T00:00:00Z", variants: [] };
const PDRAFT = { ...DRAFT, status: "draft", print_package: null, settings: { print_layout: { schema_version: 1, answer_sheet_enabled: true, variants: {} } }, variants: [{ variant_id: "V1", variant_number: 1, total_points: 5, tasks: [] }] };
const PDF_PATH = "/exams/E1/print-package/student/1.pdf";
const KEY_PATH = "/exams/E1/print-package/teacher-key/1.pdf";
const PREVIEW_PATH = "/exams/E1/print-preview/student/1.pdf";
const SERVER_BUSY = "Сейчас формируются другие отчёты и печатные файлы. Повторите через минуту.";
const printBusy = () => ({ status: 503, headers: { "Retry-After": "5" }, json: { detail: SERVER_BUSY } });
const pdfCalls = (calls, p) => calls.filter((c) => c.path === p).length;

test("Ф2: «Скачать бланк PDF» — «Готовится…», не нажимается, второе нажатие не шлёт запрос; файл получен, кнопка вернулась", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [() => held.then(() => ({ json: { pdf: true } }))],
  }), { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  const button = page.getByRole("button", { name: /Скачать бланк PDF/ });
  const download = page.waitForEvent("download", { timeout: 15000 });
  await button.click();
  await page.waitForFunction(SHOWN, "Готовится…", WAIT);
  const preparing = page.getByRole("button", { name: /Готовится…/ });
  assert.equal(await preparing.getAttribute("aria-busy"), "true");
  assert.equal(await preparing.isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: /Ключ преподавателя/ }).isDisabled(), true, "the other file waits its turn");
  await shot(page, "print-preparing-375");
  // two more presses in the same moment: nothing leaves
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Готовится…")); b.click(); b.click(); });
  await page.waitForTimeout(200);
  assert.equal(pdfCalls(calls, PDF_PATH), 1, "one request, the presses did nothing");
  release();
  assert.ok((await download).suggestedFilename().endsWith(".pdf"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  assert.equal(await page.getByRole("button", { name: /Скачать бланк PDF/ }).isDisabled(), false);
  assert.equal(await page.getByRole("button", { name: /Ключ преподавателя/ }).isDisabled(), false);
  await page.close();
});

test("Ф2: то же на 1280 — кнопка «Готовится…» (снимок)", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${KEY_PATH}`]: [() => held.then(() => ({ json: {} }))],
  }), { width: 1280, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Ключ преподавателя", WAIT);
  const download = page.waitForEvent("download", { timeout: 15000 });
  await page.getByRole("button", { name: /Ключ преподавателя/ }).click();
  await page.waitForFunction(SHOWN, "Готовится…", WAIT);
  const first = page.getByRole("button", { name: /Скачать бланк PDF/ });
  assert.equal(await first.isDisabled(), true);
  assert.equal(await first.evaluate((el) => getComputedStyle(el).boxShadow), "none", "the disabled button of the pair has no shadow: it does not read as pressable");
  await shot(page, "print-preparing-1280");
  release();
  await download;
  await page.close();
});

test("Ф2: принтер занят (503, Retry-After 5) ×3, потом 200 — файл получен без ошибки; запросов 4", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [printBusy(), printBusy(), printBusy(), { json: { pdf: true } }],
  }), { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  const download = page.waitForEvent("download", { timeout: 20000 });
  await page.getByRole("button", { name: /Скачать бланк PDF/ }).click();
  await download;
  assert.equal(pdfCalls(calls, PDF_PATH), 4, "3 refusals and the file; fetchExamStaff did not repeat them again");
  assert.equal(await page.getByText(SERVER_BUSY).count(), 0, "no error was shown");
  await page.close();
});

test("Ф2: занято дольше 180 с (часы страницы) — прежнее сообщение сервера; окно по времени, запросов не больше ~120", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [printBusy()],
  }), { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  const t0 = await page.evaluate(() => Date.now());
  await page.getByRole("button", { name: /Скачать бланк PDF/ }).click();
  await page.waitForFunction(SHOWN, SERVER_BUSY, { timeout: 25000, polling: 100 });
  const took = (await page.evaluate(() => Date.now())) - t0;
  assert.ok(took >= 150_000 && took <= 215_000, `waited ${Math.round(took / 1000)} s of the page's clock (about 180)`);
  const n = pdfCalls(calls, PDF_PATH);
  assert.ok(n >= 15 && n <= 125, `${n} requests in 180 s`);
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  assert.equal(await page.getByRole("button", { name: /Скачать бланк PDF/ }).isDisabled(), false, "the button is free again");
  await page.close();
});

test("Ф2: нет связи (ответа нет совсем) — печать не ждёт 180 с: сразу слова об отсутствии связи, кнопка свободна, второго запроса нет", { timeout: 60000 }, async () => {
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [{ json: { pdf: true } }],
  }), { width: 375, height: 800, initScript: dropFirst(PDF_PATH) });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  await page.getByRole("button", { name: /Скачать бланк PDF/ }).click();
  await page.waitForFunction(SHOWN, "Не удалось подключиться к сервису", WAIT);
  await page.waitForTimeout(300);
  assert.equal(pdfCalls(calls, PDF_PATH), 0, "the lost request is not asked again behind the person's back");
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  assert.equal(await page.getByRole("button", { name: /Скачать бланк PDF/ }).isDisabled(), false);
  await page.close();
});

const openDraft = async (steps, extra = {}) => {
  const opened = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: PDRAFT }],
    "PUT /exams/E1/print-layout": [{ json: { exam_id: "E1", layout: PDRAFT.settings.print_layout } }],
    ...steps,
  }), { width: 375, height: 800, initScript: fastInit, ...extra });
  await opened.page.evaluate(() => {
    window.__href = null; window.__closed = 0; window.__opened = 0;
    window.open = () => { window.__opened += 1; return { close() { window.__closed += 1; }, location: { set href(v) { window.__href = v; } } }; };
    window.mountDraft("E1");
  });
  await opened.page.waitForFunction(SHOWN, "Предпросмотр бланка", WAIT);
  return opened;
};

test("Ф2: предпросмотр черновика — «Готовится…», второе нажатие без запроса, 503 ×3 потом 200 — файл открыт в окне", { timeout: 60000 }, async () => {
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await openDraft({
    [`GET ${PREVIEW_PATH}`]: [printBusy(), printBusy(), printBusy(), () => held.then(() => ({ json: { pdf: true } }))],
  });
  await page.getByRole("button", { name: /Предпросмотр бланка/ }).click();
  await page.waitForFunction(SHOWN, "Готовится…", WAIT);
  const preparing = page.getByRole("button", { name: /Готовится…/ });
  assert.equal(await preparing.isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: /Ключ преподавателя/ }).isDisabled(), true);
  await page.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("Готовится…")); b.click(); b.click(); });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__opened), 1, "one window, the presses did nothing");
  // wait until the three refusals have passed, the fourth request is held
  await page.waitForFunction(() => true);
  const until = Date.now() + 15000;
  while (pdfCalls(calls, PREVIEW_PATH) < 4 && Date.now() < until) await sleepReal(50);
  assert.equal(pdfCalls(calls, PREVIEW_PATH), 4);
  assert.equal(await page.getByText(SERVER_BUSY).count(), 0, "no error while it waits");
  release();
  await page.waitForFunction(() => String(window.__href || "").startsWith("blob:"), null, WAIT);
  assert.equal(await page.evaluate(() => window.__closed), 0, "the window stays open with the file");
  await page.waitForFunction(SHOWN, "Предпросмотр бланка", WAIT);
  assert.equal(pdfCalls(calls, PREVIEW_PATH), 4);
  await page.close();
});

test("Ф2: предпросмотр — занято дольше 180 с: окно закрыто, сообщение сервера на экране, кнопки свободны", { timeout: 60000 }, async () => {
  const { page, calls } = await openDraft({ [`GET ${PREVIEW_PATH}`]: [printBusy()] });
  await page.getByRole("button", { name: /Предпросмотр бланка/ }).click();
  await page.waitForFunction(SHOWN, SERVER_BUSY, { timeout: 25000, polling: 100 });
  assert.equal(await page.evaluate(() => window.__closed), 1);
  assert.ok(pdfCalls(calls, PREVIEW_PATH) >= 15 && pdfCalls(calls, PREVIEW_PATH) <= 125);
  await page.waitForFunction(SHOWN, "Предпросмотр бланка", WAIT);
  assert.equal(await page.getByRole("button", { name: /Предпросмотр бланка/ }).isDisabled(), false);
  await page.close();
});

/** A stale service (down, or nginx in front of it) is not a busy printer: ONE request, the old error within seconds, no 180 s. */
const downCase = async (name, answer) => {
  const stamp = stamped(scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [answer],
  }));
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", stamp.answer, { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  await page.getByRole("button", { name: /Скачать бланк PDF/ }).click();
  await page.waitForFunction(SHOWN, "Не удалось сформировать печатный файл", WAIT);
  const took = Date.now() - stamp.marks.find((m) => m.key === `GET ${PDF_PATH}`).at;
  assert.ok(took < 2_500, `${name}: the error came ${took} real ms after the request (a wait of the 180 s window would be ~3600)`);
  await page.waitForTimeout(400);
  assert.equal(pdfCalls(calls, PDF_PATH), 1, `${name}: one request, no waiting`);
  assert.equal(await page.getByRole("button", { name: /Скачать бланк PDF/ }).isDisabled(), false, `${name}: the button is free`);
  await page.close();
};
test("Ф2: exam лежит — 502: ошибка за секунды, один запрос", { timeout: 60000 }, () => downCase("502", { status: 502, json: {} }));
test("Ф2: exam лежит — 504: ошибка за секунды, один запрос", { timeout: 60000 }, () => downCase("504", { status: 504, json: {} }));
test("Ф2: 503 без Retry-After и без слов сервиса (отвечает nginx): ошибка за секунды, один запрос", { timeout: 60000 }, () => downCase("bare 503", { status: 503, json: {} }));
test("Ф2: 503 без Retry-After, но со словами сервиса про формирование файлов — это «занято» самого exam: ждёт и получает файл (запросов 3)", { timeout: 60000 }, async () => {
  const body = { status: 503, json: { detail: SERVER_BUSY } };
  const { page, calls } = await openPage(browser, "ready1-front.entry.tsx", scripted({
    "GET /exams/E1/draft": [{ json: DRAFT }],
    [`GET ${PDF_PATH}`]: [body, body, { json: { pdf: true } }],
  }), { width: 375, height: 800, initScript: fastInit });
  await page.evaluate(() => window.mountHub("E1"));
  await page.waitForFunction(SHOWN, "Скачать бланк PDF", WAIT);
  const download = page.waitForEvent("download", { timeout: 20000 });
  await page.getByRole("button", { name: /Скачать бланк PDF/ }).click();
  await download;
  assert.equal(pdfCalls(calls, PDF_PATH), 3);
  await page.close();
});
test("Ф2: предпросмотр, exam лежит (502) — ошибка за секунды, один запрос; окно закрыто", { timeout: 60000 }, async () => {
  const { page, calls } = await openDraft({ [`GET ${PREVIEW_PATH}`]: [{ status: 502, json: {} }] });
  await page.getByRole("button", { name: /Предпросмотр бланка/ }).click();
  await page.waitForFunction(() => window.__closed >= 1, null, WAIT);
  await page.waitForTimeout(400);
  assert.equal(pdfCalls(calls, PREVIEW_PATH), 1);
  await page.close();
});
