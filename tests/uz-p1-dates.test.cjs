// UZ P1-Э step 3: dates, days and months by the language of the build. Russian: as before (Intl ru-RU).
// Uzbek: our own words (the names are the messages of ru-calendar.ts, here with a stand-in dictionary: ru -> uz).
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const UZ = { "январь": "yanvar", "декабрь": "dekabr", "дек": "dek", "понедельник": "dushanba", "пн": "du" };
function load(lang) {
  process.env.NEXT_PUBLIC_ALGO_LANG = lang;
  for (const key of Object.keys(require.cache)) if (key.includes(`${path.sep}src${path.sep}lib${path.sep}`)) delete require.cache[key];
  require.extensions[".ts"] = (mod, filename) => {
    let code = fs.readFileSync(filename, "utf8");
    if (lang === "uz" && filename.endsWith("ru-calendar.ts")) {
      code = code.replace(/"([а-яё]+)"/g, (whole, word) => (UZ[word] ? `"${UZ[word]}"` : whole));
    }
    mod._compile(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, filename);
  };
  return { bt: require(path.join(root, "src/lib/business-time.ts")), cal: require(path.join(root, "src/lib/ru-calendar.ts")) };
}

test("Russian build: dates are what Intl ru-RU gives", () => {
  const { bt, cal } = load("ru");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { weekday: "short", day: "numeric", month: "short" }), "вт, 15 дек.");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { day: "numeric", month: "long", year: "numeric" }), "15 декабря 2026 г.");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { day: "2-digit", month: "2-digit", year: "numeric" }), "15.12.2026");
  assert.equal(cal.dayMonthLabel(5, 12), "5 декабря");
  assert.equal(cal.withYearLabel("5 декабря", 2026), "5 декабря 2026");
  assert.equal(cal.monthTitle(12, 2026), "Декабрь 2026");
});

test("Uzbek build: «15-dekabr, dushanba», «2026-yil 15-dekabr», numbers as in Russian, time as in Russian", () => {
  const { bt, cal } = load("uz");
  assert.equal(bt.formatIsoDateLabel("2026-12-14", { weekday: "long", day: "numeric", month: "long" }), "14-dekabr, dushanba");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { day: "numeric", month: "long", year: "numeric" }), "2026-yil 15-dekabr");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { day: "numeric", month: "short" }), "15-dek");
  assert.equal(bt.formatIsoDateLabel("2026-12-15", { day: "2-digit", month: "2-digit", year: "numeric" }), "15.12.2026");
  assert.equal(bt.formatUtcNaiveAsBusinessTime("2026-10-15T08:55:00"), "13:55");
  assert.equal(bt.formatUtcNaiveAsBusinessDayTime("2026-10-15T08:55:00", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), "15-окт, 13:55" /* «окт» is not in the stand-in dictionary, so it stays as written */);
  assert.equal(cal.dayMonthLabel(5, 12), "5-dekabr");
  assert.equal(cal.withYearLabel("5-dekabr", 2026), "2026-yil 5-dekabr");
  assert.equal(cal.monthTitle(12, 2026), "2026-yil dekabr");       // the title of the calendar is written as the switchers of months write it
});

test("a name is declined in the Russian build and given as it is in the Uzbek one (null only when there is no name)", () => {
  const ru = load("ru");
  const caseOf = () => require(path.join(root, "src/lib/name-case.ts"));
  assert.equal(caseOf().genitiveShortName("Иванов А."), "Иванова А.");
  load("uz");
  assert.equal(caseOf().genitiveShortName("Иванов А."), "Иванов А.");
  assert.equal(caseOf().genitiveShortName("  Ким А. "), "Ким А.");
  assert.equal(caseOf().genitiveShortName("  "), null);
  assert.equal(caseOf().genitiveShortName(null), null);
  assert.ok(ru);
});

test("the title of a calendar, of the journal and of the excuses is one function: no screen puts the month and the year together by itself", () => {
  const files = ["src/components/ui/date-input.tsx", "src/lib/journal-period.ts", "src/lib/attendance-excuses.ts"];
  for (const file of files) {
    const code = fs.readFileSync(path.join(root, file), "utf8");
    assert.match(code, /monthTitle\(/, file);
    assert.doesNotMatch(code, /MONTHS_NOMINATIVE_CAP/, file);
  }
});

test("the reason of a request is in the words of the screen by its code; the words of the server only for a code the screen does not know", () => {
  load("ru");
  const { reasonShort } = require(path.join(root, "src/lib/substitution-outcome.ts"));
  assert.equal(reasonShort({ origin: "teacher", reasonCode: "personal", reasonLabel: "слова сервера" }), "Личное");
  assert.equal(reasonShort({ origin: "teacher", reasonCode: "new_code", reasonLabel: "слова сервера" }), "слова сервера");
});

test("an unknown address has a page of ours (Next shows its own one in English without it)", () => {
  const code = fs.readFileSync(path.join(root, "src/app/not-found.tsx"), "utf8");
  assert.match(code, /Страница не найдена/);
  assert.match(code, /href="\/"/);
});
