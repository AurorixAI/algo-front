// ALGO-95 / ALGO-101, the last round before stage: the window holds the day that stands when it is opened again; saving the start reads the summary of the money; the words of the new refusals (forgiven, a stopped day, 403 older than 7 days);
// «Нет» with the sums «было → станет» and with a debt.  The REAL window and the REAL schedule in a real DOM.
const assert = require("node:assert/strict");
const test = require("node:test");
const W = require("./helpers/lessons-start-world.cjs");

const ctx = W.setup(test);
const LIMIT = { timeout: 60_000 };
const { PLAIN: plain } = W;
const SAVE = '[data-testid="lessons-start-save"]';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitFor = async (fn) => { for (let i = 0; i < 100; i += 1) { if (fn()) return; await sleep(100); } assert.fail(`the state did not come: ${fn}`); };
const server = ({ probe = (b) => ({ json: W.probeAnswer({ date: b.date }) }), write = (b) => ({ json: W.probeAnswer({ dryRun: false, date: b.date }) }) } = {}) => (r) => {
  if (W.isProbe(r)) return probe(r.body, r);
  if (W.isWrite(r)) return write(r.body, r);
  return null;
};
const open = async (answer, over = {}) => {
  const run = await W.mount(ctx, "dialog", answer, { width: 1280, user: over.user, props: { state: over.state ?? W.startAnswer(), canOpenLink: over.canOpenLink } });
  await run.page.waitForSelector('[role="dialog"]');
  return run;
};
const probes = (run) => run.calls.filter(W.isProbe);
const writes = (run) => run.calls.filter(W.isWrite);
const typeDate = async (run, text) => { await run.page.fill("#lessons-start-date", text); await run.page.keyboard.press("Tab"); };
const until = (run, fn, arg) => run.page.waitForFunction(fn, arg, { timeout: 8000 });
const ready = (run) => until(run, () => { const b = document.querySelector('[data-testid="lessons-start-save"]'); return b && !b.disabled; });
const dialogText = async (run) => plain(await run.page.locator('[aria-modal="true"]').innerText());
const WEEK = [W.lesson("2027-01-15")];

const scheduleHost = (extra = () => null) => (r) => {
  const own = extra(r);
  if (own) return own;
  if (W.isRead(r)) return { json: W.answered() };
  if (W.isProbe(r)) return { json: W.probeAnswer({ date: r.body.date }) };
  if (W.isWrite(r)) return { json: W.probeAnswer({ dryRun: false, date: r.body.date }) };
  if (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path)) return { json: W.attendanceAnswer(WEEK) };
  if (r.method === "GET" && r.path === "/auth/org/schedule") return { json: [] };
  return null;
};
const summaryReads = (run) => run.calls.filter((c) => c.method === "GET" && /\/auth\/org\/payments\/summary/.test(c.path));

test("п.3: the window that is opened AGAIN holds the day that stands now, not the day that was typed and left (the edit view)", LIMIT, async () => {
  const run = await W.mount(ctx, "schedule", scheduleHost(), { width: 1280, user: W.OWNER, props: { viewerRole: "owner" } });
  const edit = run.page.locator('[data-testid="lessons-start-edit"]');
  await edit.waitFor();
  await edit.click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor();
  assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027");
  await typeDate(run, "09.01.2027");
  await ready(run);
  assert.equal(await run.page.inputValue("#lessons-start-date"), "09.01.2027");
  await run.page.getByRole("button", { name: "Отмена" }).click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor({ state: "detached" });
  await edit.click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor();
  assert.equal(await run.page.inputValue("#lessons-start-date"), "11.01.2027", "the day that stands, not the abandoned one");
  await run.page.close();
});

