import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";

/**
 * ALGO-64 «От какой цены считаем зарплату», the whole way of the owner in the settings (server c8e4283): the row says the value in force and since when -> the window «От какой цены считаем зарплату?»
 * with its two cards -> the choice of «От цены группы» asks the preview (the lines of the server, nothing is written) -> «Изменить с 1 …» -> the waiting line «С 1 …: от цены группы» and the value in force stay
 * -> «Отменить» withdraws it by its own call -> a stale write is refused with 409 and the sentence of the server.  Every word is compared with the answer of the server, the screen counts nothing.
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Цена для зарплаты");
});

test("the switch of the price base: choose «от цены группы» -> the line «С 1 …» waits -> cancel the change; a stale write is refused", async ({ signIn }) => {
  const seen = await org.owner.api.get("/auth/org/payroll/price-base");
  expect(seen).toMatchObject({ price_base: "student", since: null, pending: null, change_immediate: false });
  const page = await signIn(org.owner);
  await page.goto("/owner/settings?section=payroll");
  const row = page.getByTestId("price-base-row");
  await expect(row).toHaveText(seen.since_line);
  await expect(page.getByTestId("price-base-pending")).toHaveCount(0);

  await page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
  const win = page.getByRole("dialog", { name: seen.modal_title });
  await expect(win.getByTestId("price-base-card-student")).toContainText(seen.options[0].text);
  await expect(win.getByTestId("price-base-card-group")).toContainText(seen.options[1].text);
  const submit = win.getByRole("button", { name: seen.change_button });
  await expect(submit).toBeDisabled();
  await win.getByRole("radio", { name: /^От цены группы/ }).check();
  // the block «что изменится»: the lines of the server, in its order
  const preview = await org.owner.api.get("/auth/org/payroll/price-base/preview?value=group");
  expect(preview.same).toBe(false);
  expect(preview.lines.length).toBeGreaterThan(0);
  const shown = win.getByTestId("price-base-preview");
  await expect(shown).toBeVisible();
  const plain = (text: string) => text.replace(/\s+/g, " ").trim();
  expect((await shown.locator("p").allInnerTexts()).map(plain)).toEqual(preview.lines.map(plain));
  expect((await org.owner.api.get("/auth/org/payroll/price-base")).pending, "the preview writes nothing").toBeNull();
  await expect(submit).toBeEnabled();
  await submit.click();

  // the waiting change: its line, the value in force is the same
  const pending = page.getByTestId("price-base-pending");
  await expect(pending).toBeVisible();
  const waiting = await org.owner.api.get("/auth/org/payroll/price-base");
  expect(waiting.pending).toMatchObject({ price_base: "group" });
  expect(waiting.price_base).toBe("student");
  expect(waiting.pending_line).toMatch(/^С 1.[а-я]+: от цены группы$/);
  await expect(pending).toContainText(plain(waiting.pending_line));
  await expect(row).toHaveText(seen.since_line);

  // a stale write (the owner saw «nothing waits») is refused: 409 with the current state, nothing is written
  const stale: any = await org.owner.api.put("/auth/org/payroll/price-base", { price_base: "student", expected: { price_base: "student", pending_from: null } }).then(() => null, (error: unknown) => error);
  expect(stale?.status).toBe(409);
  expect(stale?.detail?.code).toBe("PAYROLL_PRICE_BASE_CHANGED");
  expect(stale?.detail?.current?.pending?.price_base).toBe("group");

  // «Отменить смену с …» withdraws it by its own call
  await page.getByRole("button", { name: waiting.cancel_label }).click();
  await expect(pending).toHaveCount(0);
  const after = await org.owner.api.get("/auth/org/payroll/price-base");
  expect(after.pending).toBeNull();
  expect(after.price_base).toBe("student");
});
