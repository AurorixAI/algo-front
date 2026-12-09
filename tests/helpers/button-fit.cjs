// LESSONS 235 (fix-stage, Э1): a label of a button is read WHOLE - the content is not wider than the box (`scrollWidth ≤ clientWidth`), the text lies inside the box on both sides, the box stays inside the screen.
// The probe takes every visible button (and radio tile) of the scope (the open window, else the page) and returns the facts; `assertButtonsFit` turns them into the verdict with the name of the button in the message.
const assert = require("node:assert/strict");

function buttonFacts(scopeSelector) {
  const scope = (scopeSelector && document.querySelector(scopeSelector)) || document.querySelector('[role="dialog"]') || document.body;
  const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
  return [...scope.querySelectorAll('button, [role="radio"]')].filter(seen).map((el) => {
    const box = el.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const label = (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || 20;
    return {
      label, testId: el.getAttribute("data-testid") || "", sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight,
      leftGap: Math.round((text.left - box.left) * 10) / 10, rightGap: Math.round((box.right - text.right) * 10) / 10,
      left: Math.round(box.left * 10) / 10, right: Math.round(box.right * 10) / 10, vw: innerWidth, height: Math.round(box.height * 10) / 10,
      lines: text.height > 0 ? Math.round(text.height / lineHeight) : 0,
    };
  });
}

/** Returns the facts (so a test can add its own checks, e.g. the number of lines) after asserting that no label is cut. */
async function assertButtonsFit(page, where, scopeSelector = null) {
  const facts = await page.evaluate(buttonFacts, scopeSelector);
  assert.ok(facts.length > 0, `${where}: the probe found no button`);
  for (const f of facts) {
    const name = `${where}: «${f.label.slice(0, 70)}»${f.testId ? ` [${f.testId}]` : ""}`;
    assert.ok(f.sw <= f.cw + 1, `${name} content ${f.sw} > box ${f.cw}`);
    assert.ok(f.sh <= f.ch + 1, `${name} content height ${f.sh} > box ${f.ch}`);
    assert.ok(f.leftGap >= -0.5 && f.rightGap >= -0.5, `${name} the text sticks out of its box (left ${f.leftGap}, right ${f.rightGap})`);
    assert.ok(f.left >= 0 && f.right <= f.vw + 0.5, `${name} the box leaves the screen (${f.left}..${f.right} of ${f.vw})`);
  }
  return facts;
}

module.exports = { buttonFacts, assertButtonsFit };
