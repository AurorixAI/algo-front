// A page of headless Chromium served from the origin of the API (http://localhost:8000), so a `fetch` of the project is same-origin and every request goes through `route`, where the
// test answers it and writes it down.  The script is the bundle of an entry in tests/dom/.
const path = require("node:path");
const { bundle, root } = require("./dom-bundle.cjs");
const { chromium } = require(path.join(root, "node_modules", "@playwright", "test"));

const { WORLD_TODAY, realClockOf, shiftDate } = require("./fixed-clock.cjs");   // shiftDate: the same shifted running Date as in the node process, sent to the page

const ORIGIN = "http://localhost:8000";
const cache = new Map();
const scriptOf = (entry) => { if (!cache.has(entry)) cache.set(entry, bundle(path.join(root, "tests", "dom", entry))); return cache.get(entry); };

// FAKETIME / LD_PRELOAD (a probe that moves the REAL clock of the node processes, FRONT-CLOCK) must not reach the browser: its processes would crash under the library
const browserEnv = () => { const env = { ...process.env }; delete env.LD_PRELOAD; delete env.FAKETIME; return env; };
async function launch() { return chromium.launch({ env: browserEnv() }); }

/**
 * The day of the page: pass `today` (ISO day) - the page then stands at noon of that day.  A page without `today` lives in the world day of the tests with a RUNNING shifted clock;
 * a test that needs its own day passes `today` and does not put `page.clock` over a page without it.
 *
 * `answer(request)` -> `{ status?, json?, raw? }` (`raw`: the body as it is, e.g. `"null"`, the answer of a server that has no record) for a request of the API; every request is written to `calls` as `{ method, path, query, headers, body }` (`path` without `/api/v1`).
 * `initScript` (a function or a string) is run in the page before any script of it. Anything not answered is a 404 - the test sees it in `calls`.
 */
async function openPage(browser, entry, answer = () => null, { width = 1280, height = 900, initScript = null, today = null } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  realClockOf(page);
  // `today` (ISO day): the clock of the page stands at noon of that business day (Tashkent) - the screen reads «today» from it; the timers keep running
  if (today) await page.clock.setFixedTime(new Date(`${today}T07:00:00Z`));
  // no `today` of the test: the page lives in the world day of the tests (fixed-clock.cjs) but its clock RUNS (a dialog that ignores its first moments, a deadline, a debounce measure real time):
  // `Date` of the page is shifted, not fixed
  else if (WORLD_TODAY) await page.addInitScript(shiftDate, `${WORLD_TODAY}T07:00:00Z`);
  // runs BEFORE the page's own scripts (a phone that gives no animation frames, a shortened limit)
  if (initScript) await page.addInitScript(initScript);
  // DOM_CPU_THROTTLE=6: a slow machine on demand (CDP), to show that a test does not depend on the speed of the computer; off by default
  // DOM_CPU_SLOW=6 is the same switch under the name of the load probe (LESSONS 190)
  const slow = Number(process.env.DOM_CPU_SLOW) || Number(process.env.DOM_CPU_THROTTLE) || 0;
  if (slow > 1) await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: slow });
  // DOM_TIMEOUT=3000: a short wait of every selector - to show quickly that a test FAILS on the code before the change (off by default)
  if (Number(process.env.DOM_TIMEOUT) > 0) page.setDefaultTimeout(Number(process.env.DOM_TIMEOUT));
  const calls = [];
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.route(`${ORIGIN}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/__dom") return route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/__css"></head><body><div id="root"></div></body></html>` });
    if (url.pathname === "/__css") return route.fulfill({ status: 200, contentType: "text/css", body: process.env.DOM_CSS ? require("node:fs").readFileSync(process.env.DOM_CSS, "utf8") : "" });
    const record = { method: request.method(), path: url.pathname.replace(/^\/api\/v1/, ""), query: url.search.replace(/^\?/, ""), headers: request.headers(), body: request.postData() ? (() => { try { return JSON.parse(request.postData()); } catch { return { __raw: "multipart" }; } })() : undefined };
    if (record.body && record.body.__raw) record.raw = request.postData();   // a multipart body (a file and fields): the test reads a field of it (`formField`)
    calls.push(record);
    const result = (await answer(record)) || { status: 404, json: { detail: { code: "NOT_FOUND", message: "no answer in the test" } } };
    // DOM_ANSWER_DELAY_MS=400: every answer of the stand comes late, to show that a test waits for the consequence of the answer; 0 (off) by default
    if (Number(process.env.DOM_ANSWER_DELAY_MS) > 0) await new Promise((resolve) => setTimeout(resolve, Number(process.env.DOM_ANSWER_DELAY_MS)));
    if (result.abort) return route.abort("connectionreset");   // no answer at all: the line was cut
    return route.fulfill({ status: result.status ?? 200, contentType: "application/json", headers: { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "Retry-After", ...(result.headers ?? {}) }, body: result.raw ?? JSON.stringify(result.json ?? {}) });
  });
  await page.goto(`${ORIGIN}/__dom`);
  await page.addScriptTag({ content: scriptOf(entry) });
  return { page, calls, errors };
}

module.exports = { launch, openPage, ORIGIN };
