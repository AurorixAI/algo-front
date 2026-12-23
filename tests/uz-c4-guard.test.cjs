// UZ-С4 / UZ-С5 (LESSONS 352, 355): the screen decides by a CODE or a FIELD of the answer, never by the words of a sentence of the server.
// The guard reads `src` by the TREE of the parser (TypeScript is a dependency already), not by lines of text, and sees:
//   * a regular expression with Cyrillic wherever it stands (a constant, an argument, `new RegExp("…")`);
//   * a comparison (`===`, `!==`, `==`, `!=`, `case`, a key `x["…"]`) with a Cyrillic string;
//   * a call that reads a text (`test exec match matchAll search includes startsWith endsWith indexOf lastIndexOf split replace replaceAll`) whose first argument has Cyrillic,
//     or `["…кириллица…"].includes(x)`;
//   * a decision by a DIGIT in a label of the answer (`/^\d/.test(label)`: an Uzbek month starts with its year, a Russian one does not);
//   * a CUT of a text by a sign («: », « · », « — », «:», …) - these are a separate closed list (`sign-cuts-allowlist.json`).
// Both lists are CLOSED: a new place is a red test - either it is a code / a field, or it is written into the list with its reason (and looked at by the lead).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const { root, scan, scanSource } = require("./helpers/uz-reading-scan.cjs");

const fixture = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/uz-c4", name), "utf8"));
const allowed = fixture("reading-allowlist.json");
const signCuts = fixture("sign-cuts-allowlist.json");
const key = (item) => `${item.file}\u0000${item.line}`;
const KIND_OF = { sign: "sign" };

/** The hits of one list, against the closed list: what is new, and what is gone from the code. */
function compare(hits, list) {
  const left = new Map();
  for (const item of list) left.set(key(item), (left.get(key(item)) ?? 0) + 1);
  const fresh = [];
  for (const hit of hits) {
    const count = left.get(key(hit)) ?? 0;
    if (count > 0) left.set(key(hit), count - 1);
    else fresh.push(`${hit.file}  ::  ${hit.kind}  ::  ${hit.line}`);
  }
  const gone = [...left.entries()].filter(([, count]) => count > 0).map(([hit]) => hit.replace("\u0000", "  ::  "));
  return { fresh, gone };
}

test("UZ-С5: every place of src that reads a text with Cyrillic (a regular expression, a comparison, a read) is in the closed list, with its reason", () => {
  const { fresh, gone } = compare(scan().filter((hit) => hit.kind !== KIND_OF.sign), allowed);
  assert.deepEqual(fresh, [], "a NEW place reads a Russian text: decide by a code / a field of the server, or write the line into tests/fixtures/uz-c4/reading-allowlist.json with the reason");
  assert.deepEqual(gone, [], "a place of the list is gone from the code: take it out of the list");
});

test("UZ-С5: every cut of a text by a sign («: », « · », « — ») is in its own closed list, with its reason", () => {
  const { fresh, gone } = compare(scan().filter((hit) => hit.kind === KIND_OF.sign), signCuts);
  assert.deepEqual(fresh, [], "a NEW place cuts a text by a sign: the server gives the parts apart (a field), or write the line into tests/fixtures/uz-c4/sign-cuts-allowlist.json with the reason");
  assert.deepEqual(gone, [], "a cut of the list is gone from the code: take it out of the list");
});

test("UZ-С4: every line of both lists has a reason of its own, and the places the packs closed are NOT in them", () => {
  for (const item of [...allowed, ...signCuts]) assert.ok(typeof item.reason === "string" && item.reason.length > 25, `${item.file}: ${item.line.slice(0, 60)}`);
  const closed = [
    ["src/lib/substitution-outcome.ts", "Заменяющий"], ["src/lib/payments-logica.ts", "укажите причину"], ["src/lib/attendance-ops.ts", "Никто не пришёл"], ["src/lib/attendance-ops.ts", "Урока не было"],
    ["src/lib/enrol-terms.ts", "Оплата"], ["src/lib/pay-from.ts", "Оплата"], ["src/lib/my-payroll-profile.ts", "Предварительно"], ["src/lib/use-teacher-lesson-panel.ts", "причин"],
    ["src/components/groups/group-attendance-journal.tsx", "причин"], ["src/lib/schedule-card-actions.ts", "Перенесён"], ["src/lib/student-archive.ts", "архиве"], ["src/lib/support.ts", "слишком большое"],
    ["src/lib/support.ts", "не больше 3"], ["src/components/settings/regime-change-dialog.tsx", "устарел"], ["src/components/money/issued-debt-block.tsx", "нет доступа"], ["src/lib/group-price.ts", "пакет"],
    ["src/lib/store.ts", "а-яё"], ["src/lib/enrol-bar.ts", "сум"], ["src/lib/issued-debt.ts", ": "], ["src/lib/weekly-lessons.ts", "изменение"], ["src/lib/paytails-contract.ts", "Прощено"],
    ["src/lib/payroll-logica.ts", "засчитано"],
  ];
  for (const [file, word] of closed) assert.ok(![...allowed, ...signCuts].some((item) => item.file === file && item.line.includes(word)), `${file} ${word}`);
});

test("UZ-С5: the guard SEES what it must (the kinds of places the review of UZ-С4 found it blind to)", () => {
  const probe = [
    "const SENTENCE = /^(.+?): [\\d\\s]+\\s?сум(?: \\(за [^)]*\\))?(.*)$/;",
    "const at = title.indexOf(': ');",
    "if (label === 'Ученик') run();",
    "if (/^\\d/.test(label)) run();",
    "switch (word) { case 'Отмена': run(); }",
    "const one = new RegExp('сум');",
    "const parts = line.split(' · ');",
    "const ok = ['Не завершил'].includes(status);",
    "const month = MAP['Октябрь'];",
    "const fine = /^\\d{4}-\\d{2}$/.test(value) && name === other && text.includes(word);",
  ].join("\n");
  const kinds = scanSource("probe.ts", probe).map((hit) => hit.kind).sort();
  assert.deepEqual(kinds, ["call", "case", "compare", "digit", "key", "regex", "regex", "sign", "sign"], kinds.join(","));
});

test("UZ-С4 / UZ-С5: the sentences of the server that the screens used to cut are not cut any more (the code / the field is in the answer and read)", () => {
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
  // UZ-С5: the head and the cause of the debt, the captions of the sum come as fields; the functions that cut them out of a sentence are gone
  assert.match(read("src/lib/issued-debt.ts"), /titleHead/);
  assert.match(read("src/lib/issued-debt.ts"), /titleCause/);
  assert.doesNotMatch(read("src/lib/issued-debt.ts"), /splitIssuedTitle/);
  assert.doesNotMatch(read("src/components/money/issued-debt-block.tsx"), /titleNamesMoney|splitIssuedTitle/);
  assert.match(read("src/lib/enrol-bar.ts"), /captions/);
  assert.doesNotMatch(read("src/lib/enrol-bar.ts"), /SENTENCE|export function captionOf/);
  assert.match(read("src/lib/payments-income-v2.ts"), /focusRange/);
});
