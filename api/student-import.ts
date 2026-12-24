import {
  BadRequestException,
  Body,
  Controller,
  Post,
  UseGuards,
} from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { AdminGuard, OperationsGuard } from "./auth";
import { Db } from "./db";
import { label, studentInput } from "../shared/workflow";
import {
  importColumns,
  maxImportRows,
  type ImportColumn,
  type ImportPreview,
  type PreviewRow,
} from "../shared/student-import";

const request = z.object({
  sheet: z
    .array(z.array(z.string().trim()).max(50))
    .min(2)
    .max(maxImportRows + 1),
  confirm: z
    .object({
      requestKey: z.uuid(),
      tokens: z.array(z.string().length(64)).min(1).max(maxImportRows),
    })
    .optional(),
});

const normalize = (s: string) =>
  s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const headers = new Map<string, ImportColumn>([
  ["nama siswa", "name"],
  ["murid", "name"],
  ["nama", "name"],
  ["wali", "guardian"],
  ["whatsapp", "phone"],
  ["kelas", "program"],
  ["grup", "groupName"],
  ["coach", "coach"],
]);
for (const key of Object.keys(importColumns) as ImportColumn[])
  headers.set(normalize(importColumns[key]), key);

function validateRow(
  cells: string[],
  keys: (ImportColumn | undefined)[],
  number: number,
): PreviewRow {
  const values: PreviewRow["values"] = {};
  const errors: string[] = [];
  if (cells.slice(keys.length).some(Boolean))
    errors.push("Ada data tanpa judul kolom.");
  keys.forEach((key, i) => {
    const value = cells[i];
    if (!key || !value) return;
    values[key] = value;
    if (value.includes("\0") || !label.safeParse(value).success)
      errors.push(
        importColumns[key] + " tidak valid atau melebihi 180 karakter.",
      );
  });
  if (!values.name) errors.push("Nama Murid wajib diisi.");
  if (values.birthDate) {
    const local = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(values.birthDate);
    const iso = local
      ? [local[3], local[2].padStart(2, "0"), local[1].padStart(2, "0")].join(
          "-",
        )
      : values.birthDate;
    if (studentInput.shape.birthDate.safeParse(iso).success)
      values.birthDate = iso;
    else errors.push("Periksa tanggal lahir (DD/MM/YYYY atau YYYY-MM-DD).");
  }
  if (values.gender) {
    const gender = normalize(values.gender);
    if (["l", "laki-laki", "laki laki", "pria"].includes(gender))
      values.gender = "Laki-laki";
    else if (["p", "perempuan", "wanita"].includes(gender))
      values.gender = "Perempuan";
    else errors.push("Isi jenis kelamin dengan L atau P.");
  }
  if (values.phone) {
    // Excel may have dropped the initial zero from an Indonesian mobile number.
    const phone = studentInput.shape.phone.safeParse(
      values.phone.replace(/^8(?=\d{8,11}$)/, "08"),
    );
    if (phone.success) values.phone = phone.data;
    else errors.push("Periksa nomor WhatsApp wali (8–15 digit).");
  }
  return { number, values, errors, matchingNames: [], token: "" };
}

function parseRows([header, ...sheet]: string[][]): ImportPreview {
  const keys = header.map((cell) => headers.get(normalize(cell)));
  const columns = keys.filter((key) => key !== undefined);
  if (!columns.includes("name"))
    throw new BadRequestException(
      "Kolom Nama Murid wajib ada di baris pertama.",
    );
  if (new Set(columns).size !== columns.length)
    throw new BadRequestException(
      "Gunakan satu judul untuk setiap kolom di template.",
    );
  const rows = sheet.flatMap((cells, i) =>
    cells.some(Boolean) ? [validateRow(cells, keys, i + 2)] : [],
  );
  if (!rows.length)
    throw new BadRequestException("File belum berisi data murid.");
  return {
    columns: ["name", ...columns.filter((key) => key !== "name")],
    ignored: header.filter((cell, i) => cell && !keys[i]),
    rows,
  };
}

async function checkDuplicates(
  db: Prisma.TransactionClient,
  rows: PreviewRow[],
) {
  const students = await db.student.findMany({
    select: {
      id: true,
      name: true,
      guardian: true,
      birthDate: true,
      removedAt: true,
    },
    orderBy: { id: "asc" },
  });
  const names = new Map<string, string[]>();
  function add(name: string, description: string) {
    const key = normalize(name);
    if (!names.has(key)) names.set(key, []);
    names.get(key)!.push(description);
  }
  for (const s of students)
    add(
      s.name,
      ["#" + s.id, s.guardian, s.birthDate, s.removedAt && "Dihapus"]
        .filter(Boolean)
        .join(" · "),
    );
  for (const row of rows)
    if (row.values.name) add(row.values.name, "Baris " + row.number);
  for (const row of rows) {
    if (row.errors.length) continue;
    const matches = names
      .get(normalize(row.values.name!))!
      .filter((item) => item !== "Baris " + row.number);
    row.matchingNames = matches.slice(0, 3);
    if (matches.length > 3)
      row.matchingNames.push("+" + (matches.length - 3) + " lainnya");
    // A new namesake between preview and confirmation must trigger another review.
    row.token = createHash("sha256")
      .update(JSON.stringify([row.number, row.values, matches]))
      .digest("hex");
  }
}

@Controller("student-import")
@UseGuards(AdminGuard, OperationsGuard)
export class StudentImportController {
  constructor(private db: Db) {}

  @Post()
  async importStudents(@Body() body: unknown) {
    const { sheet, confirm } = request.parse(body);
    const preview = parseRows(sheet);
    if (!confirm) {
      await checkDuplicates(this.db, preview.rows);
      return preview;
    }
    const { requestKey, tokens } = confirm;
    return this.db.$transaction(
      async (tx) => {
        // Serialize the final duplicate check with both other imports and manual registrations.
        await tx.$executeRaw`LOCK TABLE "Student" IN SHARE ROW EXCLUSIVE MODE`;
        const prior = await tx.studentImportInfo.findMany({
          where: { requestKey },
          select: { rowNumber: true },
        });
        await checkDuplicates(tx, preview.rows);
        if (prior.length) {
          const done = new Set(prior.map((record) => record.rowNumber));
          for (const row of preview.rows) row.imported = done.has(row.number);
          return preview;
        }
        const accepted = new Set(tokens);
        const selected = preview.rows.filter(
          (row) => !row.errors.length && accepted.has(row.token),
        );
        const phones = [
          ...new Set(
            selected.flatMap(({ values }) =>
              values.phone ? [values.phone] : [],
            ),
          ),
        ].sort();
        await tx.contact.createMany({
          data: phones.map((phone) => ({ phone })),
          skipDuplicates: true,
        });
        const contacts = await tx.contact.findMany({
          where: { phone: { in: phones } },
        });
        const contactIds = new Map(contacts.map((c) => [c.phone, c.id]));
        for (const row of selected) {
          const { name, birthDate, gender, guardian, phone, ...source } =
            row.values;
          await tx.student.create({
            data: {
              name: name!,
              birthDate,
              gender,
              guardian,
              answers: {},
              contactId: phone ? contactIds.get(phone) : null,
              importInfo: {
                create: { ...source, requestKey, rowNumber: row.number },
              },
            },
            select: { id: true },
          });
          row.imported = true;
        }
        return preview;
      },
      { timeout: 20000 },
    );
  }
}
