// DAYOFF-2А Р2-17 (the way of DAYOFF1_FIX2, part Т): the boxes of SEVERAL elements are read in ONE `evaluate` (one frame), after the fonts are ready - separate `boundingBox()` calls may land in different states of a page that is still settling.
/** `await frameBoxes(locatorA, locatorB, ...)` -> `[{x, y, width, height}, ...]`, the same shape as `boundingBox()`; every locator must match (the first match is taken). */
async function frameBoxes(...locators) {
  const handles = await Promise.all(locators.map((locator) => locator.first().elementHandle({ timeout: 5000 })));
  const page = locators[0].page();
  return page.evaluate(async (elements) => {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    return elements.map((element) => { const rect = element.getBoundingClientRect(); return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }; });
  }, handles);
}
module.exports = { frameBoxes };
