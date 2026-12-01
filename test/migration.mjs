import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

test("Migrasi menyimpan isi reservasi lama, termasuk paket yang telah berganti nama", async () => {
  const stage = mkdtempSync(join(tmpdir(), "fsc-migration-"));
  const schema = "fsc_migration_" + randomUUID().replaceAll("-", "");
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set("schema", schema);
  const env = { ...process.env, DATABASE_URL: url.href };
  const db = new PrismaClient({ datasourceUrl: url.href });
  const migrate = (file) =>
    execFileSync(
      "node_modules/.bin/prisma",
      ["migrate", "deploy", "--schema", file],
      { env, stdio: "pipe" },
    );
  try {
    cpSync("prisma/schema.prisma", join(stage, "schema.prisma"));
    for (const dir of readdirSync("prisma/migrations").filter(
      (n) => n === "migration_lock.toml" || n < "202612010009",
    ))
      cpSync(join("prisma/migrations", dir), join(stage, "migrations", dir), {
        recursive: true,
      });
    migrate(join(stage, "schema.prisma"));
    const old = {
      name: "Nama uji",
      guardian: "Wali",
      phone: "628111111111",
      date: "2026-12-01",
      time: "13:30",
      location: "Kolam",
      notes: "",
      coach: "Pelatih lama",
      plan: "Harga lama",
      program: "Privat Gold",
      credits: 4,
      days: null,
      price: 120000,
    };
    await db.$executeRaw`INSERT INTO "Invoice"(reservation,amount,issued,due) VALUES (${JSON.stringify(old)}::jsonb,120000,'2026-11-01','2026-12-01')`;
    await db.$executeRaw`UPDATE "Invoice" SET reservation = reservation || '{"unmapped":"keep"}'::jsonb`;
    assert.throws(
      () =>
        execFileSync(
          "node_modules/.bin/prisma",
          [
            "db",
            "execute",
            "--schema",
            "prisma/schema.prisma",
            "--file",
            "prisma/migrations/202612010009_reservations_attendance/migration.sql",
          ],
          { env, stdio: "pipe" },
        ),
      /Snapshot data does not match/,
    );
    assert.deepEqual(
      await db.$queryRaw`SELECT reservation->>'unmapped' AS value FROM "Invoice"`,
      [{ value: "keep" }],
    );
    await db.$executeRaw`UPDATE "Invoice" SET reservation=reservation-'unmapped'`;
    migrate("prisma/schema.prisma");
    execFileSync(
      "node_modules/.bin/prisma",
      [
        "migrate",
        "diff",
        "--from-schema-datasource",
        "prisma/schema.prisma",
        "--to-schema-datamodel",
        "prisma/schema.prisma",
        "--exit-code",
      ],
      { env, stdio: "pipe" },
    );
    const i = await db.invoice.findFirstOrThrow({
      include: { reservation: true },
    });
    const { id, planId, coachId, ...snapshot } = i.reservation;
    assert.equal(i.reservationId, id);
    assert.deepEqual(snapshot, old);
    assert.equal(planId, null);
    assert.equal(coachId, null);
    assert.equal(i.amount, 120000);
    const next = await db.serviceReservation.create({ data: old });
    assert.ok(next.id > id);
  } finally {
    await db.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
    );
    await db.$disconnect();
    rmSync(stage, { recursive: true, force: true });
  }
});
