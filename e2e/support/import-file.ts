import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { AUTH_API } from "./env";
import { sendFetch } from "./fresh-fetch";
import type { Session } from "./api";
import { writeZip, type Zip } from "./xlsx-lite";

/**
 * A REAL .xlsx for the import specs, built on the disk by the test itself (a zip of XML parts, no dependency, no buffer handed to the page): the page
 * takes it through the file field by PATH.  Two sheets like the template: «Группы» and «Ученики»; every cell is a text (an inline string), the server reads
 * it like any other text cell.  The header of «Ученики» is the template's, so the server maps the columns by name.
 */
export interface ImportStudentRow {
  surname: string;
  name: string;
  classLevel?: number;
  phone?: string;
  group: string;
  comment?: string;
  paidUntil?: string;
  debt?: string;
  debtOn?: string;
}
export interface ImportGroupRow {
  name: string;
  classLevel?: number;
  teacherEmail?: string;
  maxStudents?: number;
}

const STUDENT_HEAD = ["Фамилия*", "Имя*", "Класс (1-11)*", "Телефон", "Группа*", "Комментарий", "Оплачено до (дата)", "Долг, сум", "Долг на дату"];
const GROUP_HEAD = ["Название группы*", "Класс (1-11)", "Почта учителя", "Макс. учеников"];

const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const letter = (i: number) => String.fromCharCode(65 + i);

function sheetXml(rows: string[][]): string {
  const body = rows
    .map((cells, r) => `<row r="${r + 1}">${cells.map((text, c) => (text === "" ? "" : `<c r="${letter(c)}${r + 1}" t="inlineStr"><is><t xml:space="preserve">${esc(text)}</t></is></c>`)).join("")}</row>`)
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function buildImportXlsx(students: ImportStudentRow[], groups: ImportGroupRow[] = []): Buffer {
  const groupRows = [GROUP_HEAD, ...groups.map((g) => [g.name, g.classLevel === undefined ? "" : String(g.classLevel), g.teacherEmail ?? "", g.maxStudents === undefined ? "" : String(g.maxStudents)])];
  const studentRows = [
    STUDENT_HEAD,
    ...students.map((s) => [s.surname, s.name, String(s.classLevel ?? 7), s.phone ?? "", s.group, s.comment ?? "", s.paidUntil ?? "", s.debt ?? "", s.debtOn ?? ""]),
  ];
  const parts: Zip = new Map();
  parts.set("[Content_Types].xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`));
  parts.set("_rels/.rels", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`));
  parts.set("xl/workbook.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Группы" sheetId="1" r:id="rId1"/><sheet name="Ученики" sheetId="2" r:id="rId2"/></sheets></workbook>`));
  parts.set("xl/_rels/workbook.xml.rels", Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>`));
  parts.set("xl/worksheets/sheet1.xml", Buffer.from(sheetXml(groupRows)));
  parts.set("xl/worksheets/sheet2.xml", Buffer.from(sheetXml(studentRows)));
  return writeZip(parts);
}

/** The folder of the files of one run (a real directory on the disk; the specs choose the files by path). */
const FILES_DIR = join(process.env.E2E_IMPORT_FILES || join(process.cwd(), "..", "artifacts", "money1-stage", ".cache", "e2e_rel", "files"), randomBytes(4).toString("hex"));

/** Writes the file on the disk and returns its path. */
export function writeImportFile(name: string, students: ImportStudentRow[], groups: ImportGroupRow[] = []): string {
  const path = join(FILES_DIR, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buildImportXlsx(students, groups));
  return path;
}

/** The call of the product's own road by the owner (the neighbour's write, a plain check): `preview` or `commit`, with the answers of the person (`decisions` JSON). */
export async function importCall(owner: Session, kind: "preview" | "commit", bytes: Buffer, decisions?: unknown): Promise<{ status: number; body: any }> {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)]), "import.xlsx");
  if (decisions !== undefined) form.append("decisions", JSON.stringify(decisions));
  const res = await sendFetch(`${AUTH_API}/auth/org/import/${kind}`, { method: "POST", headers: { Cookie: owner.api.cookie ?? "" }, body: form });
  const text = await res.text();
  let body: any = text;
  try { body = text ? JSON.parse(text) : null; } catch { /* keep text */ }
  return { status: res.status, body };
}

/** The same, but the file is read from the disk. */
export async function importCallPath(owner: Session, kind: "preview" | "commit", path: string, decisions?: unknown) {
  const { readFileSync } = await import("node:fs");
  return importCall(owner, kind, readFileSync(path), decisions);
}

/**
 * The answers of a neighbour who works through the product's own roads: preview of the file, then ONE answer for every row of the list (`who`: «Это он» = the first like student, or «Новый ученик»;
 * `second`: «Добавить» or «Не добавлять» for the rows that ask the second choice), then the write with the token of that plan.  Returns the answer of the write.
 */
export async function neighbourWrites(owner: Session, bytes: Buffer, who: "he" | "new", second: "add" | "skip" = "add"): Promise<{ status: number; body: any }> {
  let answers: Record<string, any> = {};
  let token: string | undefined;
  for (let pass = 0; pass < 4; pass++) {
    const preview = await importCall(owner, "preview", bytes, token ? { plan_token: token, answers } : undefined);
    if (preview.status !== 200) throw new Error(`the neighbour's preview: ${preview.status} ${JSON.stringify(preview.body).slice(0, 300)}`);
    token = preview.body.plan_token;
    let changed = false;
    for (const row of preview.body.review ?? []) {
      if (!row.required) continue;
      const mine = answers[String(row.row)] ?? { who: null, second_group: null, key: row.row_key };
      if (!mine.who) {
        const pick = who === "new" ? row.options.find((o: any) => o.key === "new") : row.options.find((o: any) => o.label.startsWith("Это он"));
        if (pick) { mine.who = pick.key; changed = true; }
      }
      if (row.second && !mine.second_group) {
        const key = row.second.options.find((o: any) => (second === "add" ? /^add/.test(o.key) : /^skip/.test(o.key)))?.key;
        if (key) { mine.second_group = key; changed = true; }
      }
      mine.key = row.row_key;
      answers[String(row.row)] = mine;
    }
    if (!changed) break;
  }
  return importCall(owner, "commit", bytes, { plan_token: token, answers });
}
