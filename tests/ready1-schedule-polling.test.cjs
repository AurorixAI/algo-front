// READY-1 3.2: the live-exam poll of the teacher's schedule - one ask at a time, a 10 s limit with a cancel, numbered answers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText, filename);
};
const polling = require(path.join(__dirname, "../src/lib/visible-polling.ts"));
const { pollFailure } = require(path.join(__dirname, "../src/lib/staff-busy.ts"));

const LIMIT = { timeout: 10_000 };   // a hung test fails with its name instead of hanging the gate (LESSONS 210)
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** A fake clock for the limit: timers run only when the test says so. */
function fakeTimers() {
  const timers = new Map();
  let next = 1;
  return {
    env: { setTimer: (run, ms) => { timers.set(next, { run, ms }); return next++; }, clearTimer: (id) => { timers.delete(id); } },
    pending: () => [...timers.values()].map((t) => t.ms),
    fire: () => { for (const [id, t] of [...timers]) { timers.delete(id); t.run(); } },
  };
}
/** A task whose answer the test gives by hand; it honours the signal as `fetch` does. */
function manualTask() {
  const asks = [];
  const task = (signal) => new Promise((resolve, reject) => {
    const ask = { signal, resolve, reject };
    asks.push(ask);
    signal.addEventListener("abort", () => reject(Object.assign(new Error("AbortError"), { name: "AbortError" })), { once: true });
  });
  return { asks, task };
}
function recorder() {
  const log = [];
  return { log, handlers: { onSuccess: (v) => log.push(["ok", v]), onError: (e) => log.push(["err", e.status ?? e.message]) } };
}

test("overlap: while an ask is going the next tick starts nothing; after the answer the next one goes", LIMIT, async () => {
  const { asks, task } = manualTask();
  const { log, handlers } = recorder();
  const poll = polling.createGuardedPoll(task, handlers, { env: fakeTimers().env });
  assert.equal(poll.tick(), true);
  assert.equal(poll.tick(), false);
  assert.equal(poll.tick(), false);
  assert.equal(asks.length, 1, "one request in flight, not three");
  asks[0].resolve("A");
  await tick();
  assert.deepEqual(log, [["ok", "A"]]);
  assert.equal(poll.tick(), true);
  assert.equal(asks.length, 2);
  poll.stop();
});

test("a hung ask: the limit is 10 s, the request is cancelled, the error says 504 (a busy server), the next tick asks again", LIMIT, async () => {
  const timers = fakeTimers();
  const { asks, task } = manualTask();
  const { log, handlers } = recorder();
  const poll = polling.createGuardedPoll(task, handlers, { env: timers.env });
  poll.tick();
  assert.deepEqual(timers.pending(), [10_000]);
  assert.equal(polling.POLL_REQUEST_TIMEOUT_MS, 10_000);
  assert.equal(poll.tick(), false, "still going before the limit");
  timers.fire();
  await tick();
  assert.equal(asks[0].signal.aborted, true, "the request is cancelled");
  assert.deepEqual(log, [["err", 504]]);
  assert.equal(poll.tick(), true, "the hung ask no longer blocks the polling");
  assert.equal(asks.length, 2);
  asks[1].resolve("B");
  await tick();
  assert.deepEqual(log.at(-1), ["ok", "B"]);
  poll.stop();
});

test("a task that ignores the signal is still ended at the limit", LIMIT, async () => {
  const timers = fakeTimers();
  const { log, handlers } = recorder();
  const poll = polling.createGuardedPoll(() => new Promise(() => {}), handlers, { env: timers.env });
  poll.tick();
  timers.fire();
  await tick();
  assert.deepEqual(log, [["err", 504]]);
  assert.equal(poll.tick(), true);
  poll.stop();
});

/** A task that ignores the signal (a repeat's sleep, a stuck promise): its answer still arrives, late. */
function stubbornTask() {
  const asks = [];
  return { asks, task: () => new Promise((resolve) => { asks.push({ resolve }); }) };
}

