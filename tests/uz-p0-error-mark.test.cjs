// UZ P0 (screens): an answer's text is OUR server's when the server says so (header `X-Algo-Message: 1`; a `code` or `value_error` alone is not a mark),
// not when it has Cyrillic letters.  Without a mark the old rule stands (only Cyrillic is shown).  For each place: with the mark / without it / OTHER text with the same mark.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
require.extensions[".ts"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
require.extensions[".tsx"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
const lib = (name) => require(path.join(root, "src/lib", name));
const E = lib("error-body.ts");
const H = lib("http-json.ts");
const S = lib("store.ts");

const withHeader = { headers: { get: (n) => (n.toLowerCase() === "x-algo-message" ? "1" : null) } };
const noHeader = { headers: { get: () => null } };

test("hasServerMessageHeader: only the value 1 counts; a fake without headers is not marked", () => {
  assert.equal(E.hasServerMessageHeader(withHeader), true);
  assert.equal(E.hasServerMessageHeader(noHeader), false);
  assert.equal(E.hasServerMessageHeader({}), false);
  assert.equal(E.hasServerMessageHeader(null), false);
});

test("error-body.ts:122 errorMessageOf: header decides - Latin text with the header is shown, the same text without it is not", () => {
  const body = { detail: "Guruh topilmadi" };
  assert.equal(E.errorMessageOf(E.parseErrorBody(body, true), "ЗАПАСНОЙ", 404), "Guruh topilmadi");
  assert.equal(E.errorMessageOf(E.parseErrorBody(body, false), "ЗАПАСНОЙ", 404, true), "ЗАПАСНОЙ");
  // another text with the same header: the text no longer decides
  assert.equal(E.errorMessageOf(E.parseErrorBody({ detail: "Boshqa matn 5 so'm" }, true), "ЗАПАСНОЙ", 404), "Boshqa matn 5 so'm");
  // old server (no header, Cyrillic): as before
  assert.equal(E.errorMessageOf(E.parseErrorBody({ detail: "Группа не найдена" }, false), "ЗАПАСНОЙ", 404), "Группа не найдена");
  // a framework default is not ours
  assert.equal(E.errorMessageOf(E.parseErrorBody({ detail: "Not Found" }, false), "ЗАПАСНОЙ", 404, true), "ЗАПАСНОЙ");
});

test("error-body.ts: a machine code or a value_error is NOT a mark - an English text of our own validator stays hidden, a Russian one is shown as before", () => {
  // auth schemas.py answers «Invalid email format» with type value_error: a person must keep seeing the Russian fallback
  const english = { detail: [{ loc: ["body", "email"], type: "value_error", msg: "Value error, Invalid email format" }] };
  assert.equal(E.errorMessageOf(E.parseErrorBody(english), "ЗАПАСНОЙ", 422, true), "ЗАПАСНОЙ");
  assert.equal(E.errorMessageOf(E.parseErrorBody({ detail: { code: "X", message: "Something went wrong" } }), "ЗАПАСНОЙ", 400, true), "ЗАПАСНОЙ");
  const russian = { detail: [{ loc: ["body", "a"], type: "value_error", msg: "Value error, Телефон неверен" }, { loc: ["body", "b"], type: "missing", msg: "Field required" }] };
  assert.equal(E.errorMessageOf(E.parseErrorBody(russian), "ЗАПАСНОЙ", 422, true), "Телефон неверен");
  // the same code WITH the header: the server says the text is for people
  assert.equal(E.errorMessageOf(E.parseErrorBody({ detail: { code: "X", message: "Xato yuz berdi" } }, true), "ЗАПАСНОЙ"), "Xato yuz berdi");
});

test("http-json.ts:88,93 errorFromBody: message and fields follow the mark", () => {
  const marked = H.errorFromBody(400, { detail: "Telefon band", fields: { phone: "Raqam band" } }, undefined, true);
  assert.equal(marked.message, "Telefon band");
  assert.equal(marked.fields.phone, "Raqam band");
  const other = H.errorFromBody(400, { detail: "Boshqa", fields: { phone: "Boshqa raqam" } }, undefined, true);
  assert.equal(other.message, "Boshqa");
  assert.equal(other.fields.phone, "Boshqa raqam");
  // no mark, Latin: the old calm phrases
  const bare = H.errorFromBody(400, { detail: "Telefon band", fields: { phone: "Raqam band" } });
  assert.notEqual(bare.message, "Telefon band");
  assert.equal(bare.fields.phone, "Проверьте это поле");
  // old server, Cyrillic: as before
  assert.equal(H.errorFromBody(400, { detail: "Телефон занят" }).message, "Телефон занят");
  assert.equal(H.errorFromBody(404, { detail: "Not Found" }).message, "Не найдено.");
});

test("http-json createJsonClient reads the header of the response", async () => {
  const response = (marked) => ({ ok: false, status: 400, headers: { get: (n) => (marked && n.toLowerCase() === "x-algo-message" ? "1" : null) }, json: async () => ({ detail: "Telefon band" }) });
  for (const [marked, want] of [[true, "Telefon band"], [false, H.errorFromBody(400, {}).message]]) {
    const request = H.createJsonClient({ baseUrl: "/api", fetchImpl: async () => response(marked) });
    await assert.rejects(request("/x"), (error) => error.message === want);
  }
});

test("store.ts accessProblemOf: the server's mark shows the text in any language; no mark - the screen's own words, whatever the alphabet (UZ-С4)", () => {
  assert.equal(S.accessProblemOf({ status: 403, message: "Markaz faol emas", fromServer: true }), "Markaz faol emas");
  assert.equal(S.accessProblemOf({ status: 403, message: "Boshqa matn", fromServer: true }), "Boshqa matn");
  assert.equal(S.accessProblemOf({ status: 403, message: "Markaz faol emas" }), S.ACCESS_CLOSED_TEXT);
  assert.equal(S.accessProblemOf({ status: 403, message: "Forbidden", fromServer: false }), S.ACCESS_CLOSED_TEXT);
  assert.equal(S.accessProblemOf({ status: 403, message: "Центр не активен", fromServer: true }), "Центр не активен");
  assert.equal(S.accessProblemOf({ status: 403, message: "Центр не активен" }), S.ACCESS_CLOSED_TEXT, "Cyrillic without the mark is not read as ours any more");
  assert.equal(S.accessProblemOf({ status: 401, message: "x", fromServer: true }), null);
});

test("api.ts apiErrorOf: `fromServer` follows the header; Latin text with the header reaches the person, without it the screen's own words stay", async () => {
  global.window = { location: { pathname: "/owner/settings", search: "", href: "" } };
  global.localStorage = { removeItem() {}, getItem: () => null, setItem() {} };
  Object.defineProperty(globalThis, "navigator", { value: { locks: null }, configurable: true, writable: true });
  const file = path.join(root, "src/lib/api.ts");
  delete require.cache[file];
  const { orgApi } = require(file);
  const run = async (detail, marked) => {
    global.fetch = async () => ({ ok: false, status: 409, headers: { get: (n) => (marked && n.toLowerCase() === "x-algo-message" ? "1" : null) }, json: async () => ({ detail }), text: async () => JSON.stringify({ detail }) });
    try { await orgApi.importPreview({ name: "a.xlsx" }); } catch (error) { return error; }
    assert.fail("expected a rejection");
  };
  const marked = await run("Import ketmoqda", true);
  assert.equal(marked.message, "Import ketmoqda");
  assert.equal(marked.fromServer, true);
  const other = await run("Boshqa gap", true);
  assert.equal(other.message, "Boshqa gap");
  assert.equal(other.fromServer, true);
  const bare = await run("Import ketmoqda", false);
  assert.notEqual(bare.message, "Import ketmoqda");
  assert.equal(bare.fromServer, false);
  const old = await run("Импорт уже идёт", false);
  assert.equal(old.message, "Импорт уже идёт");
  assert.equal(old.fromServer, true);
});
