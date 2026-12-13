// READY-1 ALGO-80 step 4 (frames r1a, r1b, r1b2, r1c of the approved mock, artifacts/design-import): the page «Новый ученик» in a real DOM - the REAL page, the server answered by the test
// with the samples of the frozen contract (tests/fixtures/logB: c3r_matches_*, x_student_name_match).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const M = require("../src/lib/student-match.ts");

const ctx = setup(test);
const SHOTS = process.env.R1_STUDENT_SHOTS || "";
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "logB", `${name}.json`), "utf8"));
const NAME_ONLY = fixture("c3r_matches_name_only");
const EXACT = fixture("c3r_matches_exact");
const NONE = fixture("c3r_matches_none");
const SHARED = fixture("c3r_matches_phone_shared");
const REFUSAL = fixture("x_student_name_match");
const text = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const NAME = "Джамшид Каримов";
const PHONE = "+998 90 123 45 67";
const STUDENT_ID = NAME_ONLY.candidates[0].student_id;

/** The server of the test: `matches` answers GET /org/students/matches (a function of the query or a fixed answer), `create` answers POST /org/students. */
async function open({ matches, create = { json: { id: "s-new", full_name: NAME } }, width = 1280 } = {}) {
  const { page, calls, errors } = await openPage(ctx.browser, "student-new.entry.tsx", (r) => {
    if (r.path === "/auth/org/students/matches") return typeof matches === "function" ? matches(r) : { json: matches };
    if (r.path === "/auth/org/students" && r.method === "POST") return create;
    if (r.path === "/auth/org/diagnostics" && r.method === "POST") return { json: { code: "ABC123", expires_at: null } };
    return null;
  }, { width, height: width === 375 ? 1700 : 1500 });
  await page.evaluate(() => window.mount());
  return { page, calls, errors };
}
const matchCalls = (calls) => calls.filter((c) => c.path === "/auth/org/students/matches");
const createCalls = (calls) => calls.filter((c) => c.path === "/auth/org/students" && c.method === "POST");
const openCard = (page) => page.getByRole("button", { name: "Открыть карточку ученика" });
const create = (page) => page.getByRole("button", { name: "Создать и получить ссылку" });
async function fillClass(page) {
  await page.getByRole("combobox", { name: /Класс обучения/ }).click();
  await page.getByRole("option", { name: "7 класс" }).click();
}
/** The way of a person: the phone, the class, then the name letter by letter. */
async function fillForm(page, name = NAME) {
  await page.getByLabel("Телефон ученика").fill(PHONE);
  await fillClass(page);
  await page.getByLabel("Имя и фамилия").pressSequentially(name, { delay: 15 });
}
/** Waits (at most 5 s) until `n` requests of the check are written down, then a little more: a request that should NOT come would show itself. */
async function settled(page, calls, n) {
  const t0 = Date.now();
  while (matchCalls(calls).length < n && Date.now() - t0 < 5000) await page.waitForTimeout(50);
  await page.waitForTimeout(250);
}
const block = (page) => page.locator('[data-testid="student-match"]');
async function shot(page, name, width) { if (SHOTS) await page.waitForTimeout(400); if (SHOTS) await page.locator("#root").screenshot({ path: `${SHOTS}/${name}-${width}.png` }); }
/** The new blocks only: the text is 12 px and more, every target is 44 px and more, nothing leaves the width. */
async function measure(page) {
  const bad = await page.evaluate(() => {
    const out = [];
    const zone = document.querySelector('[data-testid="student-match"], [data-testid="student-match-phone-shared"]');
    zone?.querySelectorAll("*").forEach((el) => {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && parseFloat(getComputedStyle(el).fontSize) < 12) out.push(`font ${el.tagName} ${getComputedStyle(el).fontSize}`);
    });
    document.querySelectorAll('[data-testid="student-match"] button, [data-testid="student-match"] label').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height < 43.5) out.push(`target ${el.textContent.trim().slice(0, 30)} ${Math.round(r.height)}`);
    });
    const root = document.getElementById("root").getBoundingClientRect();
    document.querySelectorAll("#root *").forEach((el) => { const r = el.getBoundingClientRect(); if (r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1)) out.push(`outside ${el.tagName}`); });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    return out.slice(0, 8);
  });
  assert.deepEqual(bad, []);
}
const tops = (page) => page.evaluate(() => ["Имя и фамилия", "Телефон ученика"].map((l) => Math.round([...document.querySelectorAll("label")].find((e) => e.textContent.includes(l)).getBoundingClientRect().top)));

