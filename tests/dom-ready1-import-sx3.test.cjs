// READY-1 ALGO-80 S-X3 (SPEC 70.2): the window of the import after the check of Opus.  The REAL ImportModal in a real DOM; the server is the stand of the samples (`Q.server`, `Q.writeStand`).
//  1. the same file after the person has fixed it on the disk: the field forgets the value after every choice, the file is READ into memory at the choice and only the read bytes are sent; a second choice compares the CONTENT
//     (the same bytes - the answers stay, other bytes - the answers begin again); a file that cannot be read says so (not «нет связи»); the hint «Исправили файл?» stands under the name;
//  2. «Всё уже записано» only when no row was skipped; otherwise «Больше добавлять нечего. Пропущено: N — причины ниже» - on every way back (a cut line, a 409 and «Проверить», the write of another person);
//  3. the write of the person's own that was cut: «Проверить» after it does not say «данные изменились»; the write of another person still does;
//  4. the refusal that a person can not meet (a payment: the sum and the date) is gone; the text of the off button after a refusal with no way out stays - the 403 without a code reaches it.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain: text } = require("./helpers/server-words.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const WORK = path.join(__dirname, "..", "..", "artifacts", "money1-stage", ".cache", "sx3", "files");
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const NEW = /^Новый ученик/;
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const lost = (page) => page.locator('[data-testid="import-commit-lost"]');
const busyLine = (page) => page.locator('[data-testid="import-commit-busy"]');
const changed = (page) => page.locator('[data-testid="import-changed"]');
const previews = (calls) => calls.filter((c) => c.path === "/auth/org/import/preview");
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
const onDisk = (content, name = "import.xlsx") => {
  fs.mkdirSync(WORK, { recursive: true });
  const dir = fs.mkdtempSync(path.join(WORK, "f-"));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content);
  return file;
};
async function mounted(answer, { width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  run.page.setDefaultTimeout(15000);
  await run.page.evaluate(() => window.mount());
  return run;
}
async function open(answer, { width = 1280 } = {}) {
  const run = await mounted(answer, { width });
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const twoRows = () => {
  const out = Q.load("preview_s2_matches");
  out.review = out.review.filter((r) => r.row <= 3);
  out.situations = out.situations.filter((one) => one.key === "similar").map((one) => ({ ...one, count: 2 }));
  out.counts = { ...out.counts, students_total: 2, students_pending: 2, students_unchanged: 0, students_existing: 2, students_new: 0, students_enrolled: 0 };
  return out;
};
const raw = (call) => call.raw ?? "";

// ───────────────────────── 1. the same file after the person has fixed it ─────────────────────────
test("70.2.1 A: the field forgets its value after a choice (the same path can be chosen again)", async () => {
  const { page } = await mounted(Q.server(twoRows()));
  await page.setInputFiles('input[type="file"]', onDisk("VERSION-A"));
  await page.getByText("import.xlsx").first().waitFor();
  assert.equal(await page.locator('input[type="file"]').evaluate((input) => input.value), "", "the value of the field is empty: a second choice of the same path fires `change` again");
  await page.close();
});

for (const width of [1280, 375]) {
  test(`(${width}) 70.2.1 B: a file on the DISK - chosen, changed on the disk, «Далее» sends what was READ at the choice; «Назад», the same bytes - the answers stay; other bytes - the answers begin again`, async () => {
    const server = Q.server(twoRows());
    const { page, calls } = await mounted(server, { width });
    const first = onDisk("VERSION-A");
    await page.setInputFiles('input[type="file"]', first);
    await page.getByText("import.xlsx").first().waitFor();
    assert.equal(await page.getByText("Исправили файл? Выберите его ещё раз").count(), 1, "the hint under the name of the file");
    fs.writeFileSync(first, "VERSION-B-FIXED");                    // the person fixes the file in Excel while the window is open
    await page.getByRole("button", { name: "Далее" }).click();
    await page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
    assert.equal(await page.locator('[role="alert"]').count(), 0, "no «нет связи»: the file was read at the choice");
    assert.match(raw(previews(calls)[0]), /VERSION-A/, "the first count carries the bytes read at the choice");
    assert.doesNotMatch(raw(previews(calls)[0]), /VERSION-B/);
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    assert.ok(Object.keys(Q.decisionsOf(previews(calls).at(-1)).answers).includes("3"), "an answer of the person is on the list");
    // «Назад», the SAME bytes in another file of the disk: the answers stay and go in the first count of the step
    await page.getByRole("button", { name: "Назад" }).click();
    await page.setInputFiles('input[type="file"]', onDisk("VERSION-A"));
    await page.getByRole("button", { name: "Далее" }).click();
    await page.waitForSelector('[data-testid="import-counters"]');
    await settle(page);
    const same = previews(calls).at(-1);
    assert.match(raw(same), /VERSION-A/);
    assert.ok(Object.keys(Q.decisionsOf(same)?.answers ?? {}).includes("3"), "the same bytes: the answer of row 3 goes with the count");
    assert.equal(await page.locator('[data-testid="import-match-folded"][data-row="3"]').count(), 1, "the answer stands: row 3 is a folded answered row, not a question again");
    // «Назад», the FIXED file (the same path, other bytes): the answers begin again
    const before = previews(calls).length;
    await page.getByRole("button", { name: "Назад" }).click();
    await page.setInputFiles('input[type="file"]', first);
    await page.getByRole("button", { name: "Далее" }).click();
    await page.waitForFunction(() => document.querySelector('[data-testid="import-counters"]'));
    await settle(page);
    const fixed = previews(calls)[before];
    assert.match(raw(fixed), /VERSION-B-FIXED/, "the new bytes are sent");
    assert.deepEqual(fixed && Q.decisionsOf(fixed), null, "other bytes: no answer and no token of the old plan go with the count");
    assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false, "the answers begin again");
    await page.close();
  });
}

for (const width of [1280, 375]) {
test(`(${width}) 70.2.1 C: a file that can not be read - «Не удалось прочитать файл. Выберите его ещё раз», not «нет связи»; nothing is sent`, async () => {
  const { page, calls } = await mounted(Q.server(twoRows()), { width });
  await page.evaluate(() => { Blob.prototype.arrayBuffer = () => Promise.reject(new DOMException("changed", "NotReadableError")); });
  await page.setInputFiles('input[type="file"]', onDisk("VERSION-A"));
  await page.locator('[role="alert"]').waitFor();
  assert.equal(text(await page.locator('[role="alert"]').innerText()), "Не удалось прочитать файл. Выберите его ещё раз");
  assert.equal(await page.getByRole("button", { name: "Далее" }).isDisabled(), true, "no file is chosen");
  assert.equal(previews(calls).length, 0);
  await shot(page, "sx3-file-unreadable", width);
  await page.close();
});

test(`(${width}) 70.2.1 D: the hint «Исправили файл? Выберите его ещё раз» is under the name of the file on the first step, and only with a file`, async () => {
  const { page } = await mounted(Q.server(twoRows()), { width });
  assert.equal(await page.getByText("Исправили файл?").count(), 0, "no file - no hint");
  await page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await page.getByText("Исправили файл? Выберите его ещё раз").waitFor();
  await shot(page, "sx3-file-hint", width);
  await page.close();
});
}

// ───────────────────────── 2. «всё уже записано» only with nothing skipped ─────────────────────────
const base = () => Q.load("preview_s5_answered");
const doneWith = (skipped) => {
  const out = Q.writtenFile(base());
  const refused = (out.skipped ?? []).filter((one) => one.kind === "refused");
  const info = (out.skipped ?? []).filter((one) => one.kind !== "refused");
  const model = refused[0] ?? base().skipped.find((one) => one.kind === "refused");
  out.skipped = [...info, ...Array.from({ length: skipped }, (_, i) => ({ ...model, row: 40 + i, student: `Ученик ${i + 1}` }))];
  out.counts = { ...out.counts, students_skipped: skipped };
  return out;
};
const ALL = "Запись закончилась. Файл проверен заново — всё уже записано.";
const CUT_ALL = "Связь прервалась во время записи. Файл проверен заново — всё уже записано.";
const NOTHING = (n) => `Больше добавлять нечего. Пропущено: ${n} — причины ниже`;
const paths = {
  "обрыв": { own: true, run: async (stand, page) => { await commitButton(page).click(); await lost(page).waitFor(); }, commit: (st) => { st.finish(); return { abort: true }; }, all: CUT_ALL },
  "409 и «Проверить»": { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; }, run: async (stand, page) => { await commitButton(page).click(); await busyLine(page).waitFor(); stand.finish(); await busyLine(page).getByRole("button", { name: "Проверить" }).click(); await lost(page).waitFor(); }, all: ALL },
  "чужая запись (окно открыто во время записи)": { opened: true, run: async (stand, page) => { await busyLine(page).waitFor(); stand.finish(); await busyLine(page).getByRole("button", { name: "Проверить" }).click(); await lost(page).waitFor(); }, all: ALL },
};
for (const [name, way] of Object.entries(paths)) {
  for (const width of [1280, 375]) {
    for (const skipped of [0, way.own ? 5 : 12]) {      // a write of 30 rows into a group of 25 places: 5 are not added (the person's own); another person's write + 12 rows into a full group
      test(`(${width}) 70.2.2 «${name}»: ${skipped} не добавлено - ${skipped === 0 ? "«всё уже записано»" : "«Больше добавлять нечего…»"}`, async () => {
        const stand = Q.writeStand(base(), doneWith(skipped), { commit: way.commit });
        if (way.opened) stand.start();
        const { page } = await open(stand.answer, { width });
        await way.run(stand, page);
        // the line first says «…проверяем файл ещё раз» and then the verdict of the second look: the final one is awaited, not a pause
        await page.waitForFunction(() => { const line = document.querySelector('[data-testid="import-commit-lost"]'); return !!line && !/проверяем файл ещё раз/.test(line.textContent || ""); }, null, { timeout: 30000 });
        const words = text(await lost(page).innerText());
        if (skipped === 0) {
          assert.equal(words, way.all);
          assert.equal(await page.getByRole("button", { name: "Закрыть — файл записан", exact: true }).count(), 1);
        } else {
          assert.equal(words, NOTHING(skipped), "the heading and the body say ONE thing: nothing to add, N not added, the reasons are below");
          assert.doesNotMatch(await dialog(page).innerText(), /всё уже записано|файл записан/, "no word of «всё записано» when rows are not added");
          assert.equal(await page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).count(), 1, "the way out is «Закрыть» (the button of the footer, not the cross)");
          assert.equal(await page.locator('[data-testid="import-reasons"]').count(), 1, "the reasons are below");
          assert.equal(await page.locator('[data-testid="import-counters"] li b').nth(2).innerText(), String(skipped), "the same number as the counter «Будет пропущено»");
          assert.equal(await commitButton(page).count(), 0);
          await shot(page, `sx3-nothing-to-add-${way.own ? "own" : "foreign"}-${skipped}`, width);
        }
        assert.equal(await changed(page).count(), 0);
        await page.close();
      });
    }
  }
}

