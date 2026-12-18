import { expect, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Org } from "./api";

/** The folder of the frames of the end-to-end scenarios of the «first centre» release (name: scenario-step-width). */
export const SHOTS = process.env.E2E_SHOTS || join(process.cwd(), "..", "artifacts", "design-money", "shots_e2e");

/** A frame of the page as the person sees it; the width of the viewport goes into the name (1280 or 375). */
export async function shot(page: Page, scenario: string, step: string): Promise<void> {
  await page.waitForTimeout(600); // the window has finished opening (no half-drawn frame)
  mkdirSync(SHOTS, { recursive: true });
  const width = page.viewportSize()?.width ?? 0;
  await page.screenshot({ path: join(SHOTS, `${scenario}-${step}-${width}.png`) });
}

export const importDialog = (page: Page): Locator => page.getByRole("dialog", { name: "Импорт данных" });

/** «Импорт» of the list of students → the window on its first step. */
export async function openImport(page: Page, where = "/owner/students"): Promise<Locator> {
  await page.goto(where);
  await page.getByRole("button", { name: "Импорт", exact: true }).click();
  const dialog = importDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Chooses the file BY PATH through the field of the window (a real file of the disk, not a buffer). */
export async function chooseFile(dialog: Locator, path: string): Promise<void> {
  await dialog.locator('input[type="file"]').setInputFiles(path);
  await expect(dialog.getByTestId("import-file-hint")).toBeVisible();
}

/** «Далее»: the file goes to the server, the second step is on the screen. */
export async function next(dialog: Locator): Promise<void> {
  await dialog.getByRole("button", { name: "Далее" }).click();
  await expect(dialog.getByRole("button", { name: "Назад" })).toBeVisible({ timeout: 30_000 }); // only the second step has «Назад»
  await expect(dialog.getByTestId("import-counters")).toBeVisible();
}

/** The numbers of the four counters over the list (the words of the server), by the caption under the number. */
export async function counters(dialog: Locator): Promise<Record<string, number>> {
  const text = (await dialog.getByTestId("import-counters").innerText()).split("\n").map((s) => s.trim()).filter(Boolean);
  const out: Record<string, number> = {};
  for (let i = 0; i + 1 < text.length; i += 2) out[text[i + 1]] = Number(text[i].replace(/\s/g, ""));
  return out;
}

/** Every student of the centre (any status), by the owner's list. */
export async function allStudents(org: Org): Promise<any[]> {
  const items: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const body = await org.owner.api.get<any>("/auth/org/students", { include_meta: true, limit: 500, offset });
    items.push(...body.items);
    if (items.length >= body.total || body.items.length === 0) return items;
  }
}

/** The students of a group by the owner's detail of the group (the current members). */
export async function membersOf(org: Org, groupId: string): Promise<any[]> {
  const detail = await org.owner.api.get<any>(`/auth/org/groups/${groupId}`);
  return detail.students;
}

export const namesOf = (students: any[]): string[] => students.map((s) => s.full_name).sort();
