// READY-1 ALGO-80 S-Q 55.11 (ALGO72_TAILS_SPEC Г4): the library of the teacher's exams when the exam service answers `GET /exams` with 503 «Не удалось проверить доступ к урокам замены. Повторите попытку.»
// (the cabinet failed; the answer has NO Retry-After: the screen asks again twice by itself, `staff-busy.ts`, then shows the server's words).  The REAL page in a real DOM; the server is played by the test.
// What the page must do: the words of the server + «Повторить»; the teacher's own list is NOT shown as «нет экзаменов»; the press loads the library again.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const WORDS = "Не удалось проверить доступ к урокам замены. Повторите попытку.";
const EXAM = { exam_id: "E1", title: "Итоговая работа по алгебре", status: "draft", group_id: null, group_name: null, is_pinned: false, delivery_mode: "online", created_at: "2026-11-20T08:00:00Z", updated_at: "2026-11-20T08:00:00Z" };
const LONG = "Итоговая контрольная работа по алгебре и началам анализа за первое полугодие для углублённого потока";
const TEACHER = { id: "u1", role: "teacher", org_role: "teacher" };
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: false }); } };
async function open(answer, width) {
  const run = await openPage(ctx.browser, "ds.entry.tsx", (request) => (request.path === "/exams" ? answer(request) : request.path === "/auth/org/groups" ? { json: [] } : null), { width, height: width === 375 ? 800 : 900, initScript: () => { window.__pathname = "/teacher/exams"; window.__search = "status=draft"; } });
  await run.page.evaluate((user) => window.mount("teacherExams", user), TEACHER);
  return run;
}
const page1 = (items) => ({ json: { items, total: items.length, page: 1, size: 50, has_more: false } });

for (const width of [1280, 375]) {
  test(`(${width}) 55.11 GET /exams answers 503 «Не удалось проверить доступ к урокам замены»: the server's words and «Повторить»; no «нет экзаменов»; the press loads the library again`, async () => {
    let broken = true;
    const { page, calls } = await open(() => (broken ? { status: 503, json: { detail: WORDS } } : page1([EXAM, { ...EXAM, exam_id: "E2", title: LONG }])), width);
    const block = page.getByRole("alert");
    await block.waitFor({ timeout: 30000 });
    assert.ok((await block.innerText()).includes("Не удалось загрузить экзамены"), "the title");
    assert.ok((await block.innerText()).includes(WORDS), "the words of the server, not rewritten");
    assert.equal(await block.getByRole("button", { name: "Повторить" }).count(), 1, "«Повторить» is there");
    const body = await page.locator("body").innerText();
    assert.doesNotMatch(body, /В этом разделе нет экзаменов|Ничего не найдено|нет экзаменов/, "a failed read is not «пусто»");
    // S-R 56.3: nothing was loaded - the five tiles of the summary say «—», not «0»
    const tiles = await page.locator("p.text-xl.font-bold").allInnerTexts();
    assert.deepEqual(tiles, ["—", "—", "—", "—", "—"], "a failed load has no numbers");
    assert.ok(calls.filter((c) => c.path === "/exams").length >= 3, "the page asked again by itself (first try + two repeats) before it said so");
    await shot(page, "exams-library-503", width);
    broken = false;
    await block.getByRole("button", { name: "Повторить" }).click();
    await page.getByText("Итоговая работа по алгебре").first().waitFor({ timeout: 30000 }).catch(async (e) => { console.log("BODY", (await page.locator("body").innerText()).slice(0, 600), JSON.stringify(calls.map((c) => c.path))); throw e; });
    assert.equal(await page.getByRole("alert").count(), 0, "the failure goes when the library came");
    assert.deepEqual(await page.locator("p.text-xl.font-bold").allInnerTexts(), ["0", "0", "0", "2", "0"], "the library came: the real numbers (two drafts)");
  });
}

