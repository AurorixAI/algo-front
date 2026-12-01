// Guard: every tests/*.test.cjs runs in a script of package.json (test:display and the others) or stands in EXCLUDED with a one-line reason.
// A test that is written but never run is a hole (FRONT-TAILS-2 FIX2: eight files were never run by CI).
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
/** file name -> why it is not in a script of package.json (keep empty unless a file truly must stay out). */
const EXCLUDED = {};

test("every tests/*.test.cjs is in a script of package.json or in EXCLUDED with a reason", () => {
  const scripts = Object.values(JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).scripts).join(" ");
  const listed = new Set(scripts.split(/\s+/).filter((t) => /^tests\/[^/]+\.test\.cjs$/.test(t)).map((t) => t.slice(6)));
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.cjs"));
  const missing = files.filter((f) => !listed.has(f) && !EXCLUDED[f]);
  assert.deepEqual(missing, [], `tests that no script runs (add to test:display or to EXCLUDED with a reason): ${missing.join(", ")}`);
  for (const [f, why] of Object.entries(EXCLUDED)) {
    assert.ok(why && why.trim(), `${f}: an exclusion needs a reason`);
    assert.ok(files.includes(f), `${f}: excluded but the file does not exist`);
  }
});
