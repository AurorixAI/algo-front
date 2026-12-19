// REGIME-PREVIEW (screens): the window «Изменить способ оплаты?» tells the OUTCOME of the switch - who, from which day, how much - by the frames of the approved mock
// (artifacts/design-regime-preview/frames: R2, R2a, R2b, R2q, R3, R4, R4a, R4b, R5, R6, R7, R8a-c, R9), in a real browser, on 1280 and 375.  The server is answered by the test; the numbers are the world of the mock.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const F = require("./helpers/regime-preview-fixture.cjs");

const root = path.join(__dirname, "..");
// the pictures of the frames: the folder of the pack when SHOTS is set (the lead and the critic look at them), nothing is written otherwise
const SHOTS = process.env.REGIME_SHOTS || "";
const WIDTHS = [[1280, 900], [375, 812]];
const NBSP = "\u00a0";
let browser;
test.before(async () => {
  const cacheDir = path.join(root, "..", "artifacts", "money1-stage", ".cache", "regime-preview");
  fs.mkdirSync(cacheDir, { recursive: true });
  const css = path.join(cacheDir, "tw-regime.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const plain = (text) => (text ?? "").replace(/\u2060/g, "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
const MODE = { period_mode: "calendar", billing_anchor: "fixed_day" };
const answerOf = (impact, extra = {}) => (r) => (r.method === "PUT" && r.path === "/auth/org/settings/payments" && isDry(r) ? { json: { dry_run: true, regime_impact: impact, ...extra } } : null);

async function open(impact, { width = 1280, height = 900, changes = MODE, answer, error, errorKind, errorCode, saving, newIsPackage = changes.period_mode === "lessons" } = {}) {
  const ctx = await openPage(browser, "regime-preview.entry.tsx", answer ?? answerOf(impact), { width, height });
  await ctx.page.evaluate((p) => window.mount("dialog", { role: "owner", org_role: "owner" }, p), { changes, error, errorKind, errorCode, saving, newIsPackage });
  await ctx.page.waitForSelector('[data-testid="regime-outcome"], [data-testid="regime-failed"], [data-testid="regime-skeleton"]');
  await ctx.page.waitForTimeout(450);     // the window fades in
  return ctx;
}
const text = async (page, selector) => plain(await page.locator(selector).first().textContent());
const raw = async (page, selector) => (await page.locator(selector).first().textContent()) ?? "";
async function shot(page, name, width) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}${width === 375 ? "-375" : ""}.png`) }); }
/**
 * What a person sees, not the arithmetic of `scrollWidth` (which is a rounded number and counts a few px of fractional text width / synthetic glyphs that nobody sees): (1) an element that CLIPS or scrolls
 * its content (`overflow-x` is not `visible`) keeps `scrollWidth <= clientWidth`; (2) an element with visible overflow (the fold button too) and its text must not stick out of the content area of the window
 * (the body of the window, or the card of the journal) by more than 0.5 px, to the right or to the left.  Runs INSIDE the page.
 */
function visibleOverflow(rootSelector) {
  const root = document.querySelector(rootSelector) || document.body;
  const bad = [];
  const name = (el) => `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""} «${(el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 36)}»`;
  const areaOf = (el) => el.closest('[data-modal-part="body"], [data-testid="history-entry"]') || root;
  const clippedByParent = (el) => { for (let up = el.parentElement; up && up !== areaOf(el); up = up.parentElement) if (getComputedStyle(up).overflowX !== "visible") return true; return false; };      // a parent that clips is measured by rule (1) on its own box; what it hides by design (the dot line pulls itself left) is not on the screen
  // п.7: a thing inside a CELL of a grid with several columns is measured against its own cell (the column), not against the body of the window: a sum that runs into the neighbour column is red
  const cellOf = (el) => { const stop = areaOf(el); for (let up = el; up && up !== stop && up !== root; up = up.parentElement) { const holder = up.parentElement; if (holder && holder !== stop) { const st = getComputedStyle(holder); if (st.display === "grid" && st.gridTemplateColumns.trim().split(/\s+/).length > 1) return up; } } return null; };
  const area = (el) => { const holder = cellOf(el) || areaOf(el); const r = holder.getBoundingClientRect(); const st = getComputedStyle(holder); return { left: r.left + parseFloat(st.borderLeftWidth) + parseFloat(st.paddingLeft), right: r.right - parseFloat(st.borderRightWidth) - parseFloat(st.paddingRight) }; };
  for (const el of root.querySelectorAll("*")) {
    if (el.closest(".sr-only, [data-allow-hscroll], svg") || el.hasAttribute("data-touch-zone") || ["INPUT", "TEXTAREA"].includes(el.tagName)) continue;
    const style = getComputedStyle(el);
    if (["inline", "contents", "none"].includes(style.display)) continue;
    if (style.overflowX !== "visible") {
      if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1) bad.push(`${name(el)}: clips ${el.scrollWidth} > box ${el.clientWidth}`);
      continue;
    }
    if (clippedByParent(el)) continue;
    const a = area(el);
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > a.right + 0.5 || r.left < a.left - 0.5)) bad.push(`${name(el)}: sticks out of the content area (${r.left.toFixed(1)}..${r.right.toFixed(1)} of ${a.left.toFixed(1)}..${a.right.toFixed(1)})`);
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent.trim() || !parent || parent.closest(".sr-only, [data-allow-hscroll], svg")) continue;
    if (clippedByParent(parent)) continue;
    const a = area(parent);
    const range = document.createRange();
    range.selectNodeContents(node);
    const r = range.getBoundingClientRect();
    if (r.width > 0 && (r.right > a.right + 0.5 || r.left < a.left - 0.5)) bad.push(`text «${node.textContent.trim().slice(0, 30)}» sticks out of the content area (${r.left.toFixed(1)}..${r.right.toFixed(1)} of ${a.left.toFixed(1)}..${a.right.toFixed(1)})`);
  }
  return [...new Set(bad)];
}
async function noSideways(page, label) {
  if (page.evaluate) await page.evaluate(() => document.fonts && document.fonts.ready);
  const result = await page.evaluate(layoutProbe, '[role="dialog"]');
  const probe = result.bad.filter((line) => !/: content \d+ > box \d+$/.test(line));      // the other findings of the shared probe stay as they are; the arithmetic of the scroll width is replaced by the measure above
  const mine = await page.evaluate(visibleOverflow, '[role="dialog"]');
  assert.deepEqual([...probe, ...mine], [], `${label}: ${[...probe, ...mine].join(" | ")}`);
  assert.ok(result.scroll <= 0, `${label}: the page scrolls sideways by ${result.scroll}`);
}
/** Amber is for ONE thing: the lesson that gets dearer.  Counts the elements of the window painted with a warning colour. */
const amberCount = (page) => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] *')].filter((el) => /(^|\s)(text|bg|border)-(amber|warning|orange|yellow)/.test(el.getAttribute("class") || "")).length);
const FORBIDDEN = /за 30 дней|разниц|на 09\.01|полную цену|Что изменится/i;


/** the boxes of the elements as the probe reads them: [{left, top, right, bottom, width, height}] */
const boxes = (page, selector) => page.locator(selector).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; }));
const box = async (page, selector) => (await boxes(page, selector))[0];

test("R2 / R2_fold / R10a: the head is the server's sentence, one quiet line with the «?» right after it, sections by the day of the switch with a quiet count, two columns on a phone, names folded, nothing amber - on 1280 and 375", async () => {
  for (const [width, height] of WIDTHS) {
    const { page, errors } = await open(F.MAIN, { width, height });
    assert.equal(await text(page, '[role="dialog"] h2'), "Изменить способ оплаты?");
    assert.equal(await page.getByText("Идущий период ученика не меняется — новый способ начнётся со следующего.", { exact: true }).isVisible(), true);
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 15 учеников, 11.12–31.12. С 01.01.2027 все платят 1-го числа.");
    // п.8: «mixed» says the lessons; «в группах без расписания — по дням» is in the «?»
    assert.equal(await text(page, '[data-testid="regime-basis-text"]'), "За неполный период — по доле уроков; цена урока прежняя");
    const sections = page.locator('[data-testid="regime-section"]');
    assert.equal(await sections.count(), 2);
    assert.equal(plain(await sections.nth(0).locator('[data-testid="regime-section-title"]').textContent()), "Переход 11.12 · 9 учеников");
    assert.match(plain(await sections.nth(0).textContent()), /начислят 11\.12, с каждого ученика/);
    assert.equal(plain(await sections.nth(1).locator('[data-testid="regime-section-title"]').textContent()), "Переход 25.12 · 2 ученика");
    // п.14: the name of the part is bold, the count after the dot is regular and quiet - the same in «Не по общему правилу»
    for (const sel of ['[data-testid="regime-section-title"]', '[data-testid="regime-special-title"]']) {
      const parts = await page.locator(`${sel}`).first().locator("span").evaluateAll((els) => els.map((e) => ({ w: Number(getComputedStyle(e).fontWeight), c: getComputedStyle(e).color })));
      assert.equal(parts.length, 2, sel);
      assert.ok(parts[0].w >= 600 && parts[1].w <= 400 && parts[0].c !== parts[1].c, `${sel}: the name is bold, the count is regular and quiet ${JSON.stringify(parts)}`);
    }
    const math = page.locator('[data-testid="regime-row"][data-group="g-m7"]').first();
    const row = plain(await math.textContent());
    assert.match(row, /Математика 7.*5 учеников/);
    assert.match(row, /700 000 сум.*11\.12–10\.01/);
    assert.match(row, /485 000 сум.*11\.12–31\.12 · 9 уроков из 13/);
    assert.ok(!/с 01\.01/.test(row), "the next period of the same sum is not repeated in the row");
    const rawRow = await math.textContent();
    assert.ok(rawRow.includes(`700${NBSP}000${NBSP}сум`) && rawRow.includes(`9${NBSP}уроков${NBSP}из${NBSP}13`), "numbers, «сум» and «9 уроков из 13» never break");
    const karimov = plain(await page.locator('[data-testid="regime-row"][data-group="g-k"]').textContent());
    assert.match(karimov, /474 000 сум.*11\.12–31\.12 · 21 день из 31/);
    // the names are NEVER shown before the press: a folded «Ученики» with an arrow, its name for a reader CONTAINS the visible word (WCAG 2.5.3), its state
    for (const name of ["Азизов Хожиакбар", "Каримов Бобур", "Ахмедов Тимур"]) assert.equal(await page.getByText(name, { exact: true }).first().isVisible(), false, `${name} is hidden until «Ученики» is pressed`);
    const toggle = page.locator('summary[aria-label="Ученики группы Математика 7"]').first();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(plain(await toggle.textContent()), "Ученики");
    assert.equal(await page.locator('[data-testid="regime-names"]').count(), 4, "one fold per row of a group: Математика 7 ×2, Физика 9, Каримов");
    assert.equal(await text(page, '[data-testid="regime-special-title"]'), "Не по общему правилу · 4");
    assert.equal(await text(page, '[data-testid="regime-computed"]'), "Расчёт на 02.12 по расписанию на сегодня");
    const order = await page.evaluate(() => [...document.querySelectorAll('[data-testid="regime-summary"],[data-testid="regime-basis"],[data-testid="regime-section"],[data-testid="regime-special-title"],[data-testid="regime-computed"]')].map((e) => e.getAttribute("data-testid")));
    assert.deepEqual(order, ["regime-summary", "regime-basis", "regime-section", "regime-section", "regime-special-title", "regime-computed"], "the line of the day of the calculation is the LAST thing on the list");
    assert.equal(await amberCount(page), 0, "no amber in a switch that does not raise a price");
    assert.ok(!FORBIDDEN.test(plain(await page.locator('[role="dialog"]').textContent())), "no «за 30 дней», «разница», служебных дат");
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    await noSideways(page, `R2 ${width}`);
    // a wider font (Linux renders wider than the Mac): the fold buttons keep their text and nothing sticks out
    await page.addStyleTag({ content: '[role="dialog"] * { letter-spacing: 0.04em !important; }' });
    await noSideways(page, `R2 wide font ${width}`);
    // п.15: the chip of a reason is a line of its own on every width (nothing else stands in its line)
    for (const r of await page.locator('[data-testid="regime-special-row"]').all()) {
      const alone = await r.evaluate((el) => { const c = el.querySelector('[data-kind="chip"]'); const t = el.querySelector('[data-testid="regime-special-text"]'); return { own: c.parentElement.textContent.trim() === c.textContent.trim(), above: t.getBoundingClientRect().top >= c.getBoundingClientRect().bottom - 1 }; });
      assert.deepEqual(alone, { own: true, above: true }, `${width}: the chip is a line of its own`);
    }
    if (width === 375) {
      // п.15: «Без смены» and «После смены» stand SIDE BY SIDE under the name of the group (not one under the other)
      const m = await math.evaluate((el) => { const q = (s) => [...el.querySelectorAll(s)].map((n) => n.getBoundingClientRect()); const cap = q("[data-col-caption]").filter((r) => r.width > 0); const name = el.querySelector("p").getBoundingClientRect(); return { cap: cap.map((r) => [Math.round(r.left), Math.round(r.top)]), nameBottom: name.bottom }; });
      assert.equal(m.cap.length, 2);
      assert.equal(m.cap[0][1], m.cap[1][1], `the two columns are in ONE line ${JSON.stringify(m)}`);
      assert.ok(m.cap[1][0] > m.cap[0][0] + 100, `…and the second is to the right of the first ${JSON.stringify(m)}`);
      assert.ok(m.cap[0][1] >= m.nameBottom - 1, "…under the name of the group");
      // п.15: the press zone of «Ученики» is at least 44 px high and gives the 12 px back (the look is the same)
      const z = await toggle.evaluate((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { h: r.height, layout: r.height + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom) }; });
      assert.ok(z.h >= 44 && Math.abs(z.layout - 32) < 0.6, `the zone is 44 and the layout 32: ${JSON.stringify(z)}`);
    } else {
      const m = await math.evaluate((el) => { const cap = [...el.querySelectorAll("[data-col-caption]")]; return cap.every((c) => c.getBoundingClientRect().width === 0); });
      assert.ok(m, "on a desktop the captions are not drawn: the columns have a header");
    }
    assert.deepEqual(errors, []);
    await shot(page, "R2", width);
    await page.close();
  }
});

test("R2d: «11.12–31.12 · 9 уроков из 13» - one line with the dot when it fits (1280), two lines WITHOUT the dot when it does not (375): no visible line ends with «·»", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    // the dot is seen only when it is inside the box of its line: a piece that wrapped to the start of a line has its dot pulled out of the box (clipped)
    const lines = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [data-testid="regime-dotline"]')].map((el) => {
      const box = el.getBoundingClientRect();
      const parts = [...el.querySelectorAll("[data-dotline-part]")].map((p) => {
        const r = p.getBoundingClientRect(); const d = p.querySelector("[data-dotline-dot]"); const dr = d ? d.getBoundingClientRect() : null;
        return { top: Math.round(r.top), text: p.textContent, dotSeen: dr ? dr.left >= box.left - 0.5 && dr.right <= box.right + 0.5 : false };
      });
      return { cell: !!el.closest('[data-testid="regime-row"]'), parts, lineTops: [...new Set(parts.map((x) => x.top))].length };
    }));
    assert.ok(lines.length >= 2, `${width}: the cells with a part are drawn as dotted lines (${lines.length})`);
    for (const l of lines) {
      // everywhere: the dot is seen exactly when its piece stands in the same line as the piece before it (never at the end of a line, never at the start)
      assert.deepEqual(l.parts.map((x, i) => (i === 0 || x.dotSeen === (x.top === l.parts[i - 1].top))), l.parts.map(() => true), `${width}: a dot is seen only between two pieces of ONE line ${JSON.stringify(l)}`);
      if (!l.cell) continue;
      if (width === 375) assert.equal(l.lineTops, 2, `375: the dates and the part of a cell are TWO lines ${JSON.stringify(l)}`);
      else {
        assert.equal(l.lineTops, 1, `1280: ONE line ${JSON.stringify(l)}`);
        assert.ok(l.parts.slice(1).every((x) => x.dotSeen && plain(x.text).startsWith("· ")), `1280: the dot stands between the pieces ${JSON.stringify(l)}`);
      }
    }
    const nbsp = await page.locator('[data-testid="regime-row"][data-group="g-m7"]').first().locator("[data-dotline-part]").allTextContents();
    assert.ok(nbsp.join("|").includes(`9${NBSP}уроков${NBSP}из${NBSP}13`) && /11\.12\u2060?–\u2060?31\.12/.test(nbsp[0]), "the pieces keep their glue: «9 уроков из 13» and the range are never torn");
    await shot(page, "R2d", width);
    await page.close();
  }
});

test("R2a: one group opened - the full names in the order of the server, top to bottom in two columns (one on a phone), no sums repeated; pressing again folds them", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    const toggle = page.locator('summary[aria-label="Ученики группы Математика 7"]').first();
    await toggle.click();
    await page.waitForSelector('summary[aria-label="Ученики группы Математика 7"][aria-expanded="true"]');
    await page.waitForTimeout(350);      // the chevron turns (a transition): the probe reads the settled boxes
    const names = page.locator('[data-testid="regime-row"][data-group="g-m7"]').first().locator('[data-testid="regime-name"]');
    assert.deepEqual((await names.allTextContents()).map(plain), F.MATH, "the order is the server's (alphabetical)");
    for (const n of await names.all()) assert.equal(await n.isVisible(), true);
    const list = plain(await page.locator('[data-testid="regime-names"]').first().textContent());
    assert.ok(!/сум/.test(list), "the list of names does not repeat the sums");
    const at = await boxes(page, '[data-testid="regime-row"][data-group="g-m7"] [data-testid="regime-name"]');
    if (width === 1280) {
      // CSS columns fill top to bottom: 5 names = 3 + 2; the 4th name starts the second column at the top
      assert.ok(at[0].left === at[1].left && at[1].left === at[2].left && at[3].left > at[0].left + 100 && at[4].left === at[3].left, `two columns ${JSON.stringify(at.map((b) => [Math.round(b.left), Math.round(b.top)]))}`);
      assert.ok(Math.abs(at[3].top - at[0].top) < 2, "the second column starts at the top");
      assert.ok(at[0].top < at[1].top && at[1].top < at[2].top, "top to bottom");
    } else {
      assert.ok(at.every((b) => b.left === at[0].left), "on a phone the names are one column");
    }
    await noSideways(page, `R2a ${width}`);
    await shot(page, "R2a", width);
    await toggle.click();
    await page.waitForSelector('summary[aria-label="Ученики группы Математика 7"][aria-expanded="false"]');
    assert.equal(await page.getByText("Азизов Хожиакбар", { exact: true }).first().isVisible(), false);
    await page.close();
  }
});

test("R2b: not by the general rule - the chip is the only carrier of the reason, the line has only numbers and dates; the words of money are the server's («в счёт следующего периода», no month)", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    const rows = page.locator('[data-testid="regime-special-row"]');
    assert.equal(await rows.count(), 4);
    const byReason = async (reason) => plain(await page.locator(`[data-testid="regime-special-row"][data-reason="${reason}"]`).textContent());
    assert.match(await byReason("override_price"), /Мусаев Амир.*Математика 7.*Индивидуальная цена.*415 000 сум · 11\.12–31\.12 · 9 уроков из 13; с 01\.01 — 600 000 сум/);
    const prepaid = await byReason("prepaid");
    assert.match(prepaid, /Джалилова Мадина.*Предоплата вперёд.*485 000 сум · 11\.12–31\.12 · 9 уроков из 13\. Оплачено до 28\.02 вместо 10\.03, остаток 215 000 сум — в счёт следующего периода/);
    assert.ok(!/марта/.test(prepaid), "the screen does not turn a date into a month");
    assert.match(await byReason("pause"), /Ли Максим.*Пауза.*Переход 31\.12.*начислений за него не будет.*[сС] 01\.01 — 700 000 сум/);
    assert.match(await byReason("no_price"), /Саидов Алишер.*Подготовка к школе.*Нет цены.*Переход 11\.12\. Начислений нет, пока не задана цена/);
    const chips = (await page.locator('[data-testid="regime-special-row"] [data-kind="chip"]').allTextContents()).map(plain);
    assert.deepEqual(chips.sort(), ["Индивидуальная цена", "Нет цены", "Пауза", "Предоплата вперёд"]);
    assert.equal(await page.locator('[data-testid="regime-special-row"] [data-testid="regime-names"]').count(), 0, "a row of ONE student has no fold of names");
    assert.equal(await amberCount(page), 0);
    await noSideways(page, `R2b ${width}`);
    if (width === 1280) { await page.locator('[data-testid="regime-computed"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await shot(page, "R2b", width); }
    await page.close();
  }
});

test("R2q: the «?» holds the mechanism of two charges in a row and the detail of the groups without a schedule; it opens BELOW, so the head and the cross stay in view; it stands right after the text", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    const gap = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="regime-basis-text"]'); const h = document.querySelector('[data-testid="regime-basis-hint"]');
      const range = document.createRange(); range.selectNodeContents(t);
      const rects = [...range.getClientRects()]; const last = rects[rects.length - 1]; const hr = h.getBoundingClientRect();
      return { dx: hr.left - last.right, line: hr.top < last.bottom && hr.bottom > last.top };
    });
    assert.ok(gap.dx >= 0 && gap.dx < 14 && gap.line, `${width}: the «?» stands right after the last word of the line, not at the right edge ${JSON.stringify(gap)}`);
    const hint = page.locator('[data-testid="regime-basis-hint"]');
    await hint.locator('[role="button"]').focus();
    const bubble = plain(await page.locator('[role="tooltip"]').first().textContent());
    assert.equal(bubble, "В группах без расписания — по дням. В день перехода начислят за неполный период, 1-го числа — за первый полный месяц. У ученика два начисления подряд, но каждое — за свои уроки.");
    const b = await box(page, '[role="tooltip"]');
    const mark = await box(page, '[data-testid="regime-basis-hint"]');
    const summary = await box(page, '[data-testid="regime-summary"]');
    const cross = await box(page, '[role="dialog"] button[aria-label="Закрыть"]');
    assert.ok(b.top >= mark.bottom - 1, `${width}: the bubble opens under the «?»`);
    assert.ok(b.top >= summary.bottom && (b.right <= cross.left || b.bottom <= cross.top || b.top >= cross.bottom), `${width}: the bubble does not cover the first line or the cross`);
    if (width === 1280) await shot(page, "R2q", 1280);
    await page.close();
  }
});

test("R3: общий месяц с 1-го → с 15-го - the new day in the head, the cell «01.01–14.01 · 6 уроков из 13»; a next period of ANOTHER sum is said in the row, of the same sum is not", async () => {
  let ctx = await open(F.TO_15);
  assert.equal(await text(ctx.page, '[data-testid="regime-summary"]'), "Смена коснётся 5 учеников, с 01.01. С 15.01.2027 все платят 15-го числа.");
  assert.equal(await text(ctx.page, '[data-testid="regime-basis-text"]'), "За неполный период — по доле уроков; цена урока прежняя");
  const row = plain(await ctx.page.locator('[data-testid="regime-row"]').first().textContent());
  assert.match(row, /700 000 сум.*01\.01–31\.01.*323 000 сум.*01\.01–14\.01 · 6 уроков из 13/);
  assert.ok(!/с 15\.01/.test(row));
  await shot(ctx.page, "R3", 1280);
  await ctx.page.close();
  ctx = await open(F.PRICE_RISES);
  const rises = plain(await ctx.page.locator('[data-testid="regime-row"]').first().textContent());
  assert.match(rises, /485 000 сум.*11\.12–31\.12 · 9 уроков из 13.*с 01\.01 — 800 000 сум/, "the price of the group rises on 01.01: the row says what the next period costs");
  assert.equal(await amberCount(ctx.page), 0, "a rise of the SUM of a period is not amber (only the price of a lesson is)");
  await ctx.page.close();
});

test("R4 / R4a (п.1): a package - the verdict over the table, the amber change always in its own column at the right (under the line on a phone), the table «Группа / Было / Станет» from the words of the server, no dates", async () => {
  for (const [width, height] of WIDTHS) {
    let { page } = await open(F.PACK12, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 5 учеников, с 11.12.");
    assert.equal(await text(page, '[data-testid="regime-basis-text"]'), "Пакет закрывается проведёнными уроками, а не датами; начнётся с первого урока после 10.12");
    const verdict = page.locator('[data-testid="regime-verdict"]').first();
    assert.equal(plain(await verdict.locator('[data-testid="regime-verdict-title"]').textContent()), "Урок подорожает: ≈ 53 846 → 58 333 сум");
    assert.equal(plain(await verdict.locator('[data-testid="regime-verdict-delta"]').textContent()), "+4 487 сум, +8 %");
    assert.equal(await amberCount(page), 1, "amber is the delta of the price of a lesson - and nothing else");
    const row = page.locator('[data-testid="regime-row"]').first();
    const cells = await row.evaluate((el) => [...el.querySelectorAll("[data-col-caption]")].map((c) => [...c.parentElement.children].map((x) => x.textContent).join(" ").replace(/[\s\u00a0]+/g, " ").trim()));
    assert.deepEqual(cells, ["Было 700 000 сум месяц, 13 уроков", "Станет 700 000 сум пакет, 12 уроков"], "the price and the unit of the way before and after - the words of the server");
    assert.match(plain(await row.textContent()), /Математика 7.*5 учеников/);
    assert.ok(!/\d\d\.\d\d–\d\d\.\d\d/.test(plain(await row.textContent())), "a package has no dates of periods");
    assert.equal(await page.locator('[data-testid="regime-section-title"]').count(), 0, "a switch to packages is one block, not a section with a day");
    assert.equal(await page.locator('[data-testid="regime-computed"]').count(), 1);
    const title = await box(page, '[data-testid="regime-verdict-title"]');
    const delta = await box(page, '[data-testid="regime-verdict-delta"]');
    const block = await box(page, '[data-testid="regime-package-block"]');
    const cellBox = await box(page, '[data-testid="regime-row"] [data-col-caption]');
    assert.ok(title.top < (await box(page, '[data-testid="regime-row"]')).top, "the verdict stands OVER the table");
    if (width === 1280) {
      assert.ok(Math.abs(delta.top - title.top) < 2 && Math.abs(delta.right - block.right) < 2, `the amber change is in the same line, in the fixed column at the right edge ${JSON.stringify([title, delta, block].map((b) => [Math.round(b.left), Math.round(b.top), Math.round(b.right)]))}`);
      const heads = await page.locator('[data-testid="regime-package-block"] [aria-hidden="true"] span').allTextContents();
      assert.deepEqual(heads, ["Группа", "Было", "Станет"]);
      const headBoxes = await boxes(page, '[data-testid="regime-package-block"] [aria-hidden="true"] span');
      const colBoxes = await row.evaluate((el) => [...el.querySelectorAll("[data-col-caption]")].map((c) => c.parentElement.getBoundingClientRect().left));
      assert.ok(Math.abs(headBoxes[1].left - colBoxes[0]) < 1.5 && Math.abs(headBoxes[2].left - colBoxes[1]) < 1.5, "the headers stand over their columns");
    } else {
      assert.ok(delta.top >= title.bottom - 1 && Math.abs(delta.left - title.left) < 2, "on a phone the change stands under the line, in one place");
      assert.ok(cellBox.width > 0, "the captions «Было» / «Станет» are drawn");
    }
    await noSideways(page, `R4 ${width}`);
    await shot(page, "R4", width);
    await page.close();
    ({ page } = await open(F.PACK8, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 8 } }));
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-title"]').first().textContent()), "Урок подорожает: ≈ 53 846 → 87 500 сум");
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-delta"]').first().textContent()), "+33 654 сум, +63 %");
    if (width === 1280) await shot(page, "R4a", width);
    await page.close();
    ({ page } = await open(F.PACK_CHEAPER, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 14 } }));
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-title"]').first().textContent()), "Урок подешевеет: ≈ 53 846 → 50 000 сум");
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-delta"]').first().textContent()), "−3 846 сум, −7 %");
    assert.equal(await amberCount(page), 0, "a cheaper lesson is not amber");
    await page.close();
    ({ page } = await open(F.PACK_TINY, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 13 } }));
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-delta"]').first().textContent()), "+54 сум", "a percent of 0 is not written");
    await page.close();
    ({ page } = await open(F.PACK_TWO, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } }));
    assert.equal(await page.locator('[data-testid="regime-package-block"]').count(), 2, "two lesson prices - two verdicts, each over its own columns");
    assert.equal(await amberCount(page), 1, "the dearer lesson is amber, the cheaper one is not");
    await page.close();
  }
});

test("R4b (п.2): every package is still running - ONE line per group with the same facts under «Переход ≈ с ДД.ММ» / «Когда закончится пакет», the names behind «Ученики», no «Не по общему правилу», the amber once per group line", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.ALL_PACKAGES, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "У всех учеников идёт пакет — новый способ начнётся, когда он закончится");
    const titles = (await page.locator('[data-testid="regime-pending-title"]').allTextContents()).map(plain);
    assert.deepEqual(titles, ["Переход ≈ с 20.12 · 4 ученика", "Когда закончится пакет · 2 ученика"]);
    const rows = page.locator('[data-testid="regime-pending-row"]');
    assert.equal(await rows.count(), 4, "a row per GROUP and part: Математика 7 and Физика 9 under the forecast, the same two under «когда закончится»");
    const first = plain(await rows.nth(0).textContent());
    assert.match(first, /Математика 7.*3 ученика.*Новый способ начнётся ≈ с 20\.12, после последнего урока пакета по расписанию\..*Урок подорожает: ≈ 53 846 → 58 333 сум.*\+4 487 сум, \+8 %/);
    assert.ok(!/Абдуллаев|Азизов|Джемилев/.test(first.replace(/Ученики.*$/, "")), "the names are not in the line");
    assert.match(plain(await rows.nth(2).textContent()), /Математика 7.*1 ученик.*Сумм пока нет: день перехода зависит от последнего урока пакета\./);
    for (const name of ["Абдуллаев Бехруз", "Пердешов Азамат"]) assert.equal(await page.getByText(name, { exact: true }).first().isVisible(), false);
    assert.equal(await page.locator('[data-testid="regime-special-title"], [data-testid="regime-special-row"]').count(), 0, "no heading «Не по общему правилу» for them");
    assert.equal(await amberCount(page), 2, "amber: the dearer lesson of Математика 7 in each part - once per group line; the cheaper one of Физика 9 is calm");
    assert.equal(await page.locator('[data-testid="regime-computed"]').count(), 0, "no sums in the window - no line of the day of the calculation");
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false, "the confirmation is available");
    const toggle = page.locator('summary[aria-label="Ученики группы Математика 7"]').first();
    await toggle.click();
    await page.waitForTimeout(300);
    assert.deepEqual((await rows.nth(0).locator('[data-testid="regime-name"]').allTextContents()).map(plain), ["Абдуллаев Бехруз", "Азизов Хожиакбар", "Джемилев Арслан"]);
    await noSideways(page, `R4b ${width}`);
    if (width === 1280) await shot(page, "R4b", width);
    await page.close();
  }
});

test("R4b-calendar (п.2): a package still running on the way to a CALENDAR way - the forecast part with the sum of the server, «когда закончится» without sums, no lesson price, no amber, names folded, the ordinary part beside", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.PACKAGE_RUNNING_CALENDAR, { width, height });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 4 учеников, 11.12–17.12.", "the head is the text of the server");
    assert.ok(!/все платят/.test(await text(page, '[role="dialog"]')), "all_pay_from is null - no line «С … все платят»");
    assert.equal(await page.locator('[data-testid="regime-section"]').count(), 1);
    assert.equal(await text(page, '[data-testid="regime-section-title"]'), "Переход 11.12 · 2 ученика");
    const titles = (await page.locator('[data-testid="regime-pending-title"]').allTextContents()).map(plain);
    assert.deepEqual(titles, ["Переход ≈ с 17.12 · 1 ученик", "Когда закончится пакет · 1 ученик"]);
    const rows = page.locator('[data-testid="regime-pending-row"]');
    assert.equal(await rows.count(), 2, "a row per group and part");
    const first = plain(await rows.nth(0).textContent());
    // п.6: the order of every row of the window - «Без смены», then «После смены»; the date of a forecast period carries «≈»
    assert.match(first, /Группа.*1 ученик.*Новый способ начнётся ≈ с 17\.12.*Без смены: идёт пакет.*После смены: 323 000 сум · ≈ 17\.12–31\.12 · 6 уроков из 13/);
    assert.equal(await text(page, '[data-testid="regime-pending-after"]'), "После смены: 323 000 сум · ≈ 17.12–31.12 · 6 уроков из 13");
    assert.equal(await page.evaluate(() => { const a = document.querySelector('[data-testid="regime-pending-without"]'); const b = document.querySelector('[data-testid="regime-pending-after"]'); return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }), true, "«Без смены» stands before «После смены»");
    const second = plain(await rows.nth(1).textContent());
    assert.match(second, /Группа.*1 ученик.*Сумм пока нет: день перехода зависит от последнего урока пакета\./);
    assert.ok(!/сум|После смены|Без смены/.test(second.replace(/Ученики.*$/, "").replace(/Сумм пока нет/, "")), "the part without a day has no sums");
    assert.equal(await page.locator('[data-testid="regime-pending-after"]').count(), 1);
    const dialog = await text(page, '[role="dialog"]');
    assert.ok(!/Урок подорожает|Урок подешевеет|цена урока/i.test(dialog.replace("цена урока прежняя", "")), "a calendar way has no lesson price in the pending parts");
    assert.equal(await amberCount(page), 0);
    assert.equal(await page.locator('[data-testid="regime-special-title"], [data-testid="regime-special-row"]').count(), 0, "no heading «Не по общему правилу»");
    for (const name of ["Орлова Дана", "Аликулов Айдар"]) assert.equal(await page.getByText(name, { exact: true }).first().isVisible(), false, `${name} stands only behind «Ученики»`);
    await rows.nth(0).locator("summary").click();
    await page.waitForTimeout(300);
    assert.deepEqual((await rows.nth(0).locator('[data-testid="regime-name"]').allTextContents()).map(plain), ["Орлова Дана"]);
    await noSideways(page, `R4b-calendar ${width}`);
    await shot(page, "R4b-calendar", width);
    await page.close();
  }
});

test("п.6 a package in progress: the paid-ahead phrase stands under the sums like in the special rows when the server sends `paid_until_*` / `lessons_paid_after` / `advance_after`; a date that is not a forecast has no «≈»", async () => {
  const impact = JSON.parse(JSON.stringify(F.PACKAGE_RUNNING_CALENDAR));
  const [noDay, forecast] = impact.special;
  Object.assign(forecast, { paid_until_before: "2027-01-20", paid_until_after: "2027-01-10", advance_after: 100000 });
  Object.assign(noDay, { lessons_paid_after: 5, advance_after: 0 });
  const { page } = await open(impact);
  const rows = page.locator('[data-testid="regime-pending-row"]');
  assert.match(plain(await rows.nth(0).textContent()), /Оплачено до 10\.01 вместо 20\.01, остаток 100 000 сум — в счёт следующего периода/);
  assert.match(plain(await rows.nth(1).textContent()), /Оплачено уроков: 5/);
  const fixed = JSON.parse(JSON.stringify(impact));
  fixed.special[1].switch_is_forecast = false;
  const second = await open(fixed);
  assert.equal(await text(second.page, '[data-testid="regime-pending-after"]'), "После смены: 323 000 сум · 17.12–31.12 · 6 уроков из 13", "a sure day has no «≈»");
  await page.close();
  await second.page.close();
});

test("R5 (п.6): today's saving is returned - a small window without the strip of a subtitle, ONE paragraph of the server, «Оставить смену» / «Вернуть прежний способ»; the heading is neutral while the calculation runs and is put together with the content", async () => {
  for (const [width, height] of WIDTHS) {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const slow = async (r) => { if (r.method === "PUT" && isDry(r)) { await gate; return { json: { dry_run: true, regime_impact: F.CANCEL } }; } return null; };
    const { page } = await open(null, { width, height, answer: slow });
    assert.equal(await text(page, '[role="dialog"] h2'), "Способ оплаты", "while the calculation runs the heading is neutral");
    release();
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.waitForTimeout(300);
    assert.equal(await text(page, '[role="dialog"] h2'), "Вернуть прежний способ оплаты?");
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена, сохранённая сегодня, отменяется — ни у кого ничего не изменится");
    assert.equal(await text(page, '[data-testid="confirm-cancel"]'), "Оставить смену");
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Вернуть прежний способ");
    assert.equal(await page.locator('[data-testid="regime-section"], [data-testid="regime-special-title"], [data-testid="regime-computed"], [data-testid="regime-basis"], [data-testid="regime-special-row"]').count(), 0);
    assert.equal(await page.locator('[data-modal-part="header"] .text-xs').count(), 0, "no strip of a subtitle under the heading of the return");
    const dialog = await box(page, '[role="dialog"]');
    if (width === 1280) assert.ok(dialog.width <= 450, `the window of the return is small (the size «sm»): ${dialog.width}`);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await noSideways(page, `R5 ${width}`);
    await shot(page, "R5", width);
    await page.click('[data-testid="regime-confirm"]');
    assert.deepEqual(await page.evaluate(() => window.__log), ["confirm 2026-12-02 true"], "the saving knows it returns today's way");
    await page.close();
  }
  // the heading of a change does not jump either: neutral, then the final question - once
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { page } = await open(null, { answer: async (r) => { if (r.method === "PUT" && isDry(r)) { await gate; return { json: { dry_run: true, regime_impact: F.MAIN } }; } return null; } });
  assert.equal(await text(page, '[role="dialog"] h2'), "Способ оплаты");
  release();
  await page.waitForSelector('[data-testid="regime-outcome"]');
  assert.equal(await text(page, '[role="dialog"] h2'), "Изменить способ оплаты?");
  await page.close();
});

test("R6 / replaced today (п.7, п.4): the students on the new way already - «их строки ниже считаются от следующего периода каждого», set off by a margin; the way saved today that is replaced; a student who came today", async () => {
  let { page } = await open(F.ALREADY);
  assert.equal(await text(page, '[data-testid="regime-already-new"]'), "У 6 учеников новый способ уже действует — их строки ниже считаются от следующего периода каждого");
  assert.equal(await page.locator('[data-testid="regime-section"]').count(), 1);
  const gap = await page.evaluate(() => { const e = document.querySelector('[data-testid="regime-already-new"]'); const n = e.nextElementSibling; const range = document.createRange(); range.selectNodeContents(e); return n.getBoundingClientRect().top - range.getBoundingClientRect().bottom; });
  assert.ok(gap >= 18, `the note is set off from the list by a margin (${gap}px)`);
  await shot(page, "R6", 1280);
  await page.close();
  ({ page } = await open(F.REPLACES));
  assert.equal(await text(page, '[data-testid="regime-replaces"]'), "Сегодня уже сохранена смена на общий месяц с 15-го числа — она будет заменена");
  await page.close();
  ({ page } = await open(F.JOINED_TODAY));
  assert.match(await text(page, '[data-testid="regime-special-row"][data-reason="joined_today"]'), /Новиков Тимур.*Пришёл сегодня.*Период, начатый сегодня, будет пересчитан: 560 000 сум → 700 000 сум/);
  await page.close();
  // without a new sum: its own phrase, never «→ —»
  const bare = { ...F.JOINED_TODAY, special: [{ ...F.JOINED_TODAY.special[0], without: null, after_first: null, after_next: null }] };
  ({ page } = await open(bare));
  const line = await text(page, '[data-testid="regime-special-row"][data-reason="joined_today"] [data-testid="regime-special-text"]');
  assert.equal(line, "Период, начатый сегодня, будет пересчитан");
  await page.close();
});

test("a calm answer: nobody changes / the centre is empty / the sums are the same - its own words, the confirmation stays available, no list", async () => {
  for (const [impact, words] of [[F.NOBODY, "Способ оплаты не изменит деньги ни у одного ученика"], [F.EMPTY_CENTRE, "В центре ещё нет учеников и оплат — способ оплаты действует с начала учёта"]]) {
    const { page } = await open(impact);
    assert.equal(await text(page, '[data-testid="regime-summary"]'), words);
    assert.equal(await page.locator('[data-testid="regime-section"], [data-testid="regime-special-title"], [data-testid="regime-computed"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.close();
  }
  const { page } = await open(F.UNCHANGED);
  assert.equal(await text(page, '[data-testid="regime-unchanged"]'), "У 3 учеников суммы и дни начисления те же");
  await page.close();
});

test("R7 (п.3, п.15, п.17, п.18): 420 students - the groups beyond the 12th fold (but the group with nothing to charge stays on view), the special students go by reason, a line of a student is «Имя · Группа · его отличие» in a grid; the soft edge of the window is 8 px", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.big(), { width, height });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 420 учеников, 11.12–18.12. С 01.01.2027 все платят 1-го числа.");
    const titles = (await page.locator('[data-testid="regime-section-title"]').allTextContents()).map(plain);
    assert.equal(titles.length, 2);
    assert.match(titles[0], /^Переход 11\.12 · 344 ученика$/);
    // the second day has 16 groups: 12 are drawn - and the one with 0 to charge (the smallest) is among them; 4 are behind «Ещё 4 группы»
    const second = page.locator('[data-testid="regime-section"]').nth(1);
    assert.equal(await second.locator('[data-testid="regime-row"]:visible').count(), 12);
    assert.equal(await second.locator('[data-testid="regime-row"][data-group^="g-Группа Ящерицы"]:visible').count(), 1, "п.18: a group with nothing to charge is never behind «Ещё N групп»");
    const more = second.locator('[data-testid="regime-more-groups"] > details > summary');
    assert.equal(plain(await more.textContent()), "Ещё 4 группы");
    assert.ok(plain(await more.getAttribute("aria-label")).includes("Ещё 4 группы"), "the name of the control contains the visible words");
    assert.equal(await text(page, '[data-testid="regime-special-title"]'), "Не по общему правилу · 37");
    const groups = page.locator('[data-testid="regime-special-group"]');
    assert.deepEqual(await groups.evaluateAll((els) => els.map((e) => e.getAttribute("data-reason"))), ["no_price", "pause", "prepaid", "override_price"], "the order of the reasons is the server's");
    const first = groups.nth(2);
    assert.match(plain(await first.textContent()), /12 учеников.*Предоплата вперёд/);
    const header = await first.evaluate((el) => { const chip = el.querySelector('[data-kind="chip"]'); const why = chip.parentElement.nextElementSibling.getBoundingClientRect(); return { own: chip.getBoundingClientRect().bottom <= why.top + 1 }; });
    assert.ok(header.own, "the chip is a line of its own over the words of the reason");
    assert.equal(await page.getByText("pre01 Особый", { exact: true }).first().isVisible(), false);
    assert.match(plain(await groups.first().textContent()), /6 учеников.*Нет цены/);
    // the soft edge of the window: 8 px, on the full width, only while the body scrolls
    const edge = await page.locator('[data-modal-part="body"]').evaluate((el) => ({ style: el.getAttribute("style") ?? "", scrolls: el.scrollHeight > el.clientHeight }));
    assert.ok(edge.scrolls && /100% 8px no-repeat scroll/.test(edge.style) && !/100% 10px/.test(edge.style), `the edge is 8 px and full width: ${edge.style.slice(0, 120)}`);
    if (width === 1280) { await page.evaluate(() => document.querySelector('[data-testid="regime-special-title"]').scrollIntoView({ block: "start" })); await page.waitForTimeout(200); await shot(page, "R7", width); }
    await first.locator("summary").click();
    assert.equal(plain(await first.locator("summary").textContent()), "Показать 12 учеников");
    assert.ok(plain(await first.locator("summary").getAttribute("aria-label")).startsWith("Показать 12 учеников"), "the name of the control contains the visible words (WCAG 2.5.3)");
    assert.equal(await first.locator('[data-testid="regime-special-row"]').count(), 12, "ALL the students of the reason are in the list - none is left to the journal");
    const line = first.locator('[data-testid="regime-special-row"]').first();
    assert.equal(plain(await line.evaluate((el) => [...el.children].map((c) => c.textContent).join(" "))), "pre01 Особый Математика 7 оплачено до 28.02 (вместо 10.03), остаток 215 000 сум", "общее — в заголовке причины, у ученика — только его отличие");
    const cells = await line.evaluate((el) => [...el.children].map((c) => { const r = c.getBoundingClientRect(); return { left: r.left, top: r.top, size: getComputedStyle(c).fontSize }; }));
    if (width === 1280) assert.ok(cells.length === 3 && cells[0].left < cells[1].left && cells[1].left < cells[2].left && cells.every((c) => Math.abs(c.top - cells[0].top) < 2), "a grid of three cells in ONE line");
    assert.ok(cells.every((c) => c.size === cells[0].size), "one font in the grid");
    assert.ok(!/остальные — в журнале/i.test(plain(await page.locator('[role="dialog"]').textContent())));
    await noSideways(page, `R7 ${width}`);
    // a wider font (Linux renders wider than the Mac): the fold buttons keep their text and nothing sticks out
    await page.addStyleTag({ content: '[role="dialog"] * { letter-spacing: 0.04em !important; }' });
    await noSideways(page, `R7 wide font ${width}`);
    if (width === 1280) { await page.locator('[data-testid="regime-computed"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await shot(page, "R7-open", width); }
    await page.close();
  }
});

test("п.3 a list that is cut: the count of the reason is the server's, the line «и ещё N» is the difference", async () => {
  const sp = F.big().special.filter((s) => s.reason === "prepaid").slice(0, 5);
  const cut = { ...F.big(), special: sp, special_total: 37, special_truncated: true, special_by_reason: { prepaid: 12, pause: 8, override_price: 11, no_price: 6 } };
  const { page } = await open(cut);
  assert.equal(await text(page, '[data-testid="regime-special-title"]'), "Не по общему правилу · 37");
  const group = page.locator('[data-testid="regime-special-group"][data-reason="prepaid"]');
  assert.match(plain(await group.textContent()), /12 учеников/);
  await group.locator("summary").click();
  assert.equal(await group.locator('[data-testid="regime-special-row"]').count(), 5);
  assert.match(plain(await group.textContent()), /и ещё 7$/);
  await page.close();
});

test("R8a / R8b (п.9, п.17): the calculation runs - a skeleton as tall as the head of the answer and a locked button WITHOUT a line over it; it failed - one block with «Повторить» and its refresh sign, the confirmation locked, visible without a press", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slow = async (r) => { if (r.method === "PUT" && isDry(r)) { await gate; return { json: { dry_run: true, regime_impact: F.MAIN } }; } return null; };
  let { page } = await open(null, { answer: slow });
  assert.equal(await page.locator('[data-testid="regime-skeleton"]').count(), 1);
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
  assert.equal(await page.locator('[data-testid="regime-why"]').count(), 0, "п.9: no line «Кнопка включится, когда…» over the buttons");
  assert.ok(!/Кнопка включится/.test(await page.locator('[role="dialog"]').textContent()));
  const skeleton = await box(page, '[data-testid="regime-skeleton"]');
  await shot(page, "R8a", 1280);
  release();
  await page.waitForSelector('[data-testid="regime-outcome"]');
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
  const head = await page.evaluate(() => { const a = document.querySelector('[data-testid="regime-summary"]').getBoundingClientRect(); const b = document.querySelector('[data-testid="regime-basis"]').getBoundingClientRect(); return { top: a.top, bottom: b.bottom }; });
  assert.ok(Math.abs(skeleton.height - (head.bottom - head.top)) < 1.5, `the skeleton is as tall as the head of the answer (${skeleton.height} / ${head.bottom - head.top}): the window does not jump`);
  await page.close();

  for (const [width, height] of WIDTHS) {
    let fail = true;
    const flaky = (r) => (r.method === "PUT" && isDry(r) ? (fail ? { status: 500, json: { detail: { message: "boom" } } } : { json: { dry_run: true, regime_impact: F.MAIN } }) : null);
    ({ page } = await open(null, { width, height, answer: flaky }));
    const failed = page.locator('[data-testid="regime-failed"]');
    assert.equal(await failed.getAttribute("role"), "alert");
    assert.equal(await failed.isVisible(), true);
    const words = plain(await failed.textContent());
    assert.match(words, /Не удалось посчитать/);
    assert.match(words, /Сохранять без расчёта нельзя — настройки не изменены/);
    assert.equal(await page.locator('[data-testid="regime-why"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
    assert.equal(await page.locator('[data-testid="regime-failed"] [data-testid="regime-retry"]').textContent().then(plain), "Повторить");
    assert.equal(await page.locator('[data-testid="regime-retry"] svg').count(), 1, "«Повторить» has the sign of a refresh");
    assert.equal(await page.locator('[data-testid="regime-failed"] [data-testid="regime-failed"]').count(), 0, "the red block is not inside a second frame");
    await noSideways(page, `R8b ${width}`);
    await shot(page, "R8b", width);
    fail = false;
    await page.click('[data-testid="regime-retry"]');
    await page.waitForSelector('[data-testid="regime-outcome"]');
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.close();
  }
});

test("R8c (п.10): the saving is refused - the server's words under the heading and OUTSIDE the scroll (a rectangle test), «Расчёт ниже устарел» over the muted calculation that cannot be focused, the main button is «Пересчитать» and asks again", async () => {
  for (const [width, height] of WIDTHS) {
    const { page, calls } = await open(F.big(), { width, height, error: "Настройки оплат уже изменил другой пользователь", errorCode: "REGIME_PREVIEW_STALE" });
    const err = page.locator('[data-testid="regime-save-error"]');
    assert.equal(await err.getAttribute("role"), "alert");
    assert.equal(await err.isVisible(), true, "visible without a press or a scroll");
    assert.match(plain(await err.textContent()), /Не сохранено.*Настройки оплат уже изменил другой пользователь/);
    assert.equal(await err.evaluate((e) => Boolean(e.closest('[data-modal-part="notice"]')) && !e.closest('[data-modal-part="body"]')), true, "the refusal is in the notice row of the window, outside the scrolling body");
    const dialog = await box(page, '[role="dialog"]');
    const at = await box(page, '[data-testid="regime-save-error"]');
    assert.ok(at.top >= dialog.top && at.bottom <= dialog.bottom && at.top < dialog.top + dialog.height / 2, "inside the window, in its upper half");
    // the body scrolls to its end: the refusal does not move
    await page.locator('[data-modal-part="body"]').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(100);
    const after = await box(page, '[data-testid="regime-save-error"]');
    assert.ok(Math.abs(after.top - at.top) < 1 && after.bottom <= dialog.bottom, "the refusal stays in view whatever the body scrolls to");
    await page.locator('[data-modal-part="body"]').evaluate((el) => { el.scrollTop = 0; });
    // «Расчёт ниже устарел» stands over the calculation; the muted part is not reachable
    assert.equal(await text(page, '[data-testid="regime-stale-line"]'), "Расчёт ниже устарел");
    assert.equal(await page.evaluate(() => document.querySelector('[data-testid="regime-stale-line"]').getBoundingClientRect().bottom <= document.querySelector('[data-testid="regime-outcome"]').getBoundingClientRect().top + 1), true);
    assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), "true");
    assert.equal(await page.locator('[data-testid="regime-outcome"]').evaluate((e) => e.inert), true, "the muted calculation is inert");
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="regime-outcome"]'))), false, `Tab ${i}: the focus never enters the muted calculation`);
    }
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Пересчитать");
    const before = calls.filter((c) => isDry(c)).length;
    await noSideways(page, `R8c ${width}`);
    if (width === 1280 || width === 375) await shot(page, "R8c", width);
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="regime-save-error"]'));
    await page.waitForSelector('[data-testid="regime-outcome"]:not([data-stale="true"])');
    assert.equal(calls.filter((c) => isDry(c)).length, before + 1, "«Пересчитать» asks the server again");
    assert.equal(await page.locator('[data-testid="regime-stale-line"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-outcome"]').evaluate((e) => e.inert), false);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    assert.deepEqual(await page.evaluate(() => window.__log), [], "«Пересчитать» does not save");
    await page.close();
  }
});

test("п.11 a refusal of the FORM (nothing was sent) is only said: no «Пересчитать», the calculation is not muted, the main button is the normal one", async () => {
  const { page } = await open(F.MAIN, { error: "Укажите число уроков в оплате", errorKind: "form" });
  const err = page.locator('[data-testid="regime-save-error"]');
  assert.equal(await err.isVisible(), true);
  assert.match(plain(await err.textContent()), /Не сохранено.*Укажите число уроков в оплате/);
  assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты", "a recalculation would not help: the form has to be corrected");
  assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), null);
  assert.equal(await page.locator('[data-testid="regime-stale-line"]').count(), 0);
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
  await page.close();
});

test("п.13 two calculations in a row: the answer of the OLD one that comes after the new one is not shown", async () => {
  const A = { billing_day: 10 };
  const B = { billing_day: 12 };
  let releaseA;
  const gateA = new Promise((resolve) => { releaseA = resolve; });
  const answer = async (r) => {
    if (!(r.method === "PUT" && isDry(r))) return null;
    if (r.body && r.body.billing_day === 10) { await gateA; return { json: { dry_run: true, regime_impact: { ...F.MAIN, text: "ОТВЕТ НА ПЕРВЫЙ ВОПРОС" } } }; }
    return { json: { dry_run: true, regime_impact: { ...F.MAIN, text: "ОТВЕТ НА ВТОРОЙ ВОПРОС" } } };
  };
  const { page, calls } = await openPage(browser, "regime-preview.entry.tsx", answer, { width: 1280, height: 900 });
  await page.evaluate((p) => window.mount("dialog", { role: "owner", org_role: "owner" }, p), { changes: A, body: A });
  await page.waitForSelector('[data-testid="regime-skeleton"]');
  await page.evaluate((p) => window.update(p), { changes: B, body: B });
  await page.waitForSelector('[data-testid="regime-outcome"]');
  assert.equal(await text(page, '[data-testid="regime-summary"]'), "ОТВЕТ НА ВТОРОЙ ВОПРОС");
  releaseA();
  await page.waitForTimeout(500);
  assert.equal(await text(page, '[data-testid="regime-summary"]'), "ОТВЕТ НА ВТОРОЙ ВОПРОС", "the old answer came late and is not drawn");
  assert.deepEqual(calls.filter((c) => isDry(c)).map((c) => c.body.billing_day), [10, 12]);
  await page.close();
});

test("R9 (journal, п.5): a NEW record is drawn by the same component and grid as the window, with the sentence of the server over it, «Расчёт … на тот день», «Не по общему правилу · N» folded with the chips of the reasons; the return is ONE line; an OLD record keeps its old look", async () => {
  const server = (r) => (r.path === "/auth/org/settings/payments/history" ? { json: F.journal() } : null);
  for (const [width, height] of WIDTHS) {
    const { page } = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
    await page.click('button:has-text("Журнал настроек оплат")');
    await page.waitForSelector('[data-testid="history-entry"]');
    const entries = page.locator('[data-testid="history-entry"]');
    assert.equal(await entries.count(), 3);
    const fresh = entries.nth(0);
    assert.equal(await fresh.locator('[data-testid="regime-outcome"]').count(), 1, "the new record carries the shared outcome");
    assert.match(plain(await fresh.textContent()), /Способ оплаты: «Свой месяц у каждого ученика» → «Общий месяц для всех»\. Смена коснётся 9 учеников, 11\.12–31\.12\. С 01\.01\.2027 все платят 1-го числа\./);
    assert.equal((plain(await fresh.textContent()).match(/Смена коснётся/g) || []).length, 1, "the sentence of the server is said once");
    assert.match(plain(await fresh.locator('[data-testid="regime-section-title"]').first().textContent()), /^Переход 11\.12 · 4 ученика$/);
    assert.match(plain(await fresh.locator('[data-testid="regime-row"]').first().textContent()), /700 000 сум.*485 000 сум.*9 уроков из 13/);
    assert.equal(plain(await fresh.locator('[data-testid="regime-computed"]').textContent()), "Расчёт на 02.12 по расписанию на тот день");
    assert.equal(await fresh.locator('summary[aria-label^="Ученики группы"]').count() > 0, true, "the names are behind the fold in the journal too");
    assert.equal(await fresh.getByText("Каримова Алия", { exact: true }).first().isVisible(), false);
    await shot(page, "R9-journal", width);       // the journal as the owner finds it: the record folded
    // «Не по общему правилу · N»: the title and the chips with the numbers are in view, the students are behind the fold
    assert.equal(plain(await fresh.locator('[data-testid="regime-special-title"]').textContent()), "Не по общему правилу · 4");
    assert.deepEqual((await fresh.locator('[data-testid="regime-special-chips"] [data-kind="chip"]').allTextContents()).map(plain), ["Нет цены · 1", "Пауза · 1", "Предоплата вперёд · 1", "Индивидуальная цена · 1"]);
    assert.equal(await fresh.locator('[data-testid="regime-special-row"]:visible').count(), 0, "the students are folded");
    const fold = fresh.locator('[data-testid="regime-special-fold"] > summary');
    assert.equal(plain(await fold.textContent()), "Показать 4 ученика");
    await fold.click();
    await page.waitForTimeout(300);
    assert.equal(await fresh.locator('[data-testid="regime-special-row"]:visible').count(), 4);
    assert.match(plain(await fresh.locator('[data-testid="regime-special-row"][data-reason="prepaid"]').textContent()), /Аликулов Айдар.*Группа.*оплачено до 28\.02 \(вместо 10\.03\), остаток 215 000 сум/);
    // the return: one line of the server
    const back = entries.nth(1);
    assert.equal(plain(await back.locator("p").nth(1).textContent()), "Смена способа оплаты, сохранённая сегодня, отменена");
    assert.equal(await back.locator('[data-testid="regime-outcome"]').count(), 0, "the record of a return has no grid and no chips");
    const old = entries.nth(2);
    assert.equal(await old.locator('[data-testid="regime-outcome"]').count(), 0);
    assert.match(plain(await old.textContent()), /Пакет уроков.*Подробнее/);
    assert.ok(!/(?:^|\s)·\s*:\s*;/.test(plain(await fresh.textContent())), "no chains of «·», «:» and «;»");
    await noSideways(page, `journal ${width}`);
    await shot(page, "R9-journal-open", width);
    await page.close();
  }
});

test("R9 (journal, п.5, п.17): a long journal scrolls INSIDE its card with a soft edge of 8 px and a margin under the last record - the last line is never cut by the edge", async () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ ...F.journal().items[0], id: `e-${i}` }));
  const { page } = await openPage(browser, "regime-preview.entry.tsx", (r) => (r.path === "/auth/org/settings/payments/history" ? { json: { items } } : null), { width: 375, height: 812 });
  await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
  await page.click('button:has-text("Журнал настроек оплат")');
  await page.waitForSelector('[data-testid="history-list"]');
  const list = page.locator('[data-testid="history-list"]');
  const scrolls = await list.evaluate((el) => el.scrollHeight > el.clientHeight);
  assert.equal(scrolls, true, "the list is capped and scrolls");
  await page.waitForTimeout(150);
  assert.match((await list.getAttribute("style")) ?? "", /100% 8px no-repeat scroll/, "the soft edge is drawn while the list scrolls");
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.waitForTimeout(100);
  const end = await page.evaluate(() => { const l = document.querySelector('[data-testid="history-list"]'); const last = [...l.querySelectorAll('[data-testid="history-entry"]')].pop(); return { gap: l.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom }; });
  assert.ok(end.gap >= 8, `a margin under the last record (${end.gap}px)`);
  await page.close();
});

test("the window keeps the line of the start of the accounting when that changes too, and says nothing about debt when it does not", async () => {
  const zero = { memberships_with_new_debt: 0, debt_delta: 0, memberships_with_changed_advance: 0, advance_delta: 0 };
  let { page } = await open(F.MAIN, { answer: answerOf(F.MAIN, { impact: { memberships_with_new_debt: 2, debt_delta: 140000, memberships_with_changed_advance: 0, advance_delta: 0 } }) });
  assert.match(await text(page, '[data-testid="regime-start-impact"]'), /Долг изменится у 2 учеников: \+140 000 сум/);
  await page.close();
  ({ page } = await open(F.MAIN, { answer: answerOf(F.MAIN, { impact: zero }) }));
  assert.equal(await page.locator('[data-testid="regime-start-impact"]').count(), 0, "no line «Долг и аванс ни у кого не изменятся» under a switch that has no sums of debt");
  await page.close();
});

// ── the page of the settings: the window in its real place ───────────────────────────────────────

const PAY = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12 };
/** The server of the page: the settings, the dry run (`impact`), the saving (`put` may wait). */
function pageServer({ current, impact = F.MAIN, put }) {
  return async (r) => {
    if (r.path !== "/auth/org/settings/payments") return null;
    if (r.method === "GET") return { json: current };
    if (isDry(r)) return { json: { dry_run: true, regime_impact: impact } };
    if (put) { const answer = await put(r); if (answer) return answer; }
    return { json: { ...current, ...r.body } };
  };
}
async function settingsPage(server, { width = 1280, height = 900 } = {}) {
  const ctx = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
  await ctx.page.evaluate(() => window.mount("settings", { role: "owner", org_role: "owner" }, {}));
  await ctx.page.waitForSelector('[data-testid="payments-help"], [role="radio"]');
  // Б5: in EVERY test of the page the body of the saving that confirms the window is the body of the dry run it looked at (the one function builds both)
  const close = ctx.page.close.bind(ctx.page);
  ctx.page.close = async (...args) => {
    const puts = ctx.calls.filter((c) => c.method === "PUT" && c.path === "/auth/org/settings/payments");
    puts.forEach((put, i) => {
      if (isDry(put) || put.body?.preview_computed_on === undefined) return;
      const dry = puts.slice(0, i).filter(isDry).pop();
      assert.ok(dry, "a saving with the day of a calculation has a dry run before it");
      const { preview_computed_on: _day, ...saved } = put.body;
      assert.deepEqual(dry.body, saved, "the body of the dry run is the body of the saving");
    });
    return close(...args);
  };
  return ctx;
}
const save = (page) => page.locator('button:has-text("Сохранить")').first().click();

test("R9 (page, п.11, п.12): the saving carries the day of the calculation; a stale calculation is refused in the window («Пересчитать»); the window opened again is CLEAN (no old refusal); the saved change is announced where the owner looks", async () => {
  for (const [width, height] of WIDTHS) {
    let stale = true;
    const server = pageServer({ current: PAY, put: async () => { if (stale) { stale = false; return { status: 409, json: { detail: { code: "REGIME_PREVIEW_STALE", message: "Расчёт устарел — пересчитайте." } } }; } return null; } });
    const { page, calls } = await settingsPage(server, { width, height });
    await page.getByText("Общий месяц для всех", { exact: false }).first().click();
    await save(page);
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.click('[data-testid="regime-confirm"]');
    // the first saving is refused as stale: the words of the server over the muted calculation, at once
    await page.waitForSelector('[data-testid="regime-save-error"]');
    assert.match(plain(await page.locator('[data-testid="regime-save-error"]').textContent()), /Расчёт устарел — пересчитайте\./);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Пересчитать");
    assert.equal(await page.locator('[data-testid="regime-stale-line"]').count(), 0, "п.3: the notice says it - the line does not repeat it");
    const puts = () => calls.filter((c) => c.method === "PUT" && !isDry(c));
    assert.equal(puts()[0].body.preview_computed_on, "2026-12-02", "the day of the calculation goes with the saving");
    // п.11: the window is closed and opened again - the old refusal does not come back
    await page.click('[data-testid="confirm-cancel"]');
    await page.waitForSelector('[role="dialog"]', { state: "detached" });
    await save(page);
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-testid="regime-save-error"]').count(), 0, "a refusal of the earlier attempt does not belong to the new window");
    assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), null);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-saved"]');
    const saved = page.locator('[data-testid="regime-saved"]');
    assert.equal(await saved.getAttribute("role"), "status");
    assert.equal(plain(await saved.textContent()), "Способ оплаты изменён");
    assert.equal(await saved.isVisible(), true);
    assert.equal(puts().length, 2);
    assert.equal(puts()[1].body.preview_computed_on, "2026-12-02");
    await page.close();
  }
});

test("п.12 the notice about the saved change names WHAT was changed - the way, the day of the shared month, the size of a package, the return - and goes out at the next change of the form", async () => {
  const scenarios = [
    ["mode", PAY, async (page) => { await page.getByText("Общий месяц для всех", { exact: false }).first().click(); }, F.MAIN, "Способ оплаты изменён"],
    ["day", { ...PAY, billing_anchor: "fixed_day" }, async (page) => { await page.getByRole("combobox", { name: "День, с которого начинается общий месяц" }).click(); await page.getByRole("option", { name: "10", exact: true }).click(); }, F.MAIN, "День общего месяца изменён"],
    ["package", { ...PAY, period_mode: "lessons" }, async (page) => { await page.locator("#payments-lessons").fill("8"); }, F.PACK8, "Размер пакета изменён"],
    ["return", PAY, async (page) => { await page.getByText("Общий месяц для всех", { exact: false }).first().click(); }, F.CANCEL, "Смена способа оплаты отменена"],
  ];
  for (const [name, current, change, impact, words] of scenarios) {
    const { page, calls } = await settingsPage(pageServer({ current, impact }));
    await change(page);
    await save(page);
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-saved"]');
    assert.equal(plain(await page.locator('[data-testid="regime-saved"]').textContent()), words, name);
    assert.equal(calls.filter((c) => c.method === "PUT" && !isDry(c)).length, 1, name);
    // any next change of the form takes the notice away (here: a switch that has nothing to do with the way of payment)
    await page.locator('[role="switch"]').first().click();
    await page.waitForSelector('[data-testid="regime-saved"]', { state: "detached", timeout: 3000 }).catch(() => {});
    assert.equal(await page.locator('[data-testid="regime-saved"]').count(), 0, `${name}: the notice goes out at the next change of the form`);
    await page.close();
  }
});

test("п.13 the window of the saving is held: a double press of «Изменить» is ONE saving, and while it runs neither Escape nor a press on the backdrop closes the window; п.11 a refusal of the form has no «Пересчитать»", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { page, calls } = await settingsPage(pageServer({ current: PAY, put: async () => { await gate; return null; } }));
  await page.getByText("Общий месяц для всех", { exact: false }).first().click();
  await save(page);
  await page.waitForSelector('[data-testid="regime-outcome"]');
  await page.locator('[data-testid="regime-confirm"]').dblclick();
  await page.waitForTimeout(300);
  const puts = () => calls.filter((c) => c.method === "PUT" && !isDry(c));
  assert.equal(puts().length, 1, "a double press is one saving");
  await page.keyboard.press("Escape");
  await page.mouse.click(4, 4);
  await page.waitForTimeout(500);       // the backdrop ignores a press in its first moments; after that it would close - unless the saving runs
  assert.equal(await page.locator('[role="dialog"]').count(), 1, "Escape and the backdrop do not close the window while it saves");
  assert.equal(await page.locator('[role="dialog"] button[aria-label="Закрыть"]').isDisabled(), true);
  release();
  await page.waitForSelector('[data-testid="regime-saved"]');
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  assert.equal(puts().length, 1);
  await page.close();
});

test("п.11 the check of the form says «Не сохранено» in the window - without «Пересчитать» (nothing was sent)", async () => {
  const { page, calls } = await settingsPage(pageServer({ current: { ...PAY, period_mode: "lessons" } }));
  await page.locator("#payments-lessons").fill("999");
  await save(page);
  await page.waitForSelector('[data-testid="regime-outcome"]');
  await page.click('[data-testid="regime-confirm"]');
  await page.waitForSelector('[data-testid="regime-save-error"]');
  assert.match(plain(await page.locator('[data-testid="regime-save-error"]').textContent()), /Не сохранено.*Число уроков в оплате: от/);
  assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить размер пакета", "no «Пересчитать»: a recalculation would not help");
  assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), null);
  assert.equal(calls.filter((c) => c.method === "PUT" && !isDry(c)).length, 0, "nothing was sent");
  await page.close();
});

test("п.19 one rule - one text: the hint of the page under the choice and the subtitle of the window say the same words", async () => {
  const { page } = await settingsPage(pageServer({ current: PAY }));
  await page.getByText("Общий месяц для всех", { exact: false }).first().click();
  const hint = await text(page, '[data-testid="regime-hint"]');
  await save(page);
  await page.waitForSelector('[data-testid="regime-outcome"]');
  const subtitle = plain(await page.locator('[data-modal-part="header"] .text-xs').first().textContent());
  assert.equal(hint, "Идущий период ученика не меняется — новый способ начнётся со следующего.");
  assert.equal(subtitle, hint);
  await page.close();
});

test("the window is the standard one: only components and tokens of the design system, no way around a shared component (no observers, timers or !important), the names of the old model are gone", async () => {
  const dialog = fs.readFileSync(path.join(root, "src/components/settings/regime-change-dialog.tsx"), "utf8");
  const outcome = fs.readFileSync(path.join(root, "src/components/money/regime-outcome.tsx"), "utf8");
  assert.ok(!/WhatIfBody|normalizeWhatIf|regimeImpactLines|EFFECTS_TITLE/.test(dialog), "the old body of the window is gone");
  assert.ok(!/MutationObserver|setInterval|setTimeout|!important|\[&>|style=\{\{/.test(dialog + outcome), "no way around a shared component");
  assert.match(dialog, /notice=\{/, "the refusal stands in the notice row of the shared window");
  assert.match(dialog, /size=\{cancel && !wideCancel \? "sm" : "lg"\}/, "the sizes of the shared window: a return with nothing to list is small, with rows - wide");
  assert.ok(!/why=|whyId=/.test(dialog), "п.9: no line «почему» over the buttons");
  const whatif = fs.readFileSync(path.join(root, "src/lib/whatif.ts"), "utf8");
  assert.ok(!/horizonDays|charged_before|chargedBeforeTotal|Начислено за/.test(whatif), "no branch of the billing mode in whatif.ts");
});

test("the measure of noSideways catches a real overflow: an unbreakable label wider than the window on a phone is RED", async () => {
  const { page } = await open(F.MAIN, { width: 375, height: 800 });
  await noSideways(page, "before");
  await page.evaluate(() => { const el = document.querySelector('[data-testid="regime-row"] p.font-semibold'); el.textContent = "Ы".repeat(60); el.style.whiteSpace = "nowrap"; el.style.overflowWrap = "normal"; });
  await assert.rejects(() => noSideways(page, "long label"), /long label/);
  await page.close();
});

test("п.7 the measure of noSideways sees a sum that runs into the NEIGHBOUR column: a long unbreakable sum in the cell «Без смены» on a phone is RED (the body of the window would still hold it)", async () => {
  const { page } = await open(F.MAIN, { width: 375, height: 800 });
  await noSideways(page, "before");
  const where = await page.evaluate((glue) => {
    const cell = document.querySelectorAll('[data-testid="regime-row"]')[0].querySelectorAll(":scope > div > div")[1];
    const sum = cell.querySelector("p");
    sum.textContent = Array(7).fill("888").join(glue);
    const body = document.querySelector('[data-modal-part="body"]').getBoundingClientRect();
    const own = cell.getBoundingClientRect();
    const r = document.createRange(); r.selectNodeContents(sum.firstChild);
    const text = r.getBoundingClientRect();
    return { insideBody: text.right <= body.right, outOfCell: text.right > own.right + 0.5 };
  }, NBSP);
  assert.deepEqual(where, { insideBody: true, outOfCell: true }, "the premise: the text is inside the window but not inside its column");
  await assert.rejects(() => noSideways(page, "sum in cell"), /sum in cell/);
  await page.close();
});

// ── fix2 (03.12): the page and the window after the mini-review ──────────────────────────────────

const GO = (page, name) => page.getByText(name, { exact: false }).first().click();
const putsOf = (calls) => calls.filter((c) => c.method === "PUT" && !isDry(c));

test("п.1 «Пакеты → Общий месяц → Пакеты» and a new term of payment: the way is the same - NO window, one saving, the term is saved (a dead end of the window is gone)", async () => {
  for (const [width, height] of WIDTHS) {
    const { page, calls } = await settingsPage(pageServer({ current: { ...PAY, period_mode: "lessons", pay_due_lessons: 3 }, impact: null }), { width, height });
    await GO(page, "Общий месяц для всех");
    await page.locator('label:has-text("Пакет уроков") input[name="payments-model"]').check();
    assert.equal(await page.locator('label:has-text("Пакет уроков") input[name="payments-model"]').isChecked(), true);
    await page.locator('[data-testid="pay-due-lessons"]').fill("2");
    // §88 п.7: the term is saved only after the calculation of IT came (the button is shut until then); that calculation is the dry run of the term alone
    await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Сохранить"); return Boolean(b) && !b.disabled && !document.querySelector('[data-testid="pay-due-loading"]'); });
    await save(page);
    await page.waitForTimeout(400);
    assert.equal(await page.locator('[role="dialog"]').count(), 0, "no window: the way does not change by meaning");
    assert.deepEqual(calls.filter(isDry).map((c) => Object.keys(c.body).sort()), [["pay_due_lessons"]], "nothing was asked for a calculation of the way: the only dry run is the one of the term");
    assert.equal(putsOf(calls).length, 1, "one saving");
    assert.equal(putsOf(calls)[0].body.pay_due_lessons, 2);
    const { preview_computed_on: _unused, ...sentBody } = putsOf(calls)[0].body;
    assert.deepEqual(sentBody, { pay_due_lessons: 2 }, "Б5: the body is the term alone - no field of the way goes to the server after the way there and back");
    assert.equal(putsOf(calls)[0].body.preview_computed_on, undefined, "an ordinary saving of the section");
    assert.equal(await page.locator('[data-testid="regime-failed"]').count(), 0);
    await page.close();
  }
});

test("п.1б the server answers the dry run with `regime_impact: null` (the way does not change by its meaning): the window closes and the section is saved as usual - no failure of a calculation", async () => {
  const { page, calls } = await settingsPage(pageServer({ current: PAY, impact: null }));
  await GO(page, "Общий месяц для всех");
  await save(page);
  await page.waitForSelector('[role="dialog"]', { state: "detached" });
  await page.waitForTimeout(300);
  assert.equal(await page.locator('[data-testid="regime-failed"]').count(), 0, "no «Не удалось посчитать»");
  assert.equal(putsOf(calls).length, 1, "the section is saved");
  assert.equal(putsOf(calls)[0].body.billing_anchor, "fixed_day");
  assert.equal(putsOf(calls)[0].body.preview_computed_on, undefined);
  await page.close();
});

test("п.3 a refusal that is NOT «расчёт устарел» (403, 422, 409 of another kind): the words of the server, the calculation is not muted, no «Расчёт ниже устарел», the main button is the same (a repeat), no loop of calculations", async () => {
  const refusals = [
    [403, { detail: { code: "FORBIDDEN", message: "Нет прав на смену способа оплаты" } }],
    [422, { detail: { code: "PAYMENT_INVALID", message: "Число уроков вне допустимого" } }],
    [409, { detail: { code: "BALANCE_CHANGED", message: "Баланс изменился, повторите" } }],
  ];
  for (const [status, json] of refusals) {
    const { page, calls } = await settingsPage(pageServer({ current: PAY, put: async () => ({ status, json }) }));
    await GO(page, "Общий месяц для всех");
    await save(page);
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-save-error"]');
    assert.match(plain(await page.locator('[data-testid="regime-save-error"]').textContent()), new RegExp(`Не сохранено.*${json.detail.message}`), String(status));
    assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), null, `${status}: the calculation is not muted`);
    assert.equal(await page.locator('[data-testid="regime-stale-line"]').count(), 0, `${status}: no «Расчёт ниже устарел»`);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты", `${status}: the main button is the same`);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForTimeout(400);
    assert.equal(putsOf(calls).length, 2, `${status}: the press repeats the saving`);
    assert.equal(calls.filter(isDry).length, 1, `${status}: the calculation is not asked again by itself`);
    await page.close();
  }
});

test("п.3 «расчёт устарел» (409 REGIME_PREVIEW_STALE): the calculation is muted, «Пересчитать» asks again, and the line over the calculation does not repeat the words of the notice", async () => {
  let stale = true;
  const put = async () => { if (stale) { stale = false; return { status: 409, json: { detail: { code: "REGIME_PREVIEW_STALE", message: "Расчёт устарел — пересчитайте." } } }; } return null; };
  const { page, calls } = await settingsPage(pageServer({ current: PAY, put }));
  await GO(page, "Общий месяц для всех");
  await save(page);
  await page.waitForSelector('[data-testid="regime-outcome"]');
  await page.click('[data-testid="regime-confirm"]');
  await page.waitForSelector('[data-testid="regime-save-error"]');
  assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), "true");
  assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Пересчитать");
  assert.equal(await page.locator('[data-testid="regime-stale-line"]').count(), 0, "the notice already says it: the line does not say it twice");
  await page.click('[data-testid="regime-confirm"]');
  await page.waitForSelector('[data-testid="regime-outcome"]:not([data-stale="true"])');
  assert.equal(calls.filter(isDry).length, 2, "«Пересчитать» asked once more");
  await page.close();
});

test("п.4 «новый способ — пакет» is what the OWNER chose (the property of the window), not a guess by `after_first` or the word of the unit", async () => {
  // a package fixture, but the owner chose a calendar way: a table of a calendar way («Без смены / После смены»), no verdict about a lesson
  let { page } = await open(F.PACK12, { changes: { period_mode: "calendar", billing_anchor: "fixed_day" }, newIsPackage: false });
  assert.equal(await page.locator('[data-testid="regime-package-block"], [data-testid="regime-verdict"]').count(), 0);
  assert.match(plain(await page.locator('[data-testid="regime-outcome"]').textContent()), /Без смены/);
  await page.close();
  ({ page } = await open(F.PACK12, { changes: { period_mode: "lessons", lessons_per_payment: 12 } }));
  assert.equal(await page.locator('[data-testid="regime-package-block"]').count(), 1);
  await page.close();
  // a running package on the way to a package: the verdict stands even when the server's word of the unit does not begin with «пакет»; on the way to a calendar one it never does
  const worded = JSON.parse(JSON.stringify(F.ALL_PACKAGES));
  for (const s of worded.special) s.unit_after = "12 уроков в оплате";
  ({ page } = await open(worded, { changes: { period_mode: "lessons", lessons_per_payment: 12 } }));
  assert.equal(await page.locator('[data-testid="regime-pending-row"] [data-testid="regime-verdict"]').count() > 0, true, "the owner chose a package: the lesson price is told");
  await page.close();
  const calendar = JSON.parse(JSON.stringify(F.ALL_PACKAGES));
  for (const s of calendar.special) s.unit_after = "пакет, 12 уроков";
  ({ page } = await open(calendar, { changes: MODE, newIsPackage: false }));
  assert.equal(await page.locator('[data-testid="regime-pending-row"] [data-testid="regime-verdict"]').count(), 0, "the owner chose a calendar way: no lesson price, whatever the unit says");
  await page.close();
});

test("п.8 the soft edge of the scrolling journal is painted in the colour of the CARD, not in white (the edge does not make a light band on the grey card)", async () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ ...F.journal().items[0], id: `f-${i}` }));
  const { page } = await openPage(browser, "regime-preview.entry.tsx", (r) => (r.path === "/auth/org/settings/payments/history" ? { json: { items } } : null), { width: 375, height: 812 });
  await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
  await page.click('button:has-text("Журнал настроек оплат")');
  await page.waitForSelector('[data-testid="history-list"]');
  await page.waitForTimeout(150);
  const got = await page.evaluate(() => { const card = document.querySelector('[data-testid="payments-history"]'); const list = document.querySelector('[data-testid="history-list"]'); return { card: getComputedStyle(card).backgroundColor, style: list.getAttribute("style") || "" }; });
  assert.match(got.card, /^rgb\(/);
  const [r, g, b] = got.card.match(/\d+/g);
  assert.ok(got.style.includes(`rgb(${r}, ${g}, ${b})`), `the fade has the colour of the card ${got.card}: ${got.style.slice(0, 200)}`);
  assert.ok(!/rgb\(255, 255, 255\)|#fff\b/.test(got.style), "no white in the soft edge of the journal");
  await page.close();
});

// ── fix3 (03.12): the day of the switch is the day of the saving; unmarked lessons, a package paid but not begun, the return with rows, the journal ──────────

test("Б1 the lessons before today are not marked: ONE quiet line over the list with the «?», the note «уточнится после отметки» beside the day of a row that waits for marks (1280 and 375)", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.FIX3, { width, height });
    const line = page.locator('[data-testid="regime-unmarked"]');
    assert.equal(await line.count(), 1);
    assert.equal(await text(page, '[data-testid="regime-unmarked-text"]'), "У 4 учеников есть неотмеченные прошедшие уроки — после отметки день перехода может уточниться");
    assert.equal(await page.locator('[data-testid="regime-unmarked-hint"]').count() > 0, true, "the «?» is there");
    const order = await page.evaluate(() => { const top = (s) => document.querySelector(`[data-testid="${s}"]`).getBoundingClientRect().top; return top("regime-summary") <= top("regime-unmarked") && top("regime-unmarked") <= top("regime-section-title"); });
    assert.ok(order, "the line stands under the sentence of the server and over the sections");
    const row = page.locator('[data-testid="regime-row"]').first();
    assert.equal(plain(await row.locator('[data-testid="regime-marks-note"]').textContent()), "уточнится после отметки");
    const sameColumn = await row.evaluate((el) => { const note = el.querySelector('[data-testid="regime-marks-note"]').getBoundingClientRect(); const dates = [...el.querySelectorAll('[data-testid="regime-dotline"]')][0].getBoundingClientRect(); return note.top >= dates.bottom - 1 && Math.abs(note.left - dates.left) < 2; });
    assert.ok(sameColumn, "the note stands right under the day of the switch");
    await noSideways(page, `unmarked ${width}`);
    await shot(page, "R10-unmarked-fix3", width);
    await page.close();
  }
  // without unmarked lessons nothing is said
  const { page } = await open(F.MAIN);
  assert.equal(await page.locator('[data-testid="regime-unmarked"], [data-testid="regime-marks-note"]').count(), 0);
  await page.close();
});

test("Б3 a package paid but not begun: «Без смены» is the text of the server (never «—»), the row of the special student says the advance in the words of the server; the amber is not used", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.FIX3, { width, height });
    const row = page.locator('[data-testid="regime-row"]').first();
    assert.match(plain(await row.textContent()), /пакет из 10 уроков — 650 000 сум, начнётся с первого урока/);
    assert.ok(!/—\s*(?:550|$)/.test(plain(await row.locator("div").nth(1).textContent())), "no dash instead of the package");
    const special = page.locator('[data-testid="regime-special-row"][data-reason="prepaid"]');
    assert.equal(await special.count(), 1);
    assert.match(plain(await special.textContent()), /Аликулов.*Предоплата вперёд.*550 000 сум.*Если урок 04\.12 не отметят: оплата пакета 650 000 сум — в счёт нового способа, остаток 100 000 сум/);
    assert.equal(await special.locator('[data-testid="regime-marks-note"]').count(), 0, "the caution is inside the sentence of the advance: the note is not repeated");
    assert.equal(await page.locator('.text-amber-800').count(), 0, "the amber is only for a lesson that gets dearer");
    await special.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await noSideways(page, `package not begun ${width}`);
    await shot(page, "R11-package-not-begun-fix3", width);
    await page.close();
  }
});

test("Б2 the return with rows: the paragraph of the server, the columns «Сейчас / После отмены» in the same view as the outcome, the names behind «Ученики», a package that waits for its first lesson (1280 and 375)", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.CANCEL3, { width, height });
    assert.equal(await text(page, '[role="dialog"] h2'), "Вернуть прежний способ оплаты?");
    assert.match(await text(page, '[data-testid="regime-summary"]'), /^Смена, сохранённая сегодня, отменяется\. У 6 учеников изменятся начисления после смены$/);
    const rows = page.locator('[data-testid="regime-cancel-row"]');
    assert.equal(await rows.count(), 2);
    assert.match(plain(await rows.nth(0).textContent()), /Группа.*5 учеников.*550 000 сум.*07\.12.31\.12.*11 уроков из 13.*пакет из 10 уроков — 650 000 сум, начнётся с первого урока/);
    assert.match(plain(await rows.nth(1).textContent()), /1 ученик.*423 000 сум.*пакет из 10 уроков — 500 000 сум/);
    // «Сейчас» is written like «Без смены»: the sum on the first line, the dates under it, «11 уроков из 13» in the DotLine; no «: » and no brackets of the server's one-line text
    const now = rows.nth(0).locator('[data-testid="regime-cancel-now"]');
    assert.equal(plain(await now.locator('[data-testid="regime-cancel-now-sum"]').textContent()), "550 000 сум");
    assert.equal(await now.locator('[data-testid="regime-dotline"]').count(), 1);
    assert.equal(plain(await now.locator('[data-testid="regime-dotline"]').textContent()), "07.12–31.12 · 11 уроков из 13");
    assert.ok(!/[:()]/.test(await now.textContent()), "no one-line text of the server");
    const weights = await rows.nth(0).evaluate((li) => ({ now: getComputedStyle(li.querySelector('[data-testid="regime-cancel-now-sum"]')).fontVariantNumeric, nowSum: Number(getComputedStyle(li.querySelector('[data-testid="regime-cancel-now-sum"]')).fontWeight), afterWords: Number(getComputedStyle(li.querySelector('[data-testid="regime-cancel-after-sum"]')).fontWeight) }));
    assert.ok(weights.now.includes("tabular-nums"), weights.now);
    assert.ok(weights.afterWords >= 600, "the side after the return is the bold one, like «После смены»");
    if (width === 1280) assert.equal(await page.locator('[data-modal-part="body"] [aria-hidden="true"].sm\\:grid').count() > 0, true, "the column heads «Группа / Сейчас / После отмены»");
    assert.equal(await page.locator('[data-testid="regime-section"], [data-testid="regime-special-title"], [data-testid="regime-basis"], [data-testid="regime-unmarked"], [data-testid="regime-computed"], [data-testid="regime-replaces"], [data-testid="regime-special-row"]').count(), 0);
    assert.ok(await page.evaluate(() => document.querySelector('[data-testid="regime-summary"]').getBoundingClientRect().bottom <= document.querySelector('[data-testid="regime-cancel-row"]').getBoundingClientRect().top), "the rows are UNDER the paragraph");
    assert.equal(await page.getByText("Каримова Алия", { exact: true }).first().isVisible(), false, "the names are folded");
    await rows.nth(0).locator("summary").click();
    await page.waitForTimeout(250);
    assert.equal(await rows.nth(0).locator('[data-testid="regime-name"]:visible').count(), 5);
    const dialog = await box(page, '[role="dialog"]');
    if (width === 1280) assert.ok(dialog.width > 450, `with rows the window is wide: ${dialog.width}`);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Вернуть прежний способ");
    await noSideways(page, `cancel rows ${width}`);
    await shot(page, "R5-cancel-rows-fix3", width);
    await page.click('[data-testid="regime-confirm"]');
    assert.deepEqual(await page.evaluate(() => window.__log), ["confirm 2026-12-07 true"]);
    await page.close();
  }
});

test("Б2/Б4 the journal: the record of a return shows its rows (names up to 50 and «и ещё N»); the record of a change shows the students whose package is running, like the window", async () => {
  const cancel = F.journalCancel3();
  cancel.details.cancel_rows[0].names_more = 7;
  const server = (r) => (r.path === "/auth/org/settings/payments/history" ? { json: { items: [cancel, F.journalPending()] } } : null);
  for (const [width, height] of WIDTHS) {
    const { page } = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
    await page.click('button:has-text("Журнал настроек оплат")');
    await page.waitForSelector('[data-testid="history-entry"]');
    const entries = page.locator('[data-testid="history-entry"]');
    const back = entries.nth(0);
    assert.equal(plain(await back.locator("p").nth(1).textContent()), "Смена способа оплаты, сохранённая сегодня, отменена");
    assert.equal(await back.locator('[data-testid="regime-cancel-row"]').count(), 2, "the rows of the return are in the journal");
    assert.equal(await back.locator('[data-testid="regime-summary"]').count(), 0, "the sentence of the record is not said twice");
    assert.match(plain(await back.locator('[data-testid="regime-cancel-row"]').first().textContent()), /550 000 сум.*07\.12.31\.12 · 11 уроков из 13.*пакет из 10 уроков — 650 000 сум/);
    await back.locator('[data-testid="regime-cancel-row"] summary').first().click();
    await page.waitForTimeout(250);
    assert.equal(plain(await back.locator('[data-testid="regime-names-more"]').textContent()), "и ещё 7");
    await shot(page, "R9-journal-cancel-fix3", width);
    const pending = entries.nth(1);
    assert.ok(await pending.locator('[data-testid="regime-pending-title"]').count() >= 1, "the running package is in the journal too");
    assert.equal(await pending.locator('[data-testid="regime-pending-row"]').count() > 0, true);
    assert.match(plain(await pending.locator('[data-testid="regime-pending-title"]').first().textContent()), /^Переход ≈ с 20\.12 · 4 ученика$|Переход/);
    assert.equal(await pending.locator('[data-testid="regime-pending-title"]').filter({ hasText: "Когда закончится пакет" }).count(), 1);
    await noSideways(page, `journal fix3 ${width}`);
    await pending.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await shot(page, "R9-journal-pending-fix3", width);
    await page.close();
  }
});

// ── fix4 (03.12): the tails of the check of Opus ──────────────────────────────────────────────────────────────────────────────

test("fix4 п.2 a running package that waits for marks: the note «уточнится после отметки» stands on the row of the group (and only there); the number of the students with the note is the one of the line over the list (1280 and 375)", async () => {
  const marked = (name, o = {}) => F.special({ student_name: name, group_name: "Математика 7", reason: "package_running", switch_on: "2026-12-20", switch_is_forecast: true, per_lesson_before: 53846, per_lesson_after: 58333, per_lesson_delta: 4487, per_lesson_percent: 8, price_amount: 700000, unit_before: "месяц, 13 уроков", unit_after: "пакет, 12 уроков", depends_on_marks: true, ...o });
  const impact = F.summary({
    students_affected: 3, pending_package_students: 3, unmarked_before_students: 2, text: "Новый способ начнётся, когда закончатся пакеты", empty_reason: "all_packages_running",
    special_total: 3, special: [marked("Абдуллаев Бехруз"), marked("Азизов Хожиакбар"), marked("Джемилев Арслан", { depends_on_marks: false })],
  });
  for (const [width, height] of WIDTHS) {
    const { page } = await open(impact, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } });
    const rows = page.locator('[data-testid="regime-pending-row"]');
    assert.equal(await rows.count(), 2, "the sign is in the key of the group: two lines");
    const noted = rows.filter({ has: page.locator('[data-testid="regime-marks-note"]') });
    assert.equal(await noted.count(), 1);
    assert.equal(plain(await noted.locator('[data-testid="regime-marks-note"]').textContent()), "уточнится после отметки");
    assert.match(plain(await noted.textContent()), /2 ученика/);
    assert.equal(await page.locator('[data-testid="regime-marks-note"]').count(), 1);
    assert.match(await text(page, '[data-testid="regime-unmarked-text"]'), /^У 2 учеников /);
    await noSideways(page, `pending marks ${width}`);
    await page.close();
  }
});

test("fix4 п.4/п.8 the journal: the return says «До отмены / После отмены» (the window says «Сейчас»), no note «уточнится после отметки» in the journal, a row of a part of the list says «и ещё N» for the names the journal cut", async () => {
  const cancel = F.journalCancel3();
  const change = JSON.parse(JSON.stringify(F.journalPending()));
  const marked = F.read("preview-example-fix3.json");
  const record = { ...F.read("journal-example.json"), id: "marks-1", details: { ...marked, kind: "change", after: { period_mode: "calendar", billing_anchor: "fixed_day", billing_day: 1, lessons_per_payment: 12 } } };
  record.details.sections[0].rows[0].names_more = 7;
  const server = (r) => (r.path === "/auth/org/settings/payments/history" ? { json: { items: [cancel, record, change] } } : null);
  for (const [width, height] of WIDTHS) {
    const { page } = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
    await page.click('button:has-text("Журнал настроек оплат")');
    await page.waitForSelector('[data-testid="history-entry"]');
    const entries = page.locator('[data-testid="history-entry"]');
    const back = entries.nth(0);
    const captions = await back.locator("[data-col-caption]").allTextContents();
    assert.ok(captions.includes("До отмены") && captions.includes("После отмены"), `captions: ${captions}`);
    assert.ok(!captions.includes("Сейчас"), "«Сейчас» is the word of the window: a record of the journal is of the past");
    if (width === 1280) assert.deepEqual((await back.locator('[aria-hidden="true"].sm\\:grid span').allTextContents()).map(plain), ["Группа", "До отмены", "После отмены"]);
    const entry = entries.nth(1);
    assert.equal(await entry.locator('[data-testid="regime-row"]').count() > 0, true);
    assert.equal(await entry.locator('[data-testid="regime-marks-note"]').count(), 0, "the journal does not promise a refinement");
    await entry.locator('[data-testid="regime-row"] summary').first().click();
    await page.waitForTimeout(250);
    assert.equal(plain(await entry.locator('[data-testid="regime-names-more"]').first().textContent()), "и ещё 7");
    await noSideways(page, `journal fix4 ${width}`);
    await page.close();
  }
  // the window keeps its words and its note
  const { page } = await open(F.CANCEL3);
  assert.ok((await page.locator("[data-col-caption]").allTextContents()).includes("Сейчас"));
  await page.close();
  const { page: win } = await open(F.FIX3);
  assert.equal(await win.locator('[data-testid="regime-row"] [data-testid="regime-marks-note"]').count() > 0, true, "the window keeps the note");
  await win.close();
});
