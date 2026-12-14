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
    assert.ok(calls.filter((c) => c.path === "/exams").length >= 3, "the page asked again by itself (first try + two repeats) before it said so");
    await shot(page, "exams-library-503", width);
    broken = false;
    await block.getByRole("button", { name: "Повторить" }).click();
    await page.getByText("Итоговая работа по алгебре").first().waitFor({ timeout: 30000 }).catch(async (e) => { console.log("BODY", (await page.locator("body").innerText()).slice(0, 600), JSON.stringify(calls.map((c) => c.path))); throw e; });
    assert.equal(await page.getByRole("alert").count(), 0, "the failure goes when the library came");
  });
}