test("the pure helpers on the samples of the frozen contract: the view, the lines about a candidate (the server's facts), the refusal of the creation", () => {
  assert.equal(M.studentMatchView(NONE).kind, "none");
  assert.equal(M.studentMatchView(NAME_ONLY).kind, "name");
  assert.equal(M.studentMatchView(EXACT).kind, "exact");
  assert.deepEqual(M.studentMatchView(SHARED), { kind: "none", phoneShared: SHARED.phone_shared });
  assert.equal(M.candidateMeta(NAME_ONLY.candidates[0]), "Математика 8 · телефон не указан · 8 класс · добавлен 12.09.2026");
  assert.equal(M.candidateMeta(EXACT.candidates[0]), `Математика 8 · ${EXACT.candidates[0].phone} · 8 класс · добавлен 12.09.2026`, "the phone as the server sent it (its own spaces)");
  assert.equal(M.candidateExactLine(EXACT.candidates[0]), "группа «Математика 8» · добавлен 12.09.2026");
  assert.equal(M.candidateGroups({ ...EXACT.candidates[0], groups: ["Б", "А"] }), "группы «Б», «А»");
  assert.equal(M.candidateGroups({ ...EXACT.candidates[0], groups: [], archived: false }), "без группы");
  assert.equal(M.candidateGroups({ ...EXACT.candidates[0], groups: [], archived: true, archived_group: "Физика 9" }), "в архиве (последняя группа «Физика 9»)");
  assert.equal(M.phoneSharedLine(SHARED.phone_shared), "Этот телефон уже указан у ученика «Лола Каримова» (группа «Математика 5»)");
  assert.equal(M.phoneSharedLine([{ full_name: "А Б", groups: [] }, { full_name: "В Г", groups: ["X", "Y"] }]), "Этот телефон уже указан у учеников «А Б», «В Г» (группы «X», «Y»)");
  assert.equal(M.phoneSharedLine([]), "");
  // a candidate with a confirmed phone shows ONLY the confirmed ones; the rest are not asked (the server's rule: one confirmed candidate decides)
  const two = { candidates: [{ ...EXACT.candidates[0], student_id: "a", phone_match: false }, { ...EXACT.candidates[0], student_id: "b", phone_match: true }], exact: true, phone_shared: [] };
  assert.deepEqual(M.studentMatchView(two).candidates.map((c) => c.student_id), ["b"]);
  // the 409 of the creation
  const error = Object.assign(new Error(REFUSAL.body.detail.message), { status: 409, code: "STUDENT_NAME_MATCH", detail: REFUSAL.body.detail });
  assert.deepEqual(M.matchesOfRefusal(error, SHARED.phone_shared), { candidates: REFUSAL.body.detail.candidates, exact: false, phone_shared: SHARED.phone_shared });
  assert.equal(M.matchesOfRefusal(Object.assign(new Error("x"), { code: "OTHER" })), null);
  assert.equal(M.matchBlockReason(null, "none"), "");
  assert.equal(M.matchBlockReason(M.studentMatchView(NAME_ONLY), "none"), "Выберите, это тот же ученик или другой");
  assert.equal(M.matchBlockReason(M.studentMatchView(NAME_ONLY), "other"), "");
  assert.equal(M.matchBlockReason(M.studentMatchView(EXACT), "none"), "Выберите действие выше");
  assert.equal(M.matchBlockReason(M.studentMatchView(EXACT), "forced"), "");
  assert.equal(M.matchBlockReason(M.studentMatchView(NONE), "none"), "");
});

test("the network: no request while the pair is not complete; ONE request for a pair typed letter by letter; the next change - the next request", async () => {
  const { page, calls } = await open({ matches: NONE });
  await page.getByLabel("Имя и фамилия").pressSequentially(NAME, { delay: 15 });
  await page.waitForTimeout(900);
  assert.equal(matchCalls(calls).length, 0, "a name without a phone asks nothing");
  await page.getByLabel("Телефон ученика").fill(PHONE);
  await settled(page, calls, 1);
  assert.equal(matchCalls(calls).length, 1, "the whole pair letter by letter - one request");
  assert.equal(new URLSearchParams(matchCalls(calls)[0].query).get("full_name"), NAME);
  assert.equal(new URLSearchParams(matchCalls(calls)[0].query).get("phone"), "+998 90 123 45 67");
  await page.getByLabel("Имя и фамилия").pressSequentially("а", { delay: 15 });
  await settled(page, calls, 2);
  assert.equal(matchCalls(calls).length, 2, "one more letter - one more request");
  // the name typed again from the start: still one request per pause, not per letter
  await page.getByLabel("Имя и фамилия").fill("");
  await page.getByLabel("Имя и фамилия").pressSequentially("Тимур Рашидов", { delay: 15 });
  await settled(page, calls, 3);
  assert.equal(matchCalls(calls).length, 3);
});