test("п.4: after «Начало занятий» is saved the summary of the money is read again (the right to money) - and not for a role without it", LIMIT, async () => {
  const run = await W.mount(ctx, "schedule", scheduleHost(), { width: 1280, user: W.OWNER, props: { viewerRole: "owner" } });
  await run.page.locator('[data-testid="lessons-start-edit"]').click();
  await run.page.getByRole("dialog", { name: "Начало занятий" }).waitFor();
  await typeDate(run, "09.01.2027");
  await ready(run);
  const before = summaryReads(run).length;
  await run.page.locator(SAVE).click();
  await waitFor(() => summaryReads(run).length > before);
  await run.page.close();
  const plainRole = await W.mount(ctx, "schedule", scheduleHost(), { width: 1280, user: W.ADMIN_NO_MONEY, props: { viewerRole: "admin" } });
  await plainRole.page.locator('[data-testid="lessons-start-line"]').waitFor();
  assert.equal(plainRole.calls.filter(W.isWrite).length, 0);
  assert.equal(summaryReads(plainRole).length, 0, "no money summary for a role without the right");
  await plainRole.page.close();
});

for (const [code, words, status] of [
  ["LESSONS_START_FORGIVEN", "Долг по группе прощён: начало занятий уже не изменить", 409],
  ["LESSONS_START_STOPPED_DAY", "Пн 11.01 остановлен центром: начало не может быть на этот день", 409],
  ["BACKDATE_OWNER_ONLY", "Дату старше 7 дней исправляет только владелец", 403],
]) {
  test(`п.6: the refusal ${code} (${status}) of a probe: the words of the server stand ALONE in the plate, no sums, «Сохранить» shut`, LIMIT, async () => {
    const run = await open(server({ probe: () => (status === 403 ? { status: 403, json: { detail: { code, message: words } } } : W.conflict(code, words)) }), { state: W.answered() });
    await typeDate(run, "09.01.2027");
    await until(run, () => document.querySelector('[data-testid="lessons-start-refusal"]'));
    assert.equal(plain(await run.page.locator('[data-testid="lessons-start-refusal-text"]').innerText()), words);
    assert.equal(await run.page.locator('[data-testid="lessons-start-money"]').count(), 0);
    assert.equal(await run.page.locator(SAVE).isDisabled(), true);
    assert.deepEqual(writes(run), []);
    await run.page.close();
  });
}

test("п.6: «Нет» shows «было → станет» of the server and sends the answer «no» with the day that stands", LIMIT, async () => {
  const money = [{ title: "Сумма за январь:", rows: [{ label: "у 3 учеников", was: 554000, will: 431000 }], notes: [] }];
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, money, datesText: null }) }) }));
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  await ready(run);
  assert.equal(plain(await run.page.locator('[data-testid="lessons-start-money"]').innerText()), "Что изменится Сумма за январь: у 3 учеников 554 000 → 431 000");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual([...probes(run), ...writes(run)].map((c) => [c.body.date, c.body.answer]), [["2027-01-15", "no"], ["2027-01-15", "no"]]);
  await run.page.close();
});

test("п.6: «Нет» with money handed out: the block of the debt, the button «Сохранить и подтвердить долг», the write carries `confirmDebts`", LIMIT, async () => {
  const ISSUED = { title: "Появится долг 123000 сум", total: 123000, students: 1, text: "долг", now: 123000, later: null, laterFrom: null, lines: [{ membershipId: "m-lola", sourceMembershipId: "m-lola", outflowId: "o1", studentId: "s1", kind: "refund", kindText: "возврат", reasonText: "Возврат больше", date: "2027-01-20", amount: 431000, debt: 123000, name: "Каримова Лола", groupName: "Математика 7А", now: 123000, later: null, laterFrom: null, periodText: null }], debts: [{ membershipId: "m-lola", debt: 123000 }] };
  const run = await open(server({ probe: (b) => ({ json: W.probeAnswer({ date: b.date, issued: ISSUED }) }) }));
  await run.page.locator('[data-testid="lessons-start-no"]').click();
  await until(run, () => document.querySelector('[data-testid="issued-debt"]'));
  await ready(run);
  assert.equal(plain(await run.page.locator(SAVE).innerText()), "Сохранить и подтвердить долг");
  await run.page.locator(SAVE).click();
  await until(run, () => window.__log.some((line) => line.startsWith("saved:")));
  assert.deepEqual(writes(run)[0].body.confirmDebts, [{ membershipId: "m-lola", debt: 123000 }]);
  assert.equal(writes(run)[0].body.answer, "no");
  await run.page.close();
});
