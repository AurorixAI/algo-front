// UZ-С4 Б: the Excel tails of the screens.  The samples in `fixtures/uz-c4/` are the REAL answers of the routes (the tests of the server write them with C4_DUMP), in Russian and in Uzbek.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
require.extensions[".ts"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
const lib = (name) => require(path.join(root, "src/lib", name));
const sample = (name, lang) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/uz-c4", `${name}.${lang}.json`), "utf8"));

test("Б1: «У N групп нет цены» is folded by the CODE and the FIELDS of the issue - the same line from the Russian and from the Uzbek answer", () => {
  const R = lib("import-report.ts");
  const folded = {};
  for (const lang of ["ru", "uz"]) {
    const issues = sample("import_no_price", lang).issues;
    assert.equal(issues.filter((issue) => issue.code === "GROUP_NO_PRICE").length, 2, lang);
    const lines = R.importWarningLines(issues).filter((line) => line.names);
    assert.equal(lines.length, 1, `${lang}: ONE folded line`);
    assert.deepEqual(lines[0].names, ["6-Г", "7-Б"], lang);
    assert.match(lines[0].text, /^У 2 групп нет цены — /, lang);
    const tail = issues.find((issue) => issue.code === "GROUP_NO_PRICE").tail_text;
    assert.ok(lines[0].text.endsWith(` — ${tail}`), `${lang}: the tail is the field of the server (its words, in its language)`);
    folded[lang] = lines[0];
  }
  assert.notEqual(folded.ru.text, folded.uz.text, "the tail is the language of the person");
  // without the fields (an answer that has none) nothing is cut out of the sentence: the lines stay as the server wrote them
  const bare = sample("import_no_price", "ru").issues.map(({ group, tail_text, ...rest }) => rest);
  assert.equal(R.importWarningLines(bare).filter((line) => line.names).length, 0);
  assert.equal(R.importWarningLines(bare).filter((line) => /у группы нет цены/.test(line.text)).length, 2);
});

test("Б2: the codes of the files that the screen has no text of its own for show the words of the SERVER", () => {
  const O = lib("openings.ts");
  for (const code of ["COLUMN_MISSING", "COLUMN_TWICE", "SHEET_TWICE", "NONE_NOT_YES", "COLUMN_UNKNOWN"]) {
    assert.equal(O.OPENINGS_ERROR_TEXT[code], undefined, `${code}: no text of the screen`);
    for (const words of ["Колонка «Долг» в файле дважды", "«Qarz» ustuni faylda ikki marta"]) {
      assert.equal(O.itemErrorText(code, words), words, `${code}: the row says the server's words`);
      const failure = O.classifyOpeningsError({ status: 422, code, message: words, detail: { code, message: words } });
      assert.equal(failure.message, words, `${code}: the refusal says the server's words`);
    }
  }
});

test("Б2: the notes of the file (COLUMN_UNKNOWN of «Остатки») are read from the answer and shown as they came", () => {
  const O = lib("openings.ts");
  const answer = (lang) => O.normalizeImport({ file: { rows_read: 3, notes: [{ code: "COLUMN_UNKNOWN", message: lang === "uz" ? "«Qarz» (F) ustuni tanilmadi — undagi maʼlumotlar yuklanmaydi" : "Колонка «Долг» (F) не узнана — её данные не загружены" }] }, rows: [], batch_items: [], items: [] });
  assert.deepEqual(answer("ru").file.notes, [{ code: "COLUMN_UNKNOWN", message: "Колонка «Долг» (F) не узнана — её данные не загружены" }]);
  assert.equal(answer("uz").file.notes[0].code, "COLUMN_UNKNOWN");
  assert.deepEqual(O.normalizeImport({ file: {}, rows: [], batch_items: [], items: [] }).file.notes, [], "a server without the notes: none");
  const dialog = fs.readFileSync(path.join(root, "src/components/payments/openings-dialogs.tsx"), "utf8");
  assert.match(dialog, /data-testid="openings-excel-notes"[\s\S]*report\.file\.notes|report\.file\.notes[\s\S]*data-testid="openings-excel-notes"/);
});

test("Б3: the name of the template is the SERVER's (Content-Disposition, in the language of the person); ours is the fallback only", async () => {
  const api = fs.readFileSync(path.join(root, "src/lib/api.ts"), "utf8");
  assert.match(api, /downloadImportTemplate: \(\): Promise<\{ blob: Blob; filename: string \}> =>\s*fetchFile\("\/auth\/org\/import\/template", IMPORT_TEMPLATE_FALLBACK_NAME/);
  const modal = fs.readFileSync(path.join(root, "src/components/import/import-modal.tsx"), "utf8");
  assert.match(modal, /const \{ blob, filename \} = await orgApi\.downloadImportTemplate\(\);\s*saveBlobAs\(blob, filename\)/);
  assert.doesNotMatch(modal, /algo_import_template\.xlsx/);
  const P = lib("payroll.ts");
  assert.equal(P.filenameFromContentDisposition(`attachment; filename*=UTF-8''${encodeURIComponent("Shablon_import.xlsx")}`, "algo_import_template.xlsx"), "Shablon_import.xlsx");
  assert.equal(P.filenameFromContentDisposition(`attachment; filename*=UTF-8''${encodeURIComponent("Шаблон_импорта.xlsx")}`, "algo_import_template.xlsx"), "Шаблон_импорта.xlsx");
  assert.equal(P.filenameFromContentDisposition(null, "algo_import_template.xlsx"), "algo_import_template.xlsx");
});

test("Б4: every name of a column or a sheet that the screens say in «» is the name of the file of the SAME language (the table of the server, excel_names.py)", () => {
  const table = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/uz-c4/excel_names.json"), "utf8"));
  const names = ["paid", "debt", "debt_on", "none", "lessons", "max_students", "student_id", "membership_id", "group_name", "sheet_openings", "sheet_students", "sheet_groups", "sheet_info"];
  const short = (text) => [text.replace(/\*/g, ""), text.replace(/\*/g, "").split(/ \(|, /)[0]];
  const apostrophes = (text) => text.replace(/[\u02bb\u02bc\u2018\u2019\u0060\u00b4\u2032\u201b']/g, "ʻ");
  const entries = fs.readdirSync(path.join(root, "i18n/uz")).filter((file) => file.endsWith(".json")).flatMap((file) => {
    const body = JSON.parse(fs.readFileSync(path.join(root, "i18n/uz", file), "utf8"));
    return Array.isArray(body) ? body : body.entries ?? body.messages ?? [];
  });
  let seen = 0;
  const wrong = [];
  for (const entry of entries) {
    if (typeof entry.ru !== "string" || typeof entry.uz !== "string") continue;
    for (const key of names) {
      const [ru, uz] = table[key];
      for (const word of short(ru).filter((w) => w.length >= 4)) {
        if (!entry.ru.includes(`«${word}»`)) continue;
        seen += 1;
        if (!short(uz).some((u) => apostrophes(entry.uz).includes(`«${apostrophes(u)}`))) wrong.push(`${key}: ${entry.ru.slice(0, 70)} -> ${entry.uz.slice(0, 90)}`);
      }
    }
  }
  assert.ok(seen >= 20, `the scan saw ${seen} names`);
  assert.deepEqual(wrong, []);
  // «Долг на дату» is «Qarz sanasi» (the column takes a date): the old «Sanadagi qarz» is nowhere on the screens
  assert.equal(table.debt_on[1], "Qarz sanasi");
  for (const entry of entries) assert.doesNotMatch(String(entry.uz), /Sanadagi qarz/);
});
