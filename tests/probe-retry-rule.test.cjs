// Spec 85 (LESSONS 299): ONE rule of «Повторить» for every window that asks the server «что изменится» before a write: it stands when and only when a repeat can help - `isTransientApiError` (no answer, 408, 429, 5xx;
// a 503 of the REAL server carries a code: `server_busy`, `db_timeout`) - and our own timeout of the run.  A refusal for a reason (4xx with words) is told and not repeated.  The guard: nothing in `src` decides
// «временный» by the ABSENCE of a code.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const env = require("./helpers/money1-env.cjs");
const { lib } = env;
const MP = lib("money-preview.ts");
const PF = lib("probe-failure.ts");
const PL = lib("payments-logica.ts");
const ME = lib("money-effects.ts");

const apiError = (status, code, message) => Object.assign(new Error(message ?? ""), { status, code, detail: code || message ? { code, message } : undefined });
const failed = (error) => ({ status: "failed", error });

test("isRetryableFailure: the line cut, 408, 429, every 5xx WITH a code (the real 503), our timeout - yes; a refusal for a reason, 404, 409, 422 - no", () => {
  for (const error of [apiError(0, undefined, "net"), apiError(408), apiError(429, "rate_limited", "Слишком часто"), apiError(500), apiError(502), apiError(503, "server_busy", "Сервер занят"), apiError(503, "db_timeout", "База не ответила"), Object.assign(new Error("t"), { code: "EFFECTS_TIMEOUT" })]) {
    assert.equal(MP.isRetryableFailure(error), true, JSON.stringify([error.status, error.code]));
  }
  for (const error of [apiError(400, "BAD", "Плохой запрос"), apiError(403, "ISSUED_NEEDS_MONEY_RIGHT", "Нет права"), apiError(404, "NOT_FOUND", "Нет"), apiError(409, "STALE", "Устарело"), apiError(422, "OPENING_RANGE", "Диапазон"), null, new Error("plain")]) {
    assert.equal(MP.isRetryableFailure(error), false, JSON.stringify(error && [error.status, error.code]));
  }
});

test("probeFailureOf: a failure a repeat can cure (a 503 with a code too) says OUR sentence (spec 86 п.3); a refusal for a reason says the server's words; retry follows isTransientApiError, not the lack of a code", () => {
  // the REAL 503 of `overload.py`: `{detail: "Не сохранено, повторите", code: "db_timeout"}` - its words are about a write and are not shown on a calculation
  const busy = PF.probeFailureOf(Object.assign(new Error("Не сохранено, повторите"), { status: 503, code: "db_timeout" }));
  assert.deepEqual(busy, { message: ME.EFFECTS_FAILED_TEXT, retry: true });
  const own = PF.probeFailureOf(Object.assign(new Error("Сервер занят"), { status: 503, code: "server_busy" }), "Не удалось загрузить остаток");
  assert.deepEqual(own, { message: "Не удалось загрузить остаток", retry: true }, "the window's own sentence, still not the server's");
  const refused = PF.probeFailureOf(apiError(422, "OPENING_RANGE", "Оплачено до — не раньше даты зачисления"));
  assert.deepEqual(refused, { message: "Оплачено до — не раньше даты зачисления", retry: false });
  const cut = PF.probeFailureOf(Object.assign(new Error("Failed to fetch"), { status: 0 }));
  assert.deepEqual(cut, { message: ME.EFFECTS_FAILED_TEXT, retry: true });
});

test("effectsWhyOff: «нажмите Повторить» only where the button stands; a refusal says the server's words; one message once beside the block", () => {
  const transient = failed(apiError(503, "server_busy", "Сервер занят"));
  const refusal = failed(apiError(422, "SOMETHING", "Такой день не подходит"));
  assert.match(MP.effectsWhyOff(transient), /нажмите «Повторить»/);
  assert.equal(MP.effectsWhyOff(refusal), "Такой день не подходит");
  assert.doesNotMatch(MP.effectsWhyOff(refusal), /Повторить/);
  assert.match(MP.effectsWhyOffBesideBlock(transient), /нажмите «Повторить»/);
  assert.equal(MP.effectsWhyOffBesideBlock(refusal), null, "the words stand in the block once");
  assert.equal(MP.effectsWhyOff({ status: "loading" }), ME.EFFECTS_LOADING_TEXT);
});

test("reasonRefusalText: «Укажите причину ниже.» only for a line ABOVE the field and never twice", () => {
  const words = "У ученика уже есть оплаты: укажите причину изменения остатка (от 3 до 500 символов)";
  // UZ-С4: the server says in the answer whether its words ASK for the reason (`reasonAsked`); the words are not read
  const asked = PL.logicaError({ status: 422, code: "REASON_REQUIRED", detail: { code: "REASON_REQUIRED", message: words, reasonAsked: true } }).reasonAsked;
  const notAsked = PL.logicaError({ status: 422, code: "REASON_REQUIRED", detail: { code: "REASON_REQUIRED", message: "Причина нужна" } }).reasonAsked;
  assert.equal([asked, notAsked].join(), "true,false");
  assert.equal(PL.reasonRefusalText(words, true, asked), words, "the words already ask for the reason");
  assert.equal(PL.reasonRefusalText(words, false, asked), words);
  assert.equal(PL.reasonRefusalText("Причина нужна", true, notAsked), "Причина нужна. Укажите причину ниже.");
  assert.equal(PL.reasonRefusalText("Причина нужна", false, notAsked), "Причина нужна", "a line under the field says the server's words only");
  assert.equal(PL.reasonRefusalText("Qoldiq oʻzgarishi sababini koʻrsating", true, true), "Qoldiq oʻzgarishi sababini koʻrsating", "the same answer in Uzbek: the request is not made twice either");
});

function walk(dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, found);
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(full);
  }
  return found;
}

test("guard: no window in src decides that a failure is transient by the ABSENCE of a code (`retry: !failure.code`, `… && !failure.code`)", () => {
  const src = path.join(__dirname, "..", "src");
  const bad = [];
  for (const file of walk(src)) {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, index) => {
      const hit = /\bretry\??\s*:\s*!\s*[\w.?]*\bcode\b/.test(line) || (/retry/i.test(line) && /&&\s*!\s*(failure|failed|cause|error|e|refusal)\.code\b/.test(line)) || /\bretry\??\s*:\s*!\s*[\w.?]*\bcode\s*&&/.test(line);
      if (hit) bad.push(`${path.relative(src, file)}:${index + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(bad, [], "«Повторить» is by `isTransientApiError` / `isRetryableFailure`, never by a missing code");
});
