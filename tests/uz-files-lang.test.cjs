// UZ П5: the language of the person goes with the requests of FILES too (a template, an export, an upload, a printed exam).  Before the fix only the JSON clients sent `X-Lang`,
// so an Uzbek owner got the Russian file and the Russian refusals of his upload.
const test = require("node:test");
const assert = require("node:assert/strict");
const { load } = require("./helpers/uz-build.cjs");

/** Every request of `run(api)`: [path, value of X-Lang, the headers]. The first answer of each path is `status` (401 = the repeated request is seen too). */
async function requestsOf(lang, run) {
  const seen = [];
  const before = global.fetch;
  global.fetch = async (url, init = {}) => {
    seen.push([String(url).replace(/^https?:\/\/[^/]+/, "").split("?")[0], new Headers(init.headers).get("x-lang"), init]);
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try { await run(load(lang)("lib/api.ts")); } finally { global.fetch = before; }
  return seen;
}

const file = () => new File([new Uint8Array([80, 75, 3, 4])], "f.xlsx");
const FILE_REQUESTS = {
  "the template of the import": ["/auth/org/import/template", (m) => m.orgApi.downloadImportTemplate()],
  "the preview of the import": ["/auth/org/import/preview", (m) => m.orgApi.importPreview(file())],
  "the commit of the import": ["/auth/org/import/commit", (m) => m.orgApi.importCommit(file())],
  "the file of the openings": ["/auth/org/opening-balances/export", (m) => m.orgApi.exportOpenings({})],
  "the upload of the openings": ["/auth/org/opening-balances/import/preview", (m) => m.orgApi.importOpeningsPreview(file())],
};

for (const lang of ["uz", "ru"]) {
  for (const [name, [path, run]] of Object.entries(FILE_REQUESTS)) {
    test(`X-Lang: ${lang} goes with ${name}`, async () => {
      const seen = (await requestsOf(lang, async (m) => { await run(m).catch(() => undefined); })).filter(([url]) => url.endsWith(path));
      assert.ok(seen.length >= 1, `the request ${path} was sent`);
      for (const [url, value] of seen) assert.equal(value, lang, url);
    });
  }
}

test("an upload keeps the boundary of the browser: no Content-Type is set by hand", async () => {
  const [[, , init]] = await requestsOf("uz", async (m) => { await m.orgApi.importPreview(file()).catch(() => undefined); });
  assert.equal(new Headers(init.headers).get("content-type"), null);
  assert.ok(init.body instanceof FormData);
});

test("a text the database keeps in Russian (the topic «Занятие», «Урока не было», «Урок был…») is shown in the language of the reader; the words of a person go through", () => {
  const ru = load("ru")("lib/shown-stored.ts"), uz = load("uz")("lib/shown-stored.ts");
  for (const text of ["Занятие", "Урока не было", "Урок был: отмена не подтверждена", "Математика"]) {
    assert.equal(ru.shownStored(text), text);
    assert.ok(!/[А-Яа-яЁё]/.test(uz.shownStored(text)), `${text} -> ${uz.shownStored(text)}`);
  }
  for (const own of ["Преподаватель заболел", "", "Занятие 5: дроби"]) { assert.equal(ru.shownStored(own), own); assert.equal(uz.shownStored(own), own); }
  // the reasons in the history of an exam: the words of ours change, the date, the time and what a person typed do not
  for (const [stored, shown] of [
    ["Урок завершён", "Dars yakunlandi"], ["Группа архивирована", "Guruh arxivlangan"], ["Изменено постоянное расписание", "Doimiy jadval oʻzgartirildi"],
    ["Изменены: день недели, аудиторию", "Oʻzgartirilgan: hafta kuni, xona"], ["Выходной (Хайит (1-й день))", "Dam olish kuni (Хайит (1-й день))"],
    ["Перенесён на 05.11, 10:00–11:30: зал занят: ремонт", "05.11 sanasiga koʻchirildi, 10:00–11:30: зал занят: ремонт"],
  ]) { assert.equal(ru.shownStored(stored), stored); assert.equal(uz.shownStored(stored), shown); }
  for (const own of ["Изменены: планы школы", "Выходной день у ребёнка", "Перенесён на завтра"]) { assert.equal(ru.shownStored(own), own); assert.equal(uz.shownStored(own), own); }
  // the text that goes TO the server stays Russian in both builds
  assert.equal(load("uz")("lib/server-texts.ts").TOPIC_STORED, "Занятие");
  assert.equal(load("uz")("lib/schedule-card-actions.ts").lessonTitle({ topic: "Занятие" }, "7A"), uz.shownStored("Занятие"));
});
