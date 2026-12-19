// S-Z 3: the title of the block is shown in two parts (the debt in bold, the cause under it with a capital letter).  The tests that compare it with the title of the server put the two parts back:
// «Появится долг N сум» + «: » + the rest with its first letter lowered - equal to the server's sentence, word for word.
const { plain } = require("./server-words.cjs");
async function shownTitle(page) {
  const head = plain(await page.textContent('[data-testid="issued-debt-title"]'));
  const rest = (await page.locator('[data-testid="issued-debt-title-rest"]').count()) ? plain(await page.textContent('[data-testid="issued-debt-title-rest"]')) : "";
  return rest ? `${head}: ${rest.charAt(0).toLowerCase()}${rest.slice(1)}` : head;
}
module.exports = { shownTitle };
