// ALGO-95 (screens), the second round (spec 6, contract 3в): the answer in the body, «Да» that is not earlier, the one asker of the probes (a hung answer), the start read again (a failed read, the same start, a new one),
// the write that did not answer, the refusals of a write, the window that opens by itself only after a weekly lesson and only when it is alone.  The REAL window and the REAL schedule of a group in a real DOM.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const SAVE = '[data-testid="lessons-start-save"]';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const NOT_EARLIER = "Укажите день раньше 15.01 или ответьте «Нет»";
const UNKNOWN = "Не удалось узнать, записалось ли";

const server = ({ probe = (body) => ({ json: W.probeAnswer({ date: body.date }) }), write = (body) => ({ json: W.probeAnswer({ dryRun: false, date: body.date }) }), read = null } = {}) => (r) => {
  if (W.isProbe(r)) return probe(r.body);
  if (W.isWrite(r)) return write(r.body);
  if (W.isRead(r) && read) return read(r);
  return null;
};
const open = async (answer, over = {}) => {
  const run = await W.mount(ctx, "dialog", answer, { width: over.width ?? 1280, user: over.user, props: { state: over.state ?? W.startAnswer(), canOpenLink: over.canOpenLink }, fakeClock: over.fakeClock });
  await run.page.waitForSelector('[role="dialog"]');
  return run;
};
const probes = (run) => run.calls.filter(W.isProbe);
const writes = (run) => run.calls.filter(W.isWrite);
const reads = (run) => run.calls.filter(W.isRead);
const logOf = (run) => run.page.evaluate(() => window.__log.slice());
const dialogText = async (run) => plain(await run.page.locator('[aria-modal="true"]').innerText());
const typeDate = async (run, text) => { await run.page.fill("#lessons-start-date", text); await run.page.keyboard.press("Tab"); };
const until = (run, fn, arg) => run.page.waitForFunction(fn, arg, { timeout: 8000 });
const ready = (run) => until(run, () => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; });
const yes = (run) => run.page.locator('[data-testid="lessons-start-yes"]').click();
const no = (run) => run.page.locator('[data-testid="lessons-start-no"]').click();
const B503 = W.B503;
/** waits (to 10 s) for a state of the node side - the calls the page made - and fails with its name when it does not come */
const waitFor = async (fn) => { for (let i = 0; i < 100; i += 1) { if (fn()) return; await sleep(100); } assert.fail(`the state did not come: ${fn}`); };

// ───────────────────────────────────────────────────────────────────────── п.1 the answer in the body, «Да» that is not earlier
test("п.1: «Да» with a day that is NOT earlier than the start that is now - the button is shut at once with the reason, nothing is asked for that day and nothing is written (both the typed day and a later one)", LIMIT, async () => {
  const run = await open(server(), { fakeClock: true });
  await yes(run);
  await ready(run);
  const before = probes(run).length;
  for (const typed of ["15.01.2027", "20.01.2027"]) {
    await typeDate(run, typed);
    await run.page.waitForFunction((words) => document.querySelector('[data-testid="lessons-start-save"]')?.disabled && document.body.innerText.includes(words), NOT_EARLIER, { timeout: 8000 });
    assert.equal(await run.page.locator(SAVE).isDisabled(), true, typed);
    assert.ok((await dialogText(run)).includes(NOT_EARLIER), typed);
  }
  await run.page.clock.runFor(2000);   // the debounce and more: the clock of the page, not the real wait
  assert.equal(probes(run).length, before, "no probe for a day that cannot be saved");
  await run.page.keyboard.press("Enter");
  await run.page.clock.runFor(500);
  assert.deepEqual(writes(run), []);
  // a day that is earlier again - the button opens
  await typeDate(run, "13.01.2027");
  await ready(run);
  assert.equal((await dialogText(run)).includes(NOT_EARLIER), false);
  await run.page.close();
});