for (const width of [1280, 375]) {
  test(`(${width}) r1a: the name matches, the phone does not confirm - the question, two answers, the button is off with the reason; the fields do not move`, async () => {
    const { page, calls, errors } = await open({ matches: NAME_ONLY, width });
    await page.getByLabel("Телефон ученика").fill(PHONE);
    await fillClass(page);
    await page.getByLabel("Имя и фамилия").pressSequentially("Джамшид К", { delay: 10 });
    await page.waitForTimeout(100);
    const before = await tops(page);
    await page.getByLabel("Имя и фамилия").pressSequentially("аримов", { delay: 10 });
    await block(page).waitFor();
    assert.deepEqual(await tops(page), before, "the fields stay where they were when the block appears");
    assert.equal(text(await block(page).innerText()), "В центре уже есть Джамшид Каримов Математика 8 · телефон не указан · 8 класс · добавлен 12.09.2026 Это один и тот же ученик? Да, это он — откроем его карточку Введённые данные не сохранятся Нет, это другой ученик — создадим нового");
    assert.equal(await create(page).isDisabled(), true);
    assert.equal(text(await page.locator('[data-testid="student-create-why"]').innerText()), "Выберите, это тот же ученик или другой");
    assert.equal(await create(page).getAttribute("aria-describedby"), "student-create-why");
    assert.equal(await page.locator('[role="radiogroup"][aria-label="Это один и тот же ученик?"] input:checked').count(), 0, "no answer is chosen for the person");
    // the block is over the button
    const order = await page.evaluate(() => { const b = document.querySelector('[data-testid="student-match"]').getBoundingClientRect(); const c = [...document.querySelectorAll("button")].find((e) => e.textContent.includes("Создать и получить")).getBoundingClientRect(); return b.bottom <= c.top; });
    assert.equal(order, true);
    await measure(page);
    await shot(page, "r1a", width);
    // «Нет, это другой» - the button is on, the reason is gone, the creation says «confirm_other»
    await page.getByTestId("student-match-other").click();
    assert.equal(await create(page).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="student-create-why"]').count(), 0);
    await create(page).click();
    await page.getByText("Диагностика готова!").waitFor();
    assert.equal(createCalls(calls).length, 1);
    assert.equal(createCalls(calls)[0].body.confirm_other, true);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) r1a: «Да, это он» opens the card of that student and creates nothing`, async () => {
    const { page, calls } = await open({ matches: NAME_ONLY, width });
    await fillForm(page);
    await block(page).waitFor();
    // the radio is a CHOICE, not an action: nothing leaves the page, the main button turns into «Открыть карточку ученика»
    await page.getByTestId("student-match-same").click();
    assert.equal(await page.getByRole("radio", { checked: true }).count(), 1);
    assert.deepEqual(await page.evaluate(() => window.__push ?? []), []);
    assert.equal(await openCard(page).isEnabled(), true);
    assert.equal(await create(page).count(), 0, "one main button: it is «Открыть карточку ученика» now");
    assert.equal(await page.locator('[data-testid="student-create-why"]').count(), 0);
    await measure(page);
    await shot(page, "r1a-same", width);
    await openCard(page).click();
    await page.waitForFunction(() => (window.__push ?? []).length > 0);
    assert.deepEqual(await page.evaluate(() => window.__push), [`/admin/students/${STUDENT_ID}`]);
    assert.equal(createCalls(calls).length, 0);
  });

  test(`(${width}) r1a: «Да» then «Нет, это другой» - the button is «Создать и получить ссылку» again (the last choice counts)`, async () => {
    const { page, calls } = await open({ matches: NAME_ONLY, width });
    await fillForm(page);
    await block(page).waitFor();
    await page.getByTestId("student-match-same").click();
    assert.equal(await openCard(page).count(), 1);
    await page.getByTestId("student-match-other").click();
    assert.equal(await openCard(page).count(), 0);
    assert.equal(await create(page).isEnabled(), true);
    assert.deepEqual(await page.evaluate(() => window.__push ?? []), []);
    assert.equal(createCalls(calls).length, 0);
  });

  test(`(${width}) r1a: several candidates - a choice from the list, each with the facts of the server; «Да» opens the one chosen`, async () => {
    const second = { ...NAME_ONLY.candidates[0], student_id: "s-2", full_name: "Джамшид Каримов", groups: [], archived: true, archived_group: "Физика 9", phone: "+998 91 111 22 33", class_level: 9, created_on: "2026-01-05" };
    const { page, calls } = await open({ matches: { ...NAME_ONLY, candidates: [NAME_ONLY.candidates[0], second] }, width });
    await fillForm(page);
    await block(page).waitFor();
    assert.match(text(await block(page).innerText()), /^В центре уже есть ученики с таким именем: 2 Это один и тот же ученик\?/);
    const rows = (await page.getByTestId("student-match-same").allInnerTexts()).map(text);
    assert.deepEqual(rows, [
      "Да, это Джамшид Каримов — откроем его карточку Математика 8 · телефон не указан · 8 класс · добавлен 12.09.2026. Введённые данные не сохранятся",
      "Да, это Джамшид Каримов — откроем его карточку в архиве (последняя группа «Физика 9») · +998 91 111 22 33 · 9 класс · добавлен 05.01.2026. Введённые данные не сохранятся",
    ]);
    assert.equal(await create(page).isDisabled(), true);
    await measure(page);
    await shot(page, "r1a-many", width);
    await page.getByTestId("student-match-same").nth(1).click();
    assert.deepEqual(await page.evaluate(() => window.__push ?? []), [], "the radio only chooses");
    assert.equal(await openCard(page).isEnabled(), true);
    await openCard(page).click();
    await page.waitForFunction(() => (window.__push ?? []).length > 0);
    assert.deepEqual(await page.evaluate(() => window.__push), ["/admin/students/s-2"]);
    assert.equal(createCalls(calls).length, 0);
  });

  test(`(${width}) r1b: the name and the phone match - «Такой ученик уже есть», «Открыть карточку» is the main action, «Всё равно создать нового» folds the block (r1b2), «Отменить» brings it back`, async () => {
    const { page, calls, errors } = await open({ matches: EXACT, width });
    await fillForm(page);
    await block(page).waitFor();
    assert.equal(text(await block(page).innerText()), "Такой ученик уже есть группа «Математика 8» · добавлен 12.09.2026 Открыть карточку введённые данные не сохранятся Всё равно создать нового");
    assert.equal(await page.getByRole("button", { name: "Открыть карточку" }).getAttribute("data-variant"), "primary");
    assert.equal(await page.getByRole("button", { name: "Всё равно создать нового" }).getAttribute("data-variant"), "ghost", "a text button, not a second main one");
    assert.equal(await create(page).isDisabled(), true);
    assert.equal(text(await page.locator('[data-testid="student-create-why"]').innerText()), "Выберите действие выше");
    await measure(page);
    await shot(page, "r1b", width);
    // the folded line
    await page.getByRole("button", { name: "Всё равно создать нового" }).click();
    assert.equal(text(await block(page).innerText()), "Создаём нового ученика с тем же именем и телефоном Отменить");
    assert.equal(await create(page).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="student-create-why"]').count(), 0);
    await measure(page);
    await shot(page, "r1b2", width);
    // back
    await page.getByRole("button", { name: "Отменить" }).click();
    assert.match(text(await block(page).innerText()), /^Такой ученик уже есть/);
    assert.equal(await create(page).isDisabled(), true);
    // the card
    await page.getByRole("button", { name: "Открыть карточку" }).click();
    await page.waitForFunction(() => (window.__push ?? []).length > 0);
    assert.deepEqual(await page.evaluate(() => window.__push), [`/admin/students/${EXACT.candidates[0].student_id}`]);
    assert.equal(createCalls(calls).length, 0);
    // and the creation after «Всё равно»
    await page.getByRole("button", { name: "Всё равно создать нового" }).click();
    await create(page).click();
    await page.getByText("Диагностика готова!").waitFor();
    assert.equal(createCalls(calls)[0].body.confirm_other, true);
    assert.deepEqual(errors, []);
  });

  test(`(${width}) r1c: the phone of a student with another name - a calm line, nothing is blocked, the creation does not carry confirm_other`, async () => {
    const { page, calls } = await open({ matches: SHARED, width });
    await fillForm(page, "Мадина Юсупова");
    await page.locator('[data-testid="student-match-phone-shared"]').waitFor();
    assert.equal(text(await page.locator('[data-testid="student-match-phone-shared"]').innerText()), "Этот телефон уже указан у ученика «Лола Каримова» (группа «Математика 5»)");
    assert.equal(await page.locator('[data-testid="student-match"]').count(), 0);
    assert.equal(await create(page).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="student-create-why"]').count(), 0);
    await measure(page);
    await shot(page, "r1c", width);
    await create(page).click();
    await page.getByText("Диагностика готова!").waitFor();
    assert.equal("confirm_other" in createCalls(calls)[0].body, false);
  });

  test(`(${width}) 409 STUDENT_NAME_MATCH on the creation (the check gave nothing): the same block with the candidates of the answer, no red line, nothing is created; after «другой» the second try says confirm_other`, async () => {
    let posts = 0;
    const { page, calls } = await open({ matches: { status: 500, json: { detail: { code: "X", message: "x" } } }, width, create: undefined });
    // the server of the test answers the creation by the rule: 409 without confirm_other, 200 with it
    await page.unroute?.("**/*").catch(() => {});
    await page.close();
    const run = await openPage(ctx.browser, "student-new.entry.tsx", (r) => {
      if (r.path === "/auth/org/students/matches") return { status: 500, json: { detail: { code: "X", message: "x" } } };
      if (r.path === "/auth/org/students" && r.method === "POST") { posts += 1; return r.body.confirm_other ? { json: { id: "s-new", full_name: NAME } } : { status: 409, json: REFUSAL.body }; }
      if (r.path === "/auth/org/diagnostics") return { json: { code: "ABC123", expires_at: null } };
      return null;
    }, { width, height: width === 375 ? 1700 : 1500 });
    await run.page.evaluate(() => window.mount());
    await fillForm(run.page);
    await run.page.waitForTimeout(900);
    assert.equal(await block(run.page).count(), 0, "a failed check shows nothing and blocks nothing");
    assert.equal(await run.page.getByText(/Не удалось|Ошибка/).count(), 0, "and says nothing red");
    assert.equal(await create(run.page).isEnabled(), true);
    await create(run.page).click();
    await block(run.page).waitFor();
    assert.match(text(await block(run.page).innerText()), /^В центре уже есть Джамшид Каримов Математика 8 · телефон не указан · 8 класс · добавлен 12\.09\.2026 Это один и тот же ученик\?/);
    assert.equal(await run.page.locator(".text-red-700").count(), 0, "no red line: the block says it");
    assert.equal(await create(run.page).isDisabled(), true);
    assert.equal(posts, 1);
    await shot(run.page, "r1a-409", width);
    await run.page.getByTestId("student-match-other").click();
    await create(run.page).click();
    await run.page.getByText("Диагностика готова!").waitFor();
    assert.equal(posts, 2);
    assert.equal(createCalls(run.calls)[1].body.confirm_other, true);
    assert.equal("confirm_other" in createCalls(run.calls)[0].body, false);
    void calls;
  });
}

test("a change of the name or the phone takes the block away and asks again; an answer of an old pair never shows on the new one", async () => {
  const { page, calls } = await open({ matches: (r) => (new URLSearchParams(r.query).get("full_name") === NAME ? { json: NAME_ONLY } : { json: NONE }) });
  await fillForm(page);
  await block(page).waitFor();
  await page.getByTestId("student-match-other").click();
  assert.equal(await create(page).isEnabled(), true);
  await page.getByLabel("Имя и фамилия").pressSequentially("ов", { delay: 10 });
  assert.equal(await block(page).count(), 0, "the pair changed: the block and the choice are gone at once");
  await settled(page, calls, 2);
  assert.equal(await block(page).count(), 0, "the new pair has no match");
  assert.equal(await create(page).isEnabled(), true);
  // back to the first pair: the question is asked again, the old choice does not come back
  await page.getByLabel("Имя и фамилия").press("Backspace");
  await page.getByLabel("Имя и фамилия").press("Backspace");
  await block(page).waitFor();
  assert.equal(await create(page).isDisabled(), true);
});

test("the creation of a student with no match is as before: no confirm_other, no block, no extra line under the button", async () => {
  const { page, calls } = await open({ matches: NONE });
  await fillForm(page);
  await settled(page, calls, 1);
  assert.equal(await page.locator('[data-testid="student-match"], [data-testid="student-create-why"]').count(), 0);
  await create(page).click();
  await page.getByText("Диагностика готова!").waitFor();
  assert.equal("confirm_other" in createCalls(calls)[0].body, false);
});
