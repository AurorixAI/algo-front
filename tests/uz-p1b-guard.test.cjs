// UZ P1-Б, part Г: the guard of the decisions.  The screen must not decide by the words of a label: every regular expression, comparison, glue, string method and type
// with Cyrillic in src is a "blocker" (i18n/core.cjs); each of them must stand in i18n/handled.json with a decision and a REASON, and a record must not claim
// "the text of the server" for a text the screen builds itself.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const handled = JSON.parse(fs.readFileSync(path.join(root, "i18n", "handled.json"), "utf8"));

test("the strict guard of the build finds no blocker outside handled.json (node i18n/check.mjs, exit 0, no errors)", () => {
  const out = execFileSync(process.execPath, [path.join(root, "i18n", "check.mjs")], { cwd: root, encoding: "utf8" });
  assert.match(out, /errors 0\b/);
});

test("every handled record has a decision of a known kind and a reason with words", () => {
  assert.ok(handled.length > 0);
  for (const entry of handled) {
    assert.ok(["keep", "translate"].includes(entry.decision), `${entry.file}: ${entry.ru}: decision ${entry.decision}`);
    assert.ok(typeof entry.reason === "string" && entry.reason.trim().split(/\s+/).length >= 4, `${entry.file}: ${entry.ru}: the reason is empty or too short`);
  }
});

test("«translate» is allowed only for a comparison with the screen's own label (both sides are translated alike)", () => {
  for (const entry of handled.filter((item) => item.decision === "translate")) assert.equal(entry.kind, "сравнение", `${entry.file}: ${entry.ru}`);
});

test("payroll-logica.ts: the facts of a saved sheet are told by the KIND of the part - the regular expression on the first words is gone, and so is its record (UZ-С5)", () => {
  assert.deepEqual(handled.filter((entry) => entry.file === "src/lib/payroll-logica.ts" && entry.ru.includes("засчитано")), []);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "src/lib/payroll-logica.ts"), "utf8"), /SAVED_FACT_RU/);
  assert.match(fs.readFileSync(path.join(root, "src/lib/payroll-logica.ts"), "utf8"), /SAVED_KINDS\.has\(fact\.kind\)/);
});

test("the diagnostics tiles compare no label (the other replaced comparisons are proved by behaviour: А2, А4, А7, А9, А10 of uz-p1b-logic)", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  assert.doesNotMatch(read("src/app/admin/diagnostics/page.tsx"), /label === "/);
  const keptRu = handled.filter((entry) => entry.decision === "keep" && /Урока не было|Урок уже начался/.test(entry.ru));
  assert.deepEqual(keptRu.map((entry) => entry.file), [], "UZ-С4: the last read sentence (the other road of «Никто не пришёл») is a field of the answer now");
});