test("п.1: «Да» with a day without a lesson - the server moves it to the start that is now: the field takes it, «14.01 урока нет, ближайший — 15.01» stands, the button is shut with the reason; ONE probe for the typed day, none for the moved one", LIMIT, async () => {
  const LIMIT_TEXT = "14.01 урока нет, ближайший — 15.01";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date === "2027-01-14" ? "2027-01-15" : b.date, limitText: b.date === "2027-01-14" ? LIMIT_TEXT : null, money: [], datesText: null }) }) }));
  await yes(run);
  await ready(run);
  await typeDate(run, "14.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-limit"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-limit"]').innerText()), LIMIT_TEXT);
  assert.equal(await run.page.inputValue("#lessons-start-date"), "15.01.2027");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.ok((await dialogText(run)).includes(NOT_EARLIER));
  await sleep(900);
  assert.deepEqual(probes(run).map((c) => c.body.date), ["2027-01-11", "2027-01-14"]);
  assert.deepEqual(writes(run), []);
  await run.page.close();
});

test("п.1: «Изменить» - a day without a lesson that the server moves to the start that is now: «09.01 урока нет, ближайший — 11.01» stands, the button is shut («Начало занятий не изменилось»)", LIMIT, async () => {
  const LIMIT_TEXT = "09.01 урока нет, ближайший — 11.01";
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: "2027-01-11", limitText: LIMIT_TEXT, money: [], datesText: null }) }) }), { state: W.answered() });
  await typeDate(run, "09.01.2027");
  await until(run, () => document.querySelector('[data-testid="lessons-start-limit"]'));
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-limit"]').innerText()), LIMIT_TEXT);
  assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027");
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.ok((await dialogText(run)).includes("Начало занятий не изменилось"));
  assert.equal(probes(run).length, 1);
  await run.page.close();
});

