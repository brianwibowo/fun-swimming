import { ConflictException } from "@nestjs/common";
import { Prisma, type Booking, type Lesson, type Pass } from "@prisma/client";
import { overlaps, reservesCredit } from "../shared/schedule";

// Acquire after the lesson lock, before reading or changing a student's agenda.
// Two sessions can use different passes. Lock all of each student's passes in
// the same order, including when the request touches several group members.
export async function lockSchedules(
  tx: Prisma.TransactionClient,
  passIds: number[],
) {
  if (!passIds.length) return;
  await tx.$queryRaw`
    SELECT id FROM "Pass" WHERE "studentId" IN (
      SELECT "studentId" FROM "Pass" WHERE id IN (${Prisma.join(passIds)})
    ) ORDER BY id FOR UPDATE`;
}

export async function checkSchedule(
  tx: Prisma.TransactionClient,
  pass: Pass,
  lesson: Pick<Lesson, "date" | "time" | "duration" | "program">,
  source?: Booking,
  attending = false,
) {
  const refunded = source?.charged && source.passId === pass.id ? 1 : 0;
  const available = pass.remaining + refunded;
  if (
    !available ||
    pass.access !== "active" ||
    pass.program !== lesson.program ||
    pass.start > lesson.date ||
    (pass.end && pass.end < lesson.date)
  )
    throw new ConflictException(
      "Gunakan paket aktif yang sesuai dan masih memiliki sisa sesi.",
    );

  const others = await tx.booking.findMany({
    where: {
      studentId: pass.studentId,
      ...(source && { id: { not: source.id } }),
      OR: [
        { passId: pass.id, status: "scheduled" },
        {
          lesson: { date: lesson.date },
          status: { in: ["scheduled", "present"] },
        },
      ],
    },
    select: {
      passId: true,
      status: true,
      confirmedAt: true,
      confirmBy: true,
      lesson: { select: { date: true, time: true, duration: true } },
    },
  });
  // An old conflicting pair may already exist. Only one can ever be charged.
  if (
    others.some(
      (b) =>
        (!attending || b.status === "present") && overlaps(b.lesson, lesson),
    )
  )
    throw new ConflictException(
      "Jadwal murid bertabrakan dengan pertemuan lain. Pilih waktu yang berbeda.",
    );

  // A scheduled participant is using their reserved credit. Allow the first
  // check-in on a legacy overbooked pass while still enforcing a positive balance.
  if (attending && source && reservesCredit({ ...source, lesson })) return;
  const reserved = others.filter(
    (b) => b.passId === pass.id && reservesCredit(b),
  );
  if (reserved.length >= available)
    throw new ConflictException(
      "Sisa sesi paket sudah terpakai untuk jadwal lain. Pilih paket lain atau ubah jadwal.",
    );
}
