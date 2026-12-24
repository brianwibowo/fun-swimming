import {
  BadRequestException,
  ConflictException,
  Controller,
  Delete,
  NotFoundException,
  Param,
  ParseIntPipe,
  Put,
  UseGuards,
} from "@nestjs/common";
import { Prisma, type Pass } from "@prisma/client";
import { dayInJakarta } from "../shared/workflow";
import { AdminGuard, OperationsGuard } from "./auth";
import { Db } from "./db";

// Hold a shared lock until the new assignment commits. A concurrent removal
// must see that assignment or finish first and make this check fail.
export async function checkStudents(
  tx: Prisma.TransactionClient,
  ids: number[],
) {
  if (!ids.length) return;
  const rows = await tx.$queryRaw<{ removedAt: Date | null }[]>`
    SELECT "removedAt" FROM "Student" WHERE id IN (${Prisma.join(ids)})
    ORDER BY id FOR SHARE`;
  if (rows.some((s) => s.removedAt))
    throw new ConflictException(
      "Pulihkan murid yang dihapus sebelum melanjutkan.",
    );
  if (rows.length !== ids.length)
    throw new BadRequestException("Periksa kembali profil murid yang dipilih.");
}

export async function checkCoach(tx: Prisma.TransactionClient, id: number) {
  const [coach] = await tx.$queryRaw<
    { name: string; active: boolean; removedAt: Date | null }[]
  >`
    SELECT name, active, "removedAt" FROM "Coach" WHERE id=${id} FOR SHARE`;
  if (!coach) throw new BadRequestException("Pelatih tidak ditemukan.");
  if (coach.removedAt)
    throw new ConflictException(
      "Pulihkan pelatih yang dihapus sebelum melanjutkan.",
    );
  return coach;
}

async function lockPass(tx: Prisma.TransactionClient, id: number) {
  const [pass] = await tx.$queryRaw<Pass[]>`
    SELECT * FROM "Pass" WHERE id=${id} FOR UPDATE`;
  if (!pass) throw new NotFoundException("Keanggotaan tidak ditemukan.");
  await checkStudents(tx, [pass.studentId]);
  return pass;
}

export async function checkPass(tx: Prisma.TransactionClient, id: number) {
  const pass = await lockPass(tx, id);
  if (pass.removedAt)
    throw new ConflictException(
      "Pulihkan keanggotaan yang dihapus sebelum melanjutkan.",
    );
  return pass;
}

const select = { id: true };
function checkProfile(accounts: number, groups: number, schedules: number) {
  if (accounts)
    throw new ConflictException(
      "Profil masih terhubung ke akun aktif. Nonaktifkan akun atau ubah tautannya di Manajemen pengguna terlebih dahulu.",
    );
  if (groups)
    throw new ConflictException(
      "Profil masih terdaftar di grup latihan. Perbarui anggota atau pelatih di Jadwal & Sesi terlebih dahulu.",
    );
  if (schedules)
    throw new ConflictException(
      "Masih ada sesi terjadwal hari ini atau mendatang. Selesaikan atau sesuaikan jadwal terlebih dahulu.",
    );
}
function scheduled() {
  return { status: "scheduled", lesson: { date: { gte: dayInJakarta() } } };
}

@Controller()
@UseGuards(AdminGuard, OperationsGuard)
export class RemovalController {
  constructor(private db: Db) {}

  @Delete("students/:id")
  removeStudent(@Param("id", ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id=${id} FOR UPDATE`;
      const { removedAt, _count } = await tx.student.findUniqueOrThrow({
        where: { id },
        select: {
          removedAt: true,
          _count: {
            select: {
              accounts: { where: { account: { active: true } } },
              groups: true,
              bookings: { where: scheduled() },
            },
          },
        },
      });
      if (removedAt) return { id };
      checkProfile(_count.accounts, _count.groups, _count.bookings);
      // Passes inherit visibility through their student, never a second timestamp.
      return tx.student.update({
        where: { id },
        data: { removedAt: new Date() },
        select,
      });
    });
  }

  @Put("students/:id/restore")
  restoreStudent(@Param("id", ParseIntPipe) id: number) {
    return this.db.student.update({
      where: { id },
      data: { removedAt: null },
      select,
    });
  }

  @Delete("coaches/:id")
  removeCoach(@Param("id", ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Coach" WHERE id=${id} FOR UPDATE`;
      const { removedAt, _count } = await tx.coach.findUniqueOrThrow({
        where: { id },
        select: {
          removedAt: true,
          _count: {
            select: {
              accounts: { where: { active: true } },
              groups: true,
              reservations: {
                where: { date: { gte: dayInJakarta() }, invoice: { cancelled: "" } },
              },
              lessons: {
                where: {
                  date: { gte: dayInJakarta() },
                  coachAttendance: "scheduled",
                },
              },
            },
          },
        },
      });
      if (removedAt) return { id };
      checkProfile(_count.accounts, _count.groups, _count.lessons);
      if (_count.reservations)
        throw new ConflictException(
          "Pelatih masih memiliki booking layanan hari ini atau mendatang. Periksa Booking terbaru di Katalog Layanan.",
        );
      return tx.coach.update({
        where: { id },
        data: { removedAt: new Date() },
        select,
      });
    });
  }

  @Put("coaches/:id/restore")
  restoreCoach(@Param("id", ParseIntPipe) id: number) {
    return this.db.coach.update({
      where: { id },
      data: { removedAt: null },
      select,
    });
  }

  @Delete("passes/:id")
  removePass(@Param("id", ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      const pass = await lockPass(tx, id);
      if (pass.removedAt) return { id };
      if (
        await tx.booking.findFirst({
          where: { passId: id, ...scheduled() },
          select,
        })
      )
        throw new ConflictException(
          "Keanggotaan masih dipakai untuk sesi hari ini atau mendatang. Selesaikan atau sesuaikan jadwal terlebih dahulu.",
        );
      return tx.pass.update({
        where: { id },
        data: { removedAt: new Date() },
        select,
      });
    });
  }

  @Put("passes/:id/restore")
  restorePass(@Param("id", ParseIntPipe) id: number) {
    return this.db.$transaction(async (tx) => {
      await lockPass(tx, id);
      return tx.pass.update({
        where: { id },
        data: { removedAt: null },
        select,
      });
    });
  }
}
