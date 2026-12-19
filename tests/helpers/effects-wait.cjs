// «Что изменится» is on the page from the first moment, as «Считаем, что изменится…» (data-state="loading"); the words of the server come later.
// A test that reads the block waits for the END of the count, not for the block to appear.
const LOADING_WORDS = ["Считаем, что изменится"];
async function waitEffectsSettled(page, selector = '[data-testid="money-effects"]', options = {}) {
  await page.waitForFunction(([css, words]) => {
    const block = document.querySelector(css);
    if (!block) return false;
    if (block.getAttribute("data-state") === "loading" || block.getAttribute("aria-busy") === "true" || block.querySelector('[aria-busy="true"]')) return false;
    return !words.some((word) => (block.textContent || "").includes(word));
  }, [selector, LOADING_WORDS], options);
}
module.exports = { waitEffectsSettled };