// S-R: «Повторить» only where a repeat can help - 503 (above) and a cut line (status 0); a refusal 403 is told in the server's words with NO button (as the page of an exam)
const DENIED = "Нет доступа к библиотеке экзаменов.";
for (const width of [1280, 375]) {
  test(`(${width}) S-R GET /exams answers 403 «Нет доступа…»: the server's words, NO «Повторить», tiles «—», no «нет экзаменов»`, async () => {
    const { page, calls } = await open(() => ({ status: 403, json: { detail: DENIED } }), width);
    const block = page.getByRole("alert");
    await block.waitFor({ timeout: 30000 });
    assert.ok((await block.innerText()).includes("Не удалось загрузить экзамены"), "the title");
    assert.ok((await block.innerText()).includes(DENIED), "the words of the server");
    assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0, "a refusal is not repeated");
    assert.deepEqual(await page.locator("p.text-xl.font-bold").allInnerTexts(), ["—", "—", "—", "—", "—"]);
    assert.doesNotMatch(await page.locator("body").innerText(), /нет экзаменов|Ничего не найдено/);
    assert.equal(calls.filter((c) => c.path === "/exams").length, 1, "no repeat by itself either");
    await shot(page, "exams-library-403", width);
  });
}

test("S-R GET /exams: the line is cut (status 0) - «Повторить» is there and loads the library again", async () => {
  let cut = true;
  const { page } = await open(() => (cut ? { abort: true } : page1([EXAM])), 1280);
  const block = page.getByRole("alert");
  await block.waitFor({ timeout: 40000 });
  assert.equal(await block.getByRole("button", { name: "Повторить" }).count(), 1);
  cut = false;
  await block.getByRole("button", { name: "Повторить" }).click();
  await page.getByText("Итоговая работа по алгебре").first().waitFor({ timeout: 30000 });
  assert.equal(await page.getByRole("alert").count(), 0);
});

// S-W 61 №5 / №15: ONE rule of «Повторить» (`isTransientApiError`: 0, 408, 429, 5xx - the proxy's 502 / 504 too) and the tiles say «—» while the first load is on
for (const [status, name] of [[502, "exams-library-502"], [504, "exams-library-504"]]) for (const width of [1280, 375]) {
  test(`(${width}) S-W GET /exams answers ${status} (the proxy in front of the server): «Повторить» is there, the words of the answer stay, tiles «—», the press loads the library`, async () => {
    let broken = true;
    const { page } = await open(() => (broken ? { status, json: { detail: "Bad Gateway" } } : page1([EXAM])), width);
    const block = page.getByRole("alert");
    await block.waitFor({ timeout: 40000 });
    assert.equal(await block.getByRole("button", { name: "Повторить" }).count(), 1, `${status} is passing: a repeat can help`);
    assert.deepEqual(await page.locator("p.text-xl.font-bold").allInnerTexts(), ["—", "—", "—", "—", "—"]);
    await shot(page, name, width);
    broken = false;
    await block.getByRole("button", { name: "Повторить" }).click();
    await page.getByText("Итоговая работа по алгебре").first().waitFor({ timeout: 30000 });
    assert.equal(await page.getByRole("alert").count(), 0);
  });
}

for (const width of [1280, 375]) {
  test(`(${width}) S-W the first load is on (the answer has not come): the five tiles say «—», not «0»; when the library comes the numbers come`, async () => {
    let release; const held = new Promise((resolve) => { release = resolve; });
    const { page } = await open(async () => { await held; return page1([EXAM]); }, width);
    await page.waitForSelector("p.text-xl.font-bold");
    assert.deepEqual(await page.locator("p.text-xl.font-bold").allInnerTexts(), ["—", "—", "—", "—", "—"], "nothing is known yet");
    await shot(page, "exams-library-loading", width);
    release();
    await page.getByText("Итоговая работа по алгебре").first().waitFor({ timeout: 30000 });
    assert.deepEqual(await page.locator("p.text-xl.font-bold").allInnerTexts(), ["0", "0", "0", "1", "0"]);
  });
}
