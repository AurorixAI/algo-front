// REGIME-PREVIEW fix2 (03.12): the logic of the screen after the mini-review - the screen decides «the way changes» by MEANING like the server (`ledger_service.regime_key`), the pending-package row,
// the removed branch, the way of the journal.  Pure (no browser); the window and the page are in dom-regime-preview.test.cjs.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");

require("./helpers/money1-env.cjs");
const root = path.join(__dirname, "..");
const RP = require(path.join(root, "src/lib/regime-preview.ts"));
const G = require(path.join(root, "src/lib/payments-logica.ts"));
const P = require(path.join(root, "src/lib/payments.ts"));
const H = require(path.join(root, "src/lib/settings-history.ts"));
const F = require("./helpers/regime-preview-fixture.cjs");

const BASE = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12, pay_due_days: 10, pay_due_lessons: 3 };
/** what the page does: the diff of the shown fields of the card, then the part that MEANS another way */
const windowChanges = (loaded, patch) => {
  const form = { ...loaded, ...patch };
  const diff = P.diffPaymentSettings(loaded, form, P.paymentsScopeKeys(P.paymentModelOf(form)));
  return G.regimeChangesByMeaning(loaded, form, diff);
};

test("п.1 packages → shared month → packages with the term changed: the way is the same by meaning - no window, whatever the leftover of the form says", () => {
  const loaded = { ...BASE, period_mode: "lessons" };
  const clicked = { ...loaded, period_mode: "calendar", billing_anchor: "fixed_day" };      // the click on «Общий месяц»
  const back = { ...clicked, period_mode: "lessons", pay_due_lessons: 5 };                   // the click on «Пакеты» and the term
  const diff = P.diffPaymentSettings(loaded, back, P.paymentsScopeKeys(P.paymentModelOf(back)));
  assert.ok("billing_anchor" in diff, "the form really differs by the anchor (the defect of the old rule)");
  assert.deepEqual(G.regimeChangesByMeaning(loaded, back, diff), {});
  assert.deepEqual(windowChanges(loaded, { billing_anchor: "fixed_day", pay_due_lessons: 5 }), {});
});

test("п.1 fields that do not act in a way are not a change of the way: the day of a personal month, the size of a calendar way", () => {
  assert.deepEqual(windowChanges(BASE, { billing_day: 10 }), {}, "the day of the personal month");
  assert.deepEqual(G.regimeChangesByMeaning(BASE, { ...BASE, billing_day: 10, lessons_per_payment: 8 }, { billing_day: 10, lessons_per_payment: 8 }), {}, "personal month: neither the day nor the size act");
  const shared = { ...BASE, billing_anchor: "fixed_day" };
  assert.deepEqual(G.regimeChangesByMeaning(shared, { ...shared, lessons_per_payment: 8 }, { lessons_per_payment: 8 }), {}, "the size of a package in a calendar way");
  const pack = { ...BASE, period_mode: "lessons" };
  assert.deepEqual(G.regimeChangesByMeaning(pack, { ...pack, billing_day: 20 }, { billing_day: 20 }), {}, "the day of the shared month in a package");
});

test("п.1 a real change is a change: the size of a package, the day of the shared month, the way", () => {
  const pack = { ...BASE, period_mode: "lessons" };
  assert.deepEqual(windowChanges(pack, { lessons_per_payment: 8 }), { lessons_per_payment: 8 });
  const shared = { ...BASE, billing_anchor: "fixed_day" };
  assert.deepEqual(windowChanges(shared, { billing_day: 10 }), { billing_day: 10 });
  assert.deepEqual(windowChanges(BASE, { billing_anchor: "fixed_day" }), { billing_anchor: "fixed_day" });
  assert.deepEqual(windowChanges(pack, { period_mode: "calendar" }), { period_mode: "calendar" });
  assert.deepEqual(windowChanges(shared, { period_mode: "lessons" }), { period_mode: "lessons" });
  assert.deepEqual(windowChanges(shared, { billing_anchor: "payment_date" }), { billing_anchor: "payment_date" });
});

test("п.1 the question of the window is named by the meaning: a package that also has a leftover anchor is «размер пакета», not «способ»", () => {
  const pack = { ...BASE, period_mode: "lessons" };
  const form = { ...pack, billing_anchor: "fixed_day", lessons_per_payment: 8 };
  const diff = P.diffPaymentSettings(pack, form, P.paymentsScopeKeys("lessons"));
  const changes = G.regimeChangesByMeaning(pack, form, diff);
  assert.deepEqual(changes, { lessons_per_payment: 8 });
  assert.equal(RP.regimeChangeKind(changes), "package");
});

test("п.5 the branch «package_running» of the line of a special student is gone (the part of a running package has its own rows)", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/regime-preview.ts"), "utf8");
  const body = src.slice(src.indexOf("export function specialText"), src.indexOf("const isPending"));
  assert.ok(body.length > 100 && !/package_running/.test(body), "no `package_running` inside specialText");
});

test("п.4 the way of a record of the journal: «пакет» is read from the record (`details.after.period_mode`), an old record has no way", () => {
  const items = H.settingsHistoryOf(F.journal());
  const withAfter = items.find((e) => e.regime && !e.cancelled);
  assert.equal(withAfter.newIsPackage, false, "the example record goes to a shared month");
  const pack = H.settingsHistoryOf({ items: [{ ...F.read("journal-example.json"), details: { ...F.read("journal-example.json").details, after: { period_mode: "lessons", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12 } } }] });
  assert.equal(pack[0].newIsPackage, true);
  const old = items.find((e) => !e.regime);
  assert.equal(old.newIsPackage, false);
});

test("п.4 the screen does not guess the package from `after_first` or from the word of the unit", () => {
  const src = fs.readFileSync(path.join(root, "src/lib/regime-preview.ts"), "utf8");
  assert.ok(!/startsWith\("пакет"\)/.test(src), "no guess by the word `unit_after`");
  assert.ok(!/after_first === null && row\.per_lesson_after/.test(src), "no guess by `after_first === null`");
});

test("п.8 the colour of the soft edge of the journal is the colour of its card: NEUTRAL[50] of the tailwind config, plain rgb() (no `color-mix` for an old Safari)", () => {
  const L = require(path.join(root, "src/lib/modal-layout.ts"));
  const { NEUTRAL } = require(path.join(root, "tailwind.config.ts"));
  const hex = "#" + L.SCROLL_FADE_NEUTRAL_50.map((v) => v.toString(16).padStart(2, "0")).join("");
  assert.equal(hex, NEUTRAL[50]);
  const edge = L.scrollEdge(L.SCROLL_FADE_NEUTRAL_50).background;
  assert.ok(edge.includes("rgb(250, 249, 247)") && !/255, 255, 255|#fff|color-mix/.test(edge));
  assert.ok(/255, 255, 255/.test(L.SCROLL_EDGE.background), "a window keeps its white edge");
  const card = fs.readFileSync(path.join(root, "src/components/settings/payments-history.tsx"), "utf8");
  assert.match(card, /className="rounded-xl bg-slate-50 /, "the card is bg-slate-50");
});
