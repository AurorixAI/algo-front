// UZ-С4 (LESSONS 352): the screen decides by a CODE or a FIELD of the answer, never by the beginning of a Russian sentence of the server.
// A CLOSED list of the places of `src` that still test, cut or split a text with Cyrillic in the same line (`fixtures/uz-c4/reading-allowlist.json`: the line and WHY it is not a read of a sentence
// of the server).  A new place is a red test: either it is a code / field, or it is written into the list with its reason (and looked at by the lead).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const CYR = /[А-Яа-яЁё]/;
const OPS = /\.(test|exec|match|matchAll|includes|startsWith|endsWith|indexOf|search)\(|\.replace\(\s*\/|\.split\(\s*\/|\.split\(\s*["'`]/;

function sources() {
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  })(path.join(root, "src"));
  return files;
}

function hits() {
  const found = [];
  for (const file of sources()) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line) => {
      const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, "");
      if (code && CYR.test(code) && OPS.test(code)) found.push(`${path.relative(root, file)}\u0000${code.trim().slice(0, 170)}`);
    });
  }
  return found;
}

const allowed = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/uz-c4/reading-allowlist.json"), "utf8"));
const key = (item) => `${item.file}\u0000${item.line}`;

test("UZ-С4: every place of src that reads a text with Cyrillic is in the closed list, with its reason", () => {
  const left = new Map();
  for (const item of allowed) left.set(key(item), (left.get(key(item)) ?? 0) + 1);
  const fresh = [];
  for (const hit of hits()) {
    const count = left.get(hit) ?? 0;
    if (count > 0) left.set(hit, count - 1);
    else fresh.push(hit.replace("\u0000", "  ::  "));
  }
  assert.deepEqual(fresh, [], "a NEW place reads a Russian text: decide by a code / a field of the server, or write the line into tests/fixtures/uz-c4/reading-allowlist.json with the reason");
  const gone = [...left.entries()].filter(([, count]) => count > 0).map(([hit]) => hit.replace("\u0000", "  ::  "));
  assert.deepEqual(gone, [], "a place of the list is gone from the code: take it out of the list");
});

test("UZ-С4: every line of the list has a reason, and the places this pack closed are NOT in it", () => {
  for (const item of allowed) assert.ok(typeof item.reason === "string" && item.reason.length > 25, `${item.file}: ${item.line.slice(0, 60)}`);
  const closed = [
    ["src/lib/substitution-outcome.ts", "Заменяющий"], ["src/lib/payments-logica.ts", "укажите причину"], ["src/lib/attendance-ops.ts", "Никто не пришёл"], ["src/lib/attendance-ops.ts", "Урока не было"],
    ["src/lib/enrol-terms.ts", "Оплата"], ["src/lib/pay-from.ts", "Оплата"], ["src/lib/my-payroll-profile.ts", "Предварительно"], ["src/lib/use-teacher-lesson-panel.ts", "причин"],
    ["src/components/groups/group-attendance-journal.tsx", "причин"], ["src/lib/schedule-card-actions.ts", "Перенесён"], ["src/lib/student-archive.ts", "архиве"], ["src/lib/support.ts", "слишком большое"],
    ["src/lib/support.ts", "не больше 3"], ["src/components/settings/regime-change-dialog.tsx", "устарел"], ["src/components/money/issued-debt-block.tsx", "нет доступа"], ["src/lib/group-price.ts", "пакет"],
    ["src/lib/store.ts", "а-яё"],
  ];
  for (const [file, word] of closed) assert.ok(!allowed.some((item) => item.file === file && item.line.includes(word)), `${file} ${word}`);
});

test("UZ-С4: the sentences of the server that the screens used to cut are not cut any more (the code / the field is in the answer and read)", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  assert.match(read("src/lib/attendance-ops.ts"), /question/);
  assert.match(read("src/lib/attendance-ops.ts"), /EXCUSE_REASON_REQUIRED/);
  assert.match(read("src/lib/student-archive.ts"), /STUDENT_ALREADY_ARCHIVED[\s\S]*STUDENT_NOT_ARCHIVED|STUDENT_NOT_ARCHIVED[\s\S]*STUDENT_ALREADY_ARCHIVED/);
  assert.match(read("src/lib/issued-debt.ts"), /MONEY_ACCESS_DENIED/);
  assert.match(read("src/lib/import-report.ts"), /tail_text/);
  assert.match(read("src/lib/schedule-card-actions.ts"), /movedReason/);
  assert.match(read("src/lib/pay-from.ts"), /day_reason/);
  assert.match(read("src/lib/my-payroll-profile.ts"), /summary_line/);
  assert.match(read("src/lib/payments-logica.ts"), /reasonAsked/);
});
