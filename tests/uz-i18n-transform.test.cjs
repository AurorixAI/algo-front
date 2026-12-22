// UZ P1-Э: the build-time transform of the Uzbek build, one case per kind of message (UZ_SPEC §7).
const test = require("node:test");
const assert = require("node:assert/strict");
const { transform, scan, sameSlots } = require("../i18n/core.cjs");

const dict = (map) => (ru) => (map[ru] === undefined ? null : map[ru] === "KEEP" ? { keep: true } : { uz: map[ru] });
const run = (src, map, mark = false) => transform("src/x.tsx", src, dict(map), mark).code;

test("plain string and no-substitution template", () => {
  assert.equal(run(`const a = "Сохранить"; const b = \`Отмена\`;`, { "Сохранить": "Saqlash", "Отмена": "Bekor qilish" }),
    `const a = "Saqlash"; const b = "Bekor qilish";`);
});

test("template: substitutions are rearranged", () => {
  const out = run("const s = `У ${n} учеников из ${m}`;", { "У {0} учеников из {1}": "{1} tadan {0} ta oʻquvchi" });
  assert.equal(out, "const s = `${m} tadan ${n} ta oʻquvchi`;");
});

test("jsx text with an expression", () => {
  assert.equal(run(`const e = <p>У вас {n} уроков</p>;`, { "У вас {0} уроков": "Sizda {0} ta dars" }), `const e = <p>Sizda {n} ta dars</p>;`);
});

test("jsx: nested tags move with their text (the nested message is its own)", () => {
  const src = `const e = <p>Ученик <b>{name}</b> удалён из <i>группы</i></p>;`;
  const out = run(src, { "Ученик {0} удалён из {1}": "{1}dan {0} oʻquvchi chiqarildi", "группы": "guruh" });
  assert.equal(out, `const e = <p><i>guruh</i>dan <b>{name}</b> oʻquvchi chiqarildi</p>;`);
});

test("jsx: multi-line text is read as React reads it", () => {
  const src = `const e = (\n  <p>\n    Привет,\n    {name}!\n  </p>\n);`;
  const { messages } = scan("src/x.tsx", src);
  assert.equal(messages[0].ru, "Привет,{0}!");
});

test("attribute, also with a quote in the translation", () => {
  assert.equal(run(`const e = <input placeholder="Поиск" title="Имя" />;`, { "Поиск": "Qidirish", "Имя": 'Ism "x"' }),
    `const e = <input placeholder="Qidirish" title={"Ism \\"x\\""} />;`);
});

test("plural: three forms become the Uzbek word, array form too", () => {
  assert.equal(run(`x(pluralRu(n, "урок", "урока", "уроков"));`, { "урок|урока|уроков": "dars" }), `x(pluralRu(n, "dars", "dars", "dars"));`);
  assert.equal(run(`x(pluralRu(n, ["ученик", "ученика", "учеников"]));`, { "ученик|ученика|учеников": "oʻquvchi" }), `x(pluralRu(n, ["oʻquvchi", "oʻquvchi", "oʻquvchi"]));`);
});

test("a message inside the slot of another message is translated too", () => {
  const out = run("const s = `Всего: ${n} ${cond ? \"да\" : \"нет\"}`;", { "Всего: {0} {1}": "Jami: {0} {1}", "да": "ha", "нет": "yoʻq" });
  assert.equal(out, "const s = `Jami: ${n} ${cond ? \"ha\" : \"yoʻq\"}`;");
});

test("missing text shows the Russian in ⟦ ⟧; keep stays as written", () => {
  assert.equal(run(`const a = "Сохранить"; const b = "не знаю";`, { "не знаю": "KEEP" }, true), `const a = "\u27e6Сохранить\u27e7"; const b = "не знаю";`);
  assert.equal(run("const s = `Всего ${n}`;", {}, true), "const s = `\u27e6Всего {0}\u27e7`;".replace("{0}", "${n}"));
});

test("blockers are not translated and are named", () => {
  const src = `const a = x === "Прощено"; const b = /хотя бы/.test(y); const c = "Итого: " + z; const d = s.includes("ученик"); type T = "Да";`;
  const r = scan("src/x.ts", src);
  assert.deepEqual(r.blockers.map((b) => b.kind), ["сравнение", "регулярка", "склейка", "метод строки", "тип"]);
  assert.equal(r.messages.length, 0);
  assert.equal(transform("src/x.ts", src, () => ({ uz: "x" }), true).code, src);
});

test("substitutions must match", () => {
  assert.equal(sameSlots("У {0} из {1}", "{1} dan {0}"), true);
  assert.equal(sameSlots("У {0} из {1}", "{0} ta"), false);
});

test("jsx expression with a plain string is part of the text", () => {
  const { messages } = scan("src/x.tsx", `const e = <p>Итого{" "}{"сумма"}</p>;`);
  assert.equal(messages[0].ru, "Итого сумма");
});

test("a Cyrillic identifier (a key) is a blocker of its own kind", () => {
  const r = scan("src/x.ts", `const M = { январь: "январе" };`);
  assert.deepEqual(r.blockers.map((b) => b.kind), ["ключ (идентификатор)"]);
  assert.equal(r.messages.length, 1);
});

test("a left-out file has no messages and no blockers", () => {
  const r = scan("src/lib/answer-match.ts", `const a = "нет корней"; const b = /корней/;`);
  assert.deepEqual([r.messages.length, r.blockers.length, r.items.length], [0, 0, 0]);
});

test("the dictionary: ctx with a place beats ctx with a file beats none", () => {
  const { loadDictionary } = require("../i18n/dict.cjs");
  const os = require("os"); const fs = require("fs"); const path = require("path");
  const dir = fs.mkdtempSync(path.join(__dirname, "..", "i18n", ".t-"));
  try {
    fs.writeFileSync(path.join(dir, "a.json"), JSON.stringify([
      { ru: "Да", uz: "Ha", status: "draft" },
      { ru: "Да", uz: "Ha-file", ctx: "src/a.ts", status: "draft" },
      { ru: "Да", uz: "Ha-place", ctx: "src/a.ts#поле x", status: "draft" },
    ]));
    const d = loadDictionary(dir);
    assert.equal(d.lookup("Да", "src/b.ts", "возврат").uz, "Ha");
    assert.equal(d.lookup("Да", "src/a.ts", "возврат").uz, "Ha-file");
    assert.equal(d.lookup("Да", "src/a.ts", "поле x").uz, "Ha-place");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