test("a stale answer never overwrites a newer one (ask 1 hangs to the limit, ask 2 answers, then ask 1 answers late)", LIMIT, async () => {
  const timers = fakeTimers();
  const { asks, task } = stubbornTask();
  const { log, handlers } = recorder();
  const poll = polling.createGuardedPoll(task, handlers, { env: timers.env });
  poll.tick();
  timers.fire();                    // the limit of ask 1 runs out
  await tick();
  assert.equal(poll.tick(), true);
  assert.equal(asks.length, 2);
  asks[1].resolve("NEW");
  await tick();
  asks[0].resolve("OLD");           // the older ask answers late
  await tick();
  assert.deepEqual(log, [["err", 504], ["ok", "NEW"]], "only the newest ask is delivered");
  poll.stop();
});

test("a stale ERROR does not show either; after stop nothing is delivered and the ask is cancelled", LIMIT, async () => {
  const timers = fakeTimers();
  const { asks, task } = manualTask();
  const { log, handlers } = recorder();
  const poll = polling.createGuardedPoll(task, handlers, { env: timers.env });
  poll.tick();
  timers.fire();
  await tick();
  assert.deepEqual(log, [["err", 504]]);
  poll.tick();
  poll.stop();
  assert.equal(asks[1].signal.aborted, true);
  await tick();
  assert.equal(log.length, 1, "the stopped ask delivers nothing");
  assert.equal(poll.tick(), false);
});

test("READY-1 11.2: no `replace` option - a tick never abandons the ask that is going", LIMIT, () => {
  const { asks, task } = manualTask();
  const poll = polling.createGuardedPoll(task, recorder().handlers, { env: fakeTimers().env });
  assert.equal(poll.tick(), true);
  assert.equal(poll.tick({ replace: true }), false);
  assert.equal(asks.length, 1);
  poll.stop();
  assert.ok(!/replace/.test(fs.readFileSync(path.join(__dirname, "../src/lib/visible-polling.ts"), "utf8")), "the unused option is gone from the code");
});

test("the timeout counts as a busy server for the banner rule: quiet after a verified answer, shown before the first", LIMIT, () => {
  const timedOut = Object.assign(new Error("t"), { status: 504, timedOut: true });
  assert.equal(pollFailure(timedOut, 0, true).quiet, true);
  assert.equal(pollFailure(timedOut, 1, true).quiet, false, "the second in a row shows the banner");
  assert.equal(pollFailure(timedOut, 0, false).quiet, false, "before the first answer the banner shows (with the skeleton, not «no exams»)");
});

test("the page: the poll is the guarded one, the API takes the signal, the slot knows «loading»", () => {
  const src = fs.readFileSync(path.join(__dirname, "../src/app/teacher/schedule/page.tsx"), "utf8");
  assert.ok(/createGuardedPoll\(\(signal\) => examsApi\.getLiveDashboardSummary\(signal\)/.test(src));
  assert.ok(/data-testid="live-exam-loading"/.test(src));
  assert.ok(/!liveExamsLoaded/.test(src));
  const api = fs.readFileSync(path.join(__dirname, "../src/lib/api.ts"), "utf8");
  assert.ok(/getLiveDashboardSummary: \(signal\?: AbortSignal\)/.test(api));
});

test("3.3: no Noto Serif anywhere (layout, Tailwind), `--font-math` is not used", () => {
  const root = path.join(__dirname, "..");
  const layout = fs.readFileSync(path.join(root, "src/app/layout.tsx"), "utf8");
  assert.ok(!/Noto_Serif|notoSerif/.test(layout));
  assert.ok(!/Noto Serif/.test(fs.readFileSync(path.join(root, "tailwind.config.ts"), "utf8")));
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const users = walk(path.join(root, "src")).filter((f) => /--font-math/.test(fs.readFileSync(f, "utf8")));
  assert.deepEqual(users, [], "nothing reads --font-math");
});
