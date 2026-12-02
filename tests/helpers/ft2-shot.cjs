// FRONT-TAILS-2: snapshots of a state of a screen at 1280 and 375 (only with FT2_SHOT=<dir>; otherwise nothing happens). The viewport is put back after.
async function shot(page, name, { asIs = false, viewportOnly = false } = {}) {
  const dir = process.env.FT2_SHOT;
  if (!dir) return;
  if (asIs) { // a page that was OPENED at its width (the layout is chosen at mount): no resizing
    if (viewportOnly) await page.waitForTimeout(700);   // a window scales in: the snapshot is taken when it has settled
    await page.screenshot({ path: `${dir}/${name}-${page.viewportSize().width}.png`, fullPage: !viewportOnly });
    return;
  }
  const original = page.viewportSize();
  for (const [w, h] of [[1280, 900], [375, 812]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `${dir}/${name}-${w}.png`, fullPage: true });
  }
  if (original) await page.setViewportSize(original);
}
module.exports = { shot };
