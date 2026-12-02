// Safari before 16.4 does not know the regular expression with a look-behind (`(?<=` / `(?<!`): it fails with a SyntaxError while the code is PARSED, and the whole page that holds it does not load
// (REGIME-PREVIEW, 03.12: `DotText` took the settings page and the journal of an old iPhone).  A look-behind is not written in `src`.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");

const src = path.join(__dirname, "..", "src");
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

test("no regular expression with a look-behind in src (Safari < 16.4 breaks while parsing)", () => {
  const files = walk(src);
  assert.ok(files.length > 100, "the walk found the source");
  const hits = [];
  for (const file of files) fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => { if (/\(\?<[=!]/.test(line)) hits.push(`${path.relative(src, file)}:${i + 1}`); });
  assert.deepEqual(hits, [], `Safari < 16.4: a look-behind (?<= / (?<! is a SyntaxError at parse time and the page does not load; write the split without it: ${hits.join(", ")}`);
});

test("the guard sees a look-behind (self-check)", () => {
  assert.ok(/\(\?<[=!]/.test("text.split(/(?<=[.;]) /)") && /\(\?<[=!]/.test("/(?<!a)b/"));
  assert.ok(!/\(\?<[=!]/.test("/(?<name>a)(?:b)/"), "a named group is not a look-behind");
});
