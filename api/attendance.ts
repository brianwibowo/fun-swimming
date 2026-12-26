import { ConflictException } from "@nestjs/common";
import type { Booking, Lesson, Prisma } from "@prisma/client";
import { consumesCredit, dayInJakarta, type Status } from "../shared/workflow";
import { checkPass } from "./removal";
import { checkSchedule, lockSchedules } from "./scheduling";

// Callers hold the lesson lock and validate who may make this transition.
export async function recordAttendance(
  tx: Prisma.TransactionClient,
  booking: Booking,
  status: Status,
  lockedLesson?: Lesson,
) {
  if (booking.status === status) return;
  const charged = consumesCredit(status);
  const delta = Number(booking.charged) - Number(charged);
  if (!lockedLesson) await lockSchedules(tx, [booking.passId]);
  const current = await checkPass(tx, booking.passId);
  if (charged || status === "scheduled") {
    const lesson =
      lockedLesson ??
      (await tx.lesson.findUniqueOrThrow({
        where: { id: booking.lessonId },
      }));
    await checkSchedule(tx, current, lesson, booking, charged);
  }
  if (status === "absent")
    await tx.pass.updateMany({
      where: { id: booking.passId, access: "active" },
      data: { access: "expired", blockedOn: dayInJakarta() },
    });
  if (delta) {
    const updated = await tx.pass.updateMany({
      where: {
        id: booking.passId,
        ...(delta < 0 ? { access: "active", remaining: { gt: 0 } } : {}),
      },
      data: { remaining: { increment: delta } },
    });
    if (!updated.count)
      throw new ConflictException(
        "Paket harus aktif dan memiliki sisa sesi untuk mencatat hadir.",
      );
  }
  const pass = await tx.pass.findUniqueOrThrow({
    where: { id: booking.passId },
  });
  await tx.booking.update({
    where: { id: booking.id },
    data: {
      status: status,
      charged,
      version: { increment: 1 },
      changes: {
        create: {
          before: booking.status,
          after: status,
          delta,
          balance: pass.remaining,
        },
      },
    },
  });
}
