// UZ-С4 Б2 (the notes of the file «Остатки», COLUMN_UNKNOWN): the REAL dialog in a real DOM at 1280 and 375, the note in the words of the server in both languages, with a long header too.
// The answer is the sample of the server (O09) with the notes the server writes (`tests/test_uz_c4_openings_pg.py`: `file.notes`).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { openPage } = require("./helpers/dom-page.cjs");
const { setup } = require("./helpers/money2-w2.cjs");

const SHOTS = process.env.UZ_C4_SHOTS || "";
const O09 = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/openings/O09_import_preview.json"), "utf8"));
const NOTES = {
  ru: [{ code: "COLUMN_UNKNOWN", message: "Колонка «Долг» (F) не узнана — её данные не загружены" }],
  uz: [{ code: "COLUMN_UNKNOWN", message: "«Qarz» (F) ustuni tanilmadi — undagi maʼlumotlar yuklanmaydi" }],
  long: [{ code: "COLUMN_UNKNOWN", message: "Колонка «Остаток долга учеников по состоянию на начало учёта в центре, сум» (K) не узнана — её данные не загружены" }, { code: "COLUMN_UNKNOWN", message: "Колонка «Долг» (F) не узнана — её данные не загружены" }],
};
const ctx = setup(test);          // the browser and the tailwind CSS of the project (the page looks as it does in the product)

for (const width of [1280, 375]) {
  for (const kind of ["ru", "uz", "long"]) {
    test(`(${width}) ${kind}: the notes of the file stand under the line of the count, in the words of the server, nothing goes sideways`, async () => {
      const { page } = await openPage(ctx.browser, "openings-excel.entry.tsx", () => null, { width, height: width === 375 ? 1400 : 1000 });
      await page.evaluate((answer) => window.mount(answer), { ...O09, file: { ...O09.file, notes: NOTES[kind] } });
      await page.waitForSelector('[data-testid="openings-excel-notes"]');
      const notes = await page.locator('[data-testid="openings-excel-note"]').allTextContents();
      assert.deepEqual(notes.map((text) => text.trim()), NOTES[kind].map((note) => note.message));
      assert.equal(await page.locator('[data-testid="openings-excel-note"]').first().getAttribute("data-code"), "COLUMN_UNKNOWN");
      assert.equal(await page.locator('[data-testid="openings-excel-notes"]').isVisible(), true, "visible at once: no scroll, no press");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, "no sideways scroll");
      const box = await page.locator('[data-testid="openings-excel-notes"]').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `the notes are inside the screen: ${JSON.stringify(box)}`);
      const line = await page.locator('[data-testid="openings-excel-file-line"]').boundingBox();
      assert.ok(box.y >= line.y + line.height - 1, "under the line of the count");
      await page.waitForTimeout(450);          // the window has stopped its opening
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, `notes-${kind}-${width}.png`) }); }
      await page.close();
    });
  }
}

test("a file without notes shows no block at all", async () => {
  const { page } = await openPage(ctx.browser, "openings-excel.entry.tsx", () => null, { width: 1280, height: 900 });
  await page.evaluate((answer) => window.mount(answer), O09);
  await page.waitForSelector('[data-testid="openings-excel-file-line"]');
  assert.equal(await page.locator('[data-testid="openings-excel-notes"]').count(), 0);
  await page.close();
});