test("п.1: the answer goes to the server beside the day: «Да» - yes, «Нет» - no (the day is the start that is now), «Изменить» - null; the probe and the write carry the same", LIMIT, async () => {
  const run = await open(server());
  await yes(run);
  await ready(run);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(probes(run).map((c) => c.body.answer), ["yes"]);
  assert.deepEqual(writes(run).map((c) => c.body.answer), ["yes"]);
  const run2 = await open(server());
  await no(run2);
  await ready(run2);
  await run2.page.locator(SAVE).click();
  await until(run2, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual([...probes(run2), ...writes(run2)].map((c) => [c.body.date, c.body.answer]), [["2027-01-15", "no"], ["2027-01-15", "no"]]);
  await run.page.close();
  await run2.page.close();
});

// ───────────────────────────────────────────────────────────────────────── п.2 the one asker
test("п.2: a probe that never answers fails by the common limit of the wait (10 s): «Повторить» stands, the button is shut with its reason; the retry is a new ask and opens the button", LIMIT, async () => {
  // not «the first request»: a request the limit cut off may never reach the stand, and the count would hang the second one
  let silent = true;
  const run = await open(server({ probe: (b) => (silent ? new Promise(() => {}) : { json: W.probeAnswer({ date: b.date }) }) }), { fakeClock: true });
  await yes(run);
  await run.page.waitForSelector('[data-testid="money-effects-skeleton"]');
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.clock.runFor(10_500);   // the common limit of the wait (10 s) passes on the clock of the page, not in real time
  await run.page.getByRole("button", { name: "Повторить" }).waitFor({ timeout: 8000 });
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.deepEqual(writes(run), []);
  silent = false;
  await run.page.getByRole("button", { name: "Повторить" }).click();
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  await ready(run);
  assert.ok(probes(run).length <= 2 && probes(run).length >= 1, "one ask, one retry");
  await run.page.close();
});

test("п.2: a new day typed while an older one is still being counted: only the newest ask counts, the debounce keeps the keystrokes of one day in ONE ask", LIMIT, async () => {
  const run = await open(server(), { state: W.answered() });
  for (const part of ["1", "15", "15.0", "15.01.2027"]) { await run.page.fill("#lessons-start-date", part); }
  await run.page.keyboard.press("Tab");
  await ready(run);
  assert.ok(probes(run).length <= 1, `${probes(run).length} asks for one typed day`);
  assert.equal(probes(run).at(-1).body.date, "2027-01-15");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── п.5 the write that did not answer
const landedRead = (over = {}) => (r) => ({ json: W.answered({ date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027", ...over }) });
test("п.5: the write did not answer (503), the start is read back and it is the day that was sent - «Сохранено», the window closes", LIMIT, async () => {
  const run = await open(server({ write: () => B503, read: landedRead() }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.includes("close"));
  assert.deepEqual(await logOf(run), ["saved:2027-01-15:Сохранено", "close"]);
  assert.equal(reads(run).length, 1);
  assert.equal(writes(run).length, 1, "no second write");
  await run.page.close();
});

// was -> now -> why: the write did not answer and the read back WORKED but shows the day that was before = the write did not happen (it used to say «Не удалось узнать» and shut the button: a dead end);
// now the words say it («Не сохранилось. Повторите»), the button is open, the repeat is safe (the server checks `expected`); «Не удалось узнать» stays only for a READ that failed
test("п.5: the write did not answer, the start read back WORKED and is the old one - «Не сохранилось. Повторите», no «Не удалось узнать», «Сохранить» is OPEN, the second press writes", LIMIT, async () => {
  let writeN = 0;
  const run = await open(server({ write: (b) => { writeN += 1; return writeN === 1 ? B503 : { json: W.probeAnswer({ dryRun: false, date: b.date }) }; }, read: () => ({ json: W.answered() }) }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.locator('[data-testid="lessons-start-error"]').waitFor({ timeout: 4000 });
  const text = await dialogText(run);
  assert.ok(text.includes("Не сохранилось. Повторите"), text);
  assert.equal(text.includes(UNKNOWN), false);
  assert.equal(await run.page.locator('[data-testid="lessons-start-unknown"]').count(), 0);
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.includes("close"));
  assert.equal(writes(run).length, 2);
  await run.page.close();
});

test("п.5: the write did not answer and the read back FAILED: «Не удалось узнать, записалось ли» + «Повторить» at once, «Сохранить» shut; «Повторить» reads again, the write is not repeated", LIMIT, async () => {
  let count = 0;
  const run = await open(server({ write: () => B503, read: () => { count += 1; return count === 1 ? new Promise((resolve) => setTimeout(() => resolve(B503), 500)) : { json: W.answered({ date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027" }) }; } }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  // the strip lives in two phases: «Проверяем, записалось ли…» while the row is read back (held for half a second here: a slow machine used to meet it by chance), then «Не удалось узнать»; «Сохранить» is shut in BOTH
  await run.page.locator('[data-testid="lessons-start-unknown"]').waitFor({ timeout: 4000 });
  assert.ok((await dialogText(run)).includes("Проверяем, записалось ли"));
  assert.equal(await run.page.locator(SAVE).isDisabled(), true, "shut while the row is read back");
  await run.page.locator('[data-testid="lessons-start-recheck"]').waitFor({ timeout: 8000 });
  assert.ok((await dialogText(run)).includes(UNKNOWN));
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.deepEqual(await logOf(run), []);
  await run.page.locator('[data-testid="lessons-start-recheck"]').click();
  await until(run, () => window.__log.includes("close"));
  assert.deepEqual(await logOf(run), ["saved:2027-01-15:Сохранено", "close"]);
  assert.equal(writes(run).length, 1, "the write is not repeated");
  await run.page.close();
});

test("п.5: a 503 that says itself «nothing was written» (nothing_written): its words, the button is open, nothing is read back", LIMIT, async () => {
  const fuse = { status: 503, json: { detail: "Сервер занят, повторите через несколько секунд", code: "server_busy", nothing_written: true } };
  const run = await open(server({ write: () => fuse }), { state: W.answered() });
  await typeDate(run, "15.01.2027");
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.locator('[data-testid="lessons-start-error"]').waitFor({ timeout: 4000 });
  assert.ok((await dialogText(run)).includes("Сервер занят, повторите через несколько секунд"));
  assert.equal(await run.page.locator(SAVE).isDisabled(), false);
  assert.equal(reads(run).length, 0, "nothing is read back");
  await run.page.close();
});

test("п.5: the answer «Нет» whose write did not answer: the start is the same and the question is gone - saved; the question still there - not saved, the button open", LIMIT, async () => {
  const gone = await open(server({ write: () => B503, read: () => ({ json: W.answered({ date: "2027-01-15", lineText: "Уроки считаются с 15.01.2027" }) }) }));
  await no(gone);
  await ready(gone);
  await gone.page.locator(SAVE).click();
  await until(gone, () => window.__log.includes("close"));
  assert.deepEqual(await logOf(gone), ["saved:2027-01-15:Сохранено", "close"]);
  await gone.page.close();
  const still = await open(server({ write: () => B503, read: () => ({ json: W.startAnswer() }) }));
  await no(still);
  await ready(still);
  await still.page.locator(SAVE).click();
  // was -> now -> why: the read WORKED and the question is still there = the write did not happen: «Не сохранилось. Повторите», the button is open (it used to be «Не удалось узнать» and shut)
  await still.page.locator('[data-testid="lessons-start-error"]').waitFor({ timeout: 4000 });
  assert.ok((await dialogText(still)).includes("Не сохранилось. Повторите"));
  assert.equal(await still.page.locator(SAVE).isDisabled(), false);
  assert.deepEqual(await logOf(still), []);
  await still.page.close();
});

// ───────────────────────────────────────────────────────────────────────── п.8 the refusals
// was -> now -> why: a refusal of the WRITE used to stand over the button for ever (the key of the ask did not change); the world: «Операция совпала с другой правкой. Повторите.» (CONCURRENT_EDIT) - the words are seen,
// and the new probe, answered well, opens the button: the second press writes.  A refusal that lasts is returned by the probe itself and the button stays shut (the second test).
test("п.8: a write REFUSED with a code (409 CONCURRENT_EDIT): the words stand at once, the sums are asked again, the NEW GOOD probe opens the button, the second press writes", LIMIT, async () => {
  let n = 0;
  const run = await open(server({ write: (b) => { n += 1; return n === 1 ? W.conflict("CONCURRENT_EDIT", "Операция совпала с другой правкой. Повторите.") : { json: W.probeAnswer({ dryRun: false, date: b.date }) }; } }));
  await yes(run);
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.locator('[data-testid="lessons-start-refusal"]').waitFor({ timeout: 3000 });
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-refusal"]').innerText()), /Операция совпала с другой правкой\. Повторите\./);
  await until(run, () => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; });
  assert.equal(probes(run).length, 2, "a new probe");
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-refusal"]').innerText()), /Операция совпала/, "the words stay while the button is open: the person sees why the first press did nothing");
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 1, "the sums are back under them");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.equal(writes(run).length, 2);
  await run.page.close();
});

test("п.8: a write REFUSED with a code that LASTS (the probe says the same): the words stand, the button stays shut, no sums under the refusal", LIMIT, async () => {
  let wrote = false;
  const words = "Урок пн 11.01 уже отмечен. Начало занятий не может быть позже него";
  const run = await open(server({ probe: (b) => (wrote ? W.conflict("LESSONS_START_HAS_RECORDS", words) : { json: W.probeAnswer({ date: b.date }) }), write: () => { wrote = true; return W.conflict("LESSONS_START_HAS_RECORDS", words); } }));
  await yes(run);
  await ready(run);
  await run.page.locator(SAVE).click();
  await run.page.locator('[data-testid="lessons-start-refusal"]').waitFor({ timeout: 3000 });
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0, "the sums of the refused write are not left standing");
  await waitFor(() => probes(run).length === 2);
  await sleep(300);
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  assert.match(plain(await run.page.locator('[data-testid="lessons-start-refusal"]').innerText()), /Урок пн 11\.01 уже отмечен/);
  assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
  await run.page.close();
});

test("п.8: any 409 with a code on the PROBE is a refusal in the words of the server (not «Не удалось проверить расчёт»): TEACHER_BUSY", LIMIT, async () => {
  const run = await open(server({ probe: () => W.conflict("TEACHER_BUSY", "Преподаватель занят в это время: Алгебра 8Б, 15:00") }));
  await yes(run);
  await run.page.locator('[data-testid="lessons-start-refusal"]').waitFor({ timeout: 3000 });
  const text = await dialogText(run);
  assert.match(text, /Преподаватель занят в это время/);
  assert.doesNotMatch(text, /Не удалось проверить расчёт/);
  assert.equal(await run.page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.equal(await run.page.locator(SAVE).isDisabled(), true);
  await run.page.close();
});

test("п.8: the 409 of a write with the FRESH list of the debts - the fresh block stands in the window and the sums are asked again", LIMIT, async () => {
  const ISSUED = (debt) => ({ title: `Появится долг ${debt} сум`, total: debt, students: 1, text: "долг", now: debt, later: null, laterFrom: null, lines: [{ membershipId: "m-lola", sourceMembershipId: "m-lola", outflowId: "o1", studentId: "s1", kind: "refund", kindText: "возврат", reasonText: "Возврат больше", date: "2027-01-20", amount: 554000, debt, name: "Каримова Лола", groupName: "Математика 7А", now: debt, later: null, laterFrom: null, periodText: null }], debts: [{ membershipId: "m-lola", debt }] });
  let writesSeen = 0;
  const run = await open(server({
    probe: (b) => ({ json: W.probeAnswer({ date: b.date, issued: ISSUED(308000) }) }),
    write: (b) => { writesSeen += 1; return writesSeen === 1 ? { status: 409, json: { detail: { code: "ISSUED_DEBTS_CHANGED", message: "Список долгов изменился", issued: ISSUED(320000) } } } : { json: W.probeAnswer({ dryRun: false, date: b.date }) }; },
  }), { state: W.answered({ date: "2027-01-12", lineText: "Уроки считаются с 12.01.2027" }) });
  await typeDate(run, "01.01.2027");
  await until(run, () => document.querySelector('[data-testid="issued-debt"]'));
  await run.page.locator(SAVE).click();
  await until(run, () => /320/.test(document.querySelector('[data-testid="issued-debt"]')?.textContent || ""));
  await sleep(600);
  assert.equal(probes(run).length, 2, "a new probe after the fresh list");
  assert.equal(await run.page.locator('[role="dialog"]').count(), 1);
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── п.3 the start read again, on the REAL schedule
const WEEK = [W.lesson("2027-01-15")];
const NEW_QUESTION = { ...W.QUESTION, cardText: "По расписанию группа начинает 13.01, а 12 учеников платят раньше. Занималась ли она до 13.01?", askText: "Группа занималась до 13.01?" };
const NEW_START = W.startAnswer({ date: "2027-01-13", lineText: "Уроки считаются с 13.01.2027", question: NEW_QUESTION });
const CHANGED_WORDS = "Начало занятий уже изменили. Показали новое начало";
/** the host: the first read of the start is `first`, every next one is `later(n)` */
const host = ({ first = W.startAnswer(), later, probe, write, extra = () => null } = {}) => {
  let n = 0;
  return (r) => {
    const own = extra(r);
    if (own) return own;
    if (W.isRead(r)) { n += 1; return n === 1 ? { json: first } : later(n); }
    if (W.isProbe(r)) return probe ? probe(r) : { json: W.probeAnswer({ date: r.body.date }) };
    if (W.isWrite(r)) return write ? write(r) : { json: W.probeAnswer({ dryRun: false, date: r.body.date }) };
    if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(WEEK) };
    if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
    return null;
  };
};
const schedule = (answer, over = {}) => W.mount(ctx, "schedule", answer, { width: over.width ?? 1280, user: over.user ?? W.OWNER, props: { viewerRole: over.viewerRole ?? "owner" } });
const answerOpen = async (run) => { await run.page.locator('[data-testid="lessons-start-answer"]').click(); await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor(); };
const pressed = (run, value) => run.page.locator(`[data-testid="lessons-start-${value}"]`).getAttribute("aria-pressed");
const conflictChanged = () => W.conflict("LESSONS_START_CHANGED", CHANGED_WORDS);

for (const [where, mk] of [
  ["a probe", (later) => host({ later, probe: () => conflictChanged() })],
  ["a write", (later) => host({ later, write: () => conflictChanged() })],
]) {
  test(`п.3 (${where}, 409 LESSONS_START_CHANGED): the NEW start - the words of the server stand, the tile is forgotten, the window asks the question of the new start; the line behind reads it`, LIMIT, async () => {
    const run = await schedule(mk(() => ({ json: NEW_START })));
    await run.page.locator('[data-testid="lessons-start-line"]').waitFor();
    await answerOpen(run);
    await yes(run);
    if (where === "a write") { await ready(run); await run.page.locator(SAVE).click(); }
    await run.page.locator('[data-testid="lessons-start-changed"]').waitFor({ timeout: 4000 });
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-changed"]').innerText()), CHANGED_WORDS);
    await until(run, () => /до 13\.01/.test(document.querySelector('[data-testid="lessons-start-ask"]')?.textContent || ""));
    assert.equal(await pressed(run, "yes"), "false");
    assert.equal(await pressed(run, "no"), "false");
    assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 1, "the window stays");
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-question"]').innerText()).startsWith("По расписанию группа начинает 13.01"), true, "the line behind the window reads the new start");
    assert.equal(await run.page.locator('[data-testid="lessons-start-changed"]').count(), 1, "the words stay after the read");
    await run.page.close();
  });

  test(`п.3 (${where}, 409 LESSONS_START_CHANGED): the SAME start - the tile is forgotten and the next choice is ASKED AGAIN (a probe, not the old answer)`, LIMIT, async () => {
    const run = await schedule(mk(() => ({ json: W.startAnswer() })));
    await run.page.locator('[data-testid="lessons-start-line"]').waitFor();
    await answerOpen(run);
    await yes(run);
    if (where === "a write") { await ready(run); await run.page.locator(SAVE).click(); }
    await run.page.locator('[data-testid="lessons-start-changed"]').waitFor({ timeout: 4000 });
    await until(run, () => document.querySelector('[data-testid="lessons-start-yes"]')?.getAttribute("aria-pressed") === "false");
    const asked = run.calls.filter(W.isProbe).length;
    await yes(run);
    await sleep(900);
    assert.equal(run.calls.filter(W.isProbe).length, asked + 1, "a fresh probe for the same choice");
    await run.page.close();
  });

  test(`п.3 (${where}, 409 LESSONS_START_CHANGED): the read AFTER it fails - the window neither closes nor changes by itself, the line stays, the tile is forgotten, the words stand`, LIMIT, async () => {
    const run = await schedule(mk(() => B503));
    await run.page.locator('[data-testid="lessons-start-line"]').waitFor();
    await answerOpen(run);
    await yes(run);
    if (where === "a write") { await ready(run); await run.page.locator(SAVE).click(); }
    await run.page.locator('[data-testid="lessons-start-changed"]').waitFor({ timeout: 4000 });
    await sleep(500);
    assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 1, "the window does not vanish");
    assert.equal(await pressed(run, "yes"), "false");
    assert.equal(await run.page.locator('[data-testid="lessons-start-line"]').count(), 1, "the line does not vanish");
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-question"]').innerText()).startsWith(W.QUESTION.cardText), true, "it still shows what it showed");
    await run.page.close();
  });
}

test("п.3: a probe that CHANGED in the edit view (no question): the window asks again once, the typed day is kept - the new sums stand under the same words", LIMIT, async () => {
  let probeN = 0;
  const run = await schedule(host({ first: W.answered(), later: () => ({ json: W.answered({ date: "2027-01-12", lineText: "Уроки считаются с 12.01.2027" }) }), probe: (r) => { probeN += 1; return probeN === 1 ? conflictChanged() : { json: W.probeAnswer({ date: r.body.date }) }; } }));
  await run.page.locator('[data-testid="lessons-start-edit"]').click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor();
  await typeDate(run, "15.01.2027");
  await run.page.locator('[data-testid="lessons-start-changed"]').waitFor({ timeout: 4000 });
  await until(run, () => document.querySelector('[data-testid="lessons-start-money"]'));
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 1);
  assert.equal(run.calls.filter(W.isProbe).length, 2, "asked again once, with the start the card has read now");
  assert.equal(run.calls.filter(W.isProbe).at(-1).body.expected, "2027-01-12");
  await run.page.close();
});

// ───────────────────────────────────────────────────────────────────────── п.4 when the window opens by itself
async function addWeekly(run) {
  await run.page.getByRole("button", { name: "Добавить в расписание" }).first().click();
  const dialog = run.page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  for (const name of ["Пн Понедельник", "Ср Среда", "Пт Пятница"]) await dialog.getByRole("button", { name, exact: true }).click();
  await dialog.getByLabel("Начало").fill("15:00");
  await dialog.getByLabel("Окончание").fill("16:30");
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
}
const NO_SCHEDULE = { date: null, lineText: null, setText: null, confirmed: false, canEdit: true, question: null };
const savedHost = ({ after, gate = null, extra = () => null }) => {
  let saved = false;
  return (r) => {
    const own = extra(r);
    if (own) return own;
    if (W.isRead(r)) return saved ? (typeof after === "function" ? after() : { json: after }) : { json: NO_SCHEDULE };
    if (r.method === "POST" && r.path === "/auth/org/schedule/lessons") {
      if (!r.body.dryRun) saved = true;
      return { json: { id: `l${r.body.dayOfWeek ?? 1}`, groupId: "g1", groupName: "7-А", classLevel: 7, subject: "Математика", dayOfWeek: r.body.dayOfWeek ?? 1, startTime: r.body.startTime, endTime: r.body.endTime, room: null, format: "offline", color: "blue" } };
    }
    if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(WEEK) };
    if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
    return null;
  };
};

test("п.4: a failed read after the weekly lesson was saved changes nothing: no window pops up, no error is drawn", LIMIT, async () => {
  const run = await schedule(savedHost({ after: () => B503 }));
  await sleep(400);
  await addWeekly(run);
  await run.page.waitForFunction(() => /добавлен/i.test(document.body.innerText), null, { timeout: 8000 });
  await sleep(600);
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0);
  assert.equal(await run.page.locator('[data-testid="lessons-start-line"]').count(), 0);
  assert.deepEqual(run.errors.filter((e) => !/503/.test(e)), []);
  await run.page.close();
});

test("п.4: the answer of the read comes LATE and another window is already open (a lesson of the week): the question stays in its line, no window opens over the other one", LIMIT, async () => {
  let release;
  const gateOpen = new Promise((resolve) => { release = resolve; });
  const run = await schedule(savedHost({ after: () => gateOpen.then(() => ({ json: W.startAnswer() })) }));
  await sleep(400);
  await addWeekly(run);
  await run.page.waitForFunction(() => /добавлен/i.test(document.body.innerText), null, { timeout: 8000 });
  await run.page.locator('[data-testid="schedule-card"]').first().click();
  await run.page.getByRole("dialog").first().waitFor();
  release();
  await run.page.locator('[data-testid="lessons-start-question"]').waitFor({ timeout: 8000 });
  assert.equal(await run.page.getByRole("dialog", { name: "Начало занятий" }).count(), 0, "it did not open over the other window");
  await run.page.close();
});

test("п.4: the dialog of adding says `recurring` for a weekly lesson (whole and partial save) and `recurring: false` for a one-off one - the only thing that lets the window open by itself (a guard on the source: the one-off flow is not driven in this file)", () => {
  const source = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "src", "components", "schedule", "weekly-lesson-dialogs.tsx"), "utf8");
  assert.match(source, /onAdded\(\{ text: oneOffAddedText\(choice\), notices, closed: true, recurring: false \}\)/);
  assert.equal((source.match(/recurring: true/g) || []).length, 2, "the whole save and the partial save of the weekly lesson");
});
