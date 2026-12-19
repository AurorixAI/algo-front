// Spec 86 п.13: the guard of the inventory `tests/PROBE_WINDOWS.md` (copy: `artifacts/analysis/PROBE_WINDOWS.md`).  The files of `src` that ask the server «что изменится» before a write (a dry run) are EXACTLY the files of the first column of the
// inventory: a new window with a probe without a line there falls here (and has to be decided: the rule of spec 85/86 or a stated exception).  Every test named in the inventory exists.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
// the inventory lives in the repo (the build has no `artifacts/`); `artifacts/analysis/PROBE_WINDOWS.md` is its copy for reading
const INVENTORY = path.join(__dirname, "PROBE_WINDOWS.md");
// the places that DEFINE the probes (the calls of the library, the shared hook) - not windows
const DEFINITIONS = new Set(["src/lib/api.ts", "src/lib/use-money-preview.ts"]);
const PROBE = /dryRun: true|dry_run=true|\buseMoneyPreview\(|\buseFormMoneyPreview\(|\busePayFromPreview\(|\busePriceCancelCheck\(|\buseMakeupCheck\(|\bpreviewPaymentSettings\(|\busePayDueProbe\(|\bleave-preview\b|\bgetLeavePreview\(/;

function sources(dir, out = []) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) sources(rel, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(rel);
  }
  return out;
}
const withProbe = (file) => fs.readFileSync(path.join(root, file), "utf8").split("\n").some((line) => {
  const text = line.trim();
  return !/^(\/\/|\*|\/\*)/.test(text) && !/^import /.test(text) && !/function use/.test(text) && PROBE.test(line);
});

test("spec 86 п.13: the files of `src` with a probe are exactly the files of the inventory PROBE_WINDOWS.md", () => {
  const inventory = fs.readFileSync(INVENTORY, "utf8");
  const listed = new Set([...inventory.matchAll(/^\| `(src\/[^`]+)`/gm)].map((m) => m[1]));
  const found = new Set(sources("src").filter((file) => !DEFINITIONS.has(file) && withProbe(file)));
  assert.deepEqual([...found].filter((file) => !listed.has(file)).sort(), [], "a window with a probe has no line in PROBE_WINDOWS.md");
  assert.deepEqual([...listed].filter((file) => !found.has(file)).sort(), [], "a line of PROBE_WINDOWS.md names a file with no probe (or a file that is gone)");
});

test("spec 86 п.13: every file and every test named in the inventory exists", () => {
  const inventory = fs.readFileSync(INVENTORY, "utf8");
  const named = [...inventory.matchAll(/`((?:src|tests)\/[^`\s]+\.(?:ts|tsx|cjs))`/g)].map((m) => m[1]);
  assert.ok(named.length > 40);
  assert.deepEqual([...new Set(named)].filter((file) => !fs.existsSync(path.join(root, file))), []);
});
