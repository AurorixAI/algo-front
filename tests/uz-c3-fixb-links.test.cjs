// UZ-C3 fix B: the language of the CENTRE in the links for students.
//  - `withCentreLanguage`: an Uzbek centre adds `?lang_default=uz`; a Russian one, one that has not chosen and a junk value leave the address byte for byte;
//  - the exam link and the diagnostic link take it from the ONE function each; the short caption of the exam link stays without the parameter;
//  - every place that copies, shares, shows as a QR or builds a link passes the language of the centre (no hand-made `/d/` or `/e/` address is left);
//  - the language comes from the sign-in, and `/auth/me` renews it (the owner may have changed it after the sign-in); the settings page does not write a language the owner did not choose.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
require.extensions[".ts"] = (mod, filename) => mod._compile(transpile(fs.readFileSync(filename, "utf8")), filename);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const lib = (name) => require(path.join(root, "src/lib", name));

test("the link of a centre: Uzbek adds the parameter, everything else is the address as it was", () => {
  const { withCentreLanguage } = lib("lang-switch.ts");
  assert.equal(withCentreLanguage("https://a.me/e/X1", "uz"), "https://a.me/e/X1?lang_default=uz");
  assert.equal(withCentreLanguage("https://a.me/e/X1?a=1", "uz"), "https://a.me/e/X1?a=1&lang_default=uz");
  for (const other of ["ru", null, undefined, "", "en", "UZ", 5, ["uz"]]) assert.equal(withCentreLanguage("https://a.me/e/X1", other), "https://a.me/e/X1", String(other));
});

test("the exam link and the diagnostic link: one function each, the Russian centre is byte for byte as before, the caption stays short", () => {
  const X = lib("exam-link.ts");
  const D = lib("student-diagnostic.ts");
  assert.equal(X.examLink("https://app.algolab.me", "ABC123", "uz"), "https://app.algolab.me/e/ABC123?lang_default=uz");
  assert.equal(X.examLink("https://app.algolab.me/", "AB C", "uz"), "https://app.algolab.me/e/AB%20C?lang_default=uz");
  assert.equal(X.examLink("", "ABC", "uz"), "/e/ABC?lang_default=uz");
  assert.equal(D.diagnosticLink("https://app.algolab.me/", "ABC123", "uz"), "https://app.algolab.me/d/ABC123?lang_default=uz");
  for (const ru of ["ru", null, undefined]) {
    assert.equal(X.examLink("https://app.algolab.me", "ABC123", ru), "https://app.algolab.me/e/ABC123");
    assert.equal(D.diagnosticLink("https://app.algolab.me/", "ABC123", ru), "https://app.algolab.me/d/ABC123");
  }
  global.window = { location: { origin: "https://app.algolab.me", host: "app.algolab.me" } };
  assert.equal(X.examLinkHere("Q1", "uz"), "https://app.algolab.me/e/Q1?lang_default=uz");
  assert.equal(X.examLinkHere("Q1"), "https://app.algolab.me/e/Q1");
  assert.equal(X.examLinkDisplay("Q1"), "app.algolab.me/e/Q1", "the caption on the screen is short, without the parameter");
});

test("every place that copies, shares or shows a link for a student passes the language of the centre; nothing builds a /d/ or /e/ address by hand", () => {
  const sites = {
    "src/app/teacher/exams/page.tsx": [/examLinkHere\(exam\.access_code, centreLang\)/],
    "src/app/teacher/exams/[id]/page.tsx": [/copyText\(examLinkHere\(exam\.access_code, centreLang\)\)/, /<QRCode value=\{examLinkHere\(exam\.access_code, centreLang\)\}/],
    "src/app/teacher/exams/[id]/draft/page.tsx": [/getExamUrl = \(code: string\) => examLinkHere\(code, centreLang\)/],
    "src/components/groups/group-exams-tab.tsx": [/examLinkHere\(ex\.access_code!, centreLang\)/],
    "src/components/exam/success-assign-modal.tsx": [/examLinkHere\(result\.access_code, centreLang\)/],
    "src/components/students/student-diagnostic-dialog.tsx": [/diagnosticLink\(window\.location\.origin, code, centreLang\)/],
    "src/components/students/student-profile-view.tsx": [/diagnosticLink\(window\.location\.origin, diag\.code, centreLang\)/],
    "src/app/admin/students/new/page.tsx": [/diagnosticLinkOf\(window\.location\.origin, diagnosticCode, centreLang\)/],
    "src/app/admin/diagnostics/page.tsx": [/diagnosticLink\(window\.location\.origin, code, centreLang\)/],
  };
  for (const [file, patterns] of Object.entries(sites)) {
    const source = read(file);
    assert.match(source, /const centreLang = useCentreLanguage\(\)/, file);
    for (const p of patterns) assert.match(source, p, `${file}: ${p}`);
  }
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of walk(path.join(root, "src"))) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const rel = path.relative(root, file);
    if (["src/lib/exam-link.ts", "src/lib/student-diagnostic.ts"].includes(rel)) continue;
    const code = fs.readFileSync(file, "utf8").split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join("\n");
    assert.doesNotMatch(code, /location\.origin\s*(\+|\}?\/?)\s*[`"']?\/?[de]\//, `${rel}: a link for a student is built by hand`);
    assert.doesNotMatch(code, /\$\{window\.location\.origin\}\/[de]\//, `${rel}: a link for a student is built by hand`);
  }
});

test("the language of the centre: from the sign-in, renewed by /auth/me; the settings page writes it only when the owner chose it", () => {
  const store = read("src/lib/store.ts");
  assert.match(store, /user\.org_default_language !== undefined \? \{ \.\.\.state\.org, default_language: user\.org_default_language \}/);
  assert.match(read("src/lib/api.ts"), /org_default_language\?: string \| null;/);
  const hook = read("src/lib/centre-language.ts");
  assert.match(hook, /knownLang\(state\.org\?\.default_language \?\? state\.user\?\.org_default_language \?\? null\)/);
  const page = read("src/app/owner/settings/page.tsx");
  assert.match(page, /useState<string \| null>\(null\)/);
  assert.match(page, /setOrgLanguage\(knownLang\(org\.default_language\)\)/);
  assert.match(page, /UZ_ENABLED && orgLanguage \? \{ \.\.\.orgForm, default_language: orgLanguage \} : orgForm/);
});

test("a diagnostic link is SHOWN short (the code is readable on a phone, no parameter) and copied in full", () => {
  const d = lib("student-diagnostic.ts");
  assert.equal(d.diagnosticLinkDisplay("app.algolab.me", "K7M2QX"), "app.algolab.me/d/K7M2QX");
  assert.equal(d.diagnosticLink("https://app.algolab.me", "K7M2QX", "uz"), "https://app.algolab.me/d/K7M2QX?lang_default=uz");
  const page = read("src/app/admin/students/new/page.tsx");
  assert.match(page, /diagnosticLinkDisplay\(window\.location\.host, diagnosticCode\)/);
  assert.match(page, /copyText\(diagnosticLink\)/);
  assert.match(read("src/components/students/student-diagnostic-dialog.tsx"), /diagnosticLinkDisplay\(window\.location\.host, code\)/);
});