// ───────────────────────── 3. the person's own cut write is no news ─────────────────────────
const moved = (plan) => ({ ...plan, plan_token: "m".repeat(64) });
const leftOver = () => moved(base());          // after the write something is left, in a plan with a token of its own
test("70.2.3 A: the person's OWN write was cut and is still on; it ends; «Проверить» - the plan moved by that write is no news: no «Данные в центре изменились»", async () => {
  const stand = Q.writeStand(base(), leftOver(), { commit: (st) => { if (st.commits === 1) { st.start(); return { abort: true }; } return null; } });
  const { page } = await open(stand.answer);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  stand.finish();
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
  await settle(page);
  assert.equal(await changed(page).count(), 0, "the centre was changed by the person's own write: no «Данные в центре изменились»");
  assert.equal(await page.getByText("Данные в центре изменились").count(), 0);
  assert.equal(await commitButton(page).isDisabled(), false, "something is left: the write is possible");
  await page.close();
});

test("70.2.3 B (the pair): the write of ANOTHER person (a 409) ends with a plan of another token - «Данные в центре изменились» stays", async () => {
  const stand = Q.writeStand(base(), leftOver(), { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; } });
  const { page } = await open(stand.answer);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  stand.finish();
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await changed(page).waitFor();
  assert.match(text(await changed(page).innerText()), /^Данные в центре изменились/);
  await page.close();
});
