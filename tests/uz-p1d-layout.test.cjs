// UZ P1-Д, layout: the shared pieces take a long Uzbek word without leaving their box (a chip wraps, a badge widens, a select ends its hint with an ellipsis INSIDE the field, a date does not break at its hyphen).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "ignore" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

for (const width of [375, 1280]) {
  test(`${width}: a long Uzbek word stays inside its box (chip, status chip, badge, select, date)`, async () => {
    const { page } = await openPage(browser, "uz-layout.entry.tsx", () => null, { width, height: 900 });
    await page.evaluate((w) => window.mountLayout(Math.min(w - 16, 600)), width);
    await page.locator('[data-testid="box-dot"]').waitFor({ timeout: 8000 });
    const out = await page.evaluate(() => {
      const rect = (el) => el.getBoundingClientRect();
      const inside = (id, leaf) => { const box = rect(document.querySelector(`[data-testid="${id}"]`)); const range = document.createRange(); range.selectNodeContents(document.querySelector(leaf)); const text = range.getBoundingClientRect(); return { right: Math.round(text.right - box.right), left: Math.round(box.left - text.left) }; };
      const lines = (el) => new Set([...(() => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects(); })()].filter((q) => q.width > 1).map((q) => Math.round(q.top))).size;
      const dateSpan = [...document.querySelectorAll('[data-testid="box-dot"] span')].find((s) => s.textContent.startsWith("29-"));
      return {
        reason: inside("box-reason", '[data-testid="reason-chip"]'), state: inside("box-state", '[data-testid="state-chip"]'), badge: inside("box-badge", '[data-testid="badge"]'),
        reasonLines: lines(document.querySelector('[data-testid="reason-chip"]')), stateLines: lines(document.querySelector('[data-testid="state-chip"]')),
        dateLines: lines(dateSpan), dateText: dateSpan.textContent, badgeW: Math.round(rect(document.querySelector('[data-testid="badge"]')).width),
        select: (() => { const button = document.querySelector('[data-testid="box-select"] button'); const label = button.querySelector("span span"); return { overflow: label.scrollWidth > label.clientWidth, labelRight: Math.round(rect(label).right - rect(button).right), truncated: getComputedStyle(label).textOverflow }; })(),
        page: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    assert.ok(out.reason.right <= 1 && out.reason.left <= 1, `the reason chip text is inside its box: ${JSON.stringify(out.reason)}`);
    assert.ok(out.reasonLines >= 2, "the reason chip wraps inside its 132 px box");
    assert.ok(out.state.right <= 1 && out.state.left <= 1, `the state chip text is inside its box: ${JSON.stringify(out.state)}`);
    assert.ok(out.badge.right <= 1, `the badge shows its label whole: ${JSON.stringify(out.badge)}`);
    assert.ok(out.badgeW >= 152, "the slot of the badge is a minimum");
    assert.equal(out.dateLines, 1, `the date «${out.dateText}» is on one line`);
    assert.equal(out.select.truncated, "ellipsis", "the hint of the select ends with an ellipsis inside the field");
    assert.ok(out.select.labelRight <= 0, `the hint stays inside the button: ${JSON.stringify(out.select)}`);
    assert.ok(out.page <= 0, "no horizontal scroll of the page");
    await page.close();
  });
}

test("the table of the prices of groups: the grid of a row has one track per cell (group, price, scheduled, individual, actions) and the last one follows its content", () => {
  const src = fs.readFileSync(path.join(root, "src/components/payments/group-prices-page.tsx"), "utf8");
  const cols = /const GRID_COLS = "xl:grid-cols-\[([^\]]+)\]"/.exec(src)[1];
  assert.equal(cols.split(/_(?![^(]*\))/).length, 5, cols);
  assert.match(cols, /minmax\(212px,max-content\)$/);
});
