// ALGO-100: the belonging to a lesson is by `present_from` of the period (the earlier of «в группе с» and the day he pays from); no field - `joined_at`.  «В группе с», «Переведён», the order of the lists stay by `joined_at`.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
};
const P = require(path.join(__dirname, "..", "src", "lib", "membership-periods.ts"));
// joined 14.01 (09:00 Tashkent), pays from 11.01: present from 11.01 00:00 Tashkent = 10.01 19:00 UTC
const withField = { periods: [{ joined_at: "2027-01-14T04:00:00", present_from: "2027-01-10T19:00:00", left_at: null }] };
const without = { periods: [{ joined_at: "2027-01-14T04:00:00", left_at: null }] };

test("a lesson on 11.01 15:00 and 13.01 15:00 belongs to him by `present_from`; a lesson before it does not; without the field it is `joined_at` as it was", () => {
  assert.equal(P.wasMemberOn(withField, "2027-01-11", "15:00"), true);
  assert.equal(P.wasMemberOn(withField, "2027-01-13", "15:00"), true);
  assert.equal(P.wasMemberOn(withField, "2027-01-09", "15:00"), false);
  assert.equal(P.wasMemberOn(without, "2027-01-11", "15:00"), false);
  assert.equal(P.wasMemberOn(without, "2027-01-15", "15:00"), true);
});
test("the day of the lesson without a start time follows the same field", () => {
  assert.equal(P.wasMemberOn(withField, "2027-01-11", null), true);
  assert.equal(P.wasMemberOn(withField, "2027-01-10", null), false);
  assert.equal(P.wasMemberOn(without, "2027-01-11", null), false);
});
test("`membershipPeriods` keeps `joined_at` as it came (the line «в группе с» reads it) and carries `present_from`", () => {
  const [period] = P.membershipPeriods(withField);
  assert.equal(period.joined_at, "2027-01-14T04:00:00");
  assert.equal(period.present_from, "2027-01-10T19:00:00");
});
