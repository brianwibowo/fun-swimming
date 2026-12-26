import {
  Controller,
  Body,
  Get,
  Post,
  Param,
  Req,
  ParseIntPipe,
  UseGuards,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { AdminGuard, type AccountRequest } from "./auth";
import { z } from "zod";
import { recordAttendance } from "./attendance";
import { checkSchedule, lockSchedules } from "./scheduling";
import { overlaps } from "../shared/schedule";
import { dayInJakarta } from "../shared/workflow";
import { Db } from "./db";
import {
  lessonView,
  bookingWithEvaluation,
  lessonWithEvaluation,
} from "./club";

type CheckinBooking = {
  status: string;
  confirmBy: Date | null;
  lesson: { date: string; time: string };
};
function checkinOpen(b: CheckinBooking) {
  const now = new Date();
  const preview =
    process.env.NODE_ENV !== "production" &&
    process.env.FSC_DEMO_PREVIEW === "true";
  return (
    b.status === "scheduled" &&
    b.confirmBy &&
    b.confirmBy > now &&
    (preview ||
      new Date(b.lesson.date + "T" + b.lesson.time + ":00+07:00") <= now)
  );
}

@Controller()
@UseGuards(AdminGuard)
export class PortalController {
  constructor(private db: Db) {}
  @Get("portal") async portal(@Req() req: AccountRequest) {
    const { role, id, coachId } = req.account;
    const plans = this.db.plan.findMany({
      where: { enabled: true },
      orderBy: { id: "asc" },
    });
    if (role === "coach")
      return {
        plans: await plans,
        lessons: (
          await this.db.lesson.findMany({
            where: {
              instructor: { id: coachId!, active: true, removedAt: null },
            },
            include: lessonView,
            orderBy: [{ date: "desc" }, { time: "asc" }],
          })
        ).map(lessonWithEvaluation),
      };
    if (role !== "student") throw new ForbiddenException();
    const students = await this.db.student.findMany({
      where: { removedAt: null, accounts: { some: { accountId: id } } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        createdAt: true,
        passes: {
          where: { removedAt: null },
          orderBy: { id: "desc" },
          select: {
            id: true,
            name: true,
            program: true,
            credits: true,
            remaining: true,
            start: true,
            end: true,
            access: true,
          },
        },
        bookings: {
          orderBy: [{ lesson: { date: "desc" } }, { lesson: { time: "asc" } }],
          select: {
            id: true,
            passId: true,
            version: true,
            status: true,
            progress: true,
            evaluation: true,
            reportedAt: true,
            confirmedAt: true,
            confirmBy: true,
            lesson: {
              select: {
                program: true,
                coach: true,
                date: true,
                time: true,
                location: true,
                material: true,
                reportVersion: true,
                groupName: true,
                duration: true,
              },
            },
          },
        },
      },
    });
    return {
      students: students.map((s) => ({
        ...s,
        bookings: s.bookings.map((b) => ({
          ...bookingWithEvaluation(
            b.status === "present" && b.reportedAt
              ? b
              : {
                  ...b,
                  lesson: { ...b.lesson, material: "", reportVersion: 0 },
                  progress: "",
                  evaluation: null,
                  reportedAt: null,
                },
          ),
          canCheckIn:
            !!checkinOpen(b) &&
            !s.bookings.some(
              (other) => other.status === "present" && overlaps(other.lesson, b.lesson),
            ) &&
            s.passes.some(
              (p) =>
                p.id === b.passId &&
                p.access === "active" &&
                p.remaining > 0 &&
                p.start <= dayInJakarta() &&
                (!p.end || p.end >= dayInJakarta()),
            ),
        })),
      })),
      plans: await plans,
    };
  }
  @Post("bookings/:id/check-in") checkIn(
    @Param("id", ParseIntPipe) id: number,
    @Req() req: AccountRequest,
    @Body() body: unknown,
  ) {
    const { version } = z
      .object({ version: z.number().int().nonnegative() })
      .parse(body);
    if (req.account.role !== "student") throw new ForbiddenException();
    const where = {
      id,
      student: {
        removedAt: null,
        accounts: { some: { accountId: req.account.id } },
      },
      pass: { removedAt: null },
    };
    return this.db.$transaction(async (tx) => {
      const origin = await tx.booking.findFirstOrThrow({
        where,
        select: { lessonId: true, passId: true },
      });
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${origin.lessonId} FOR UPDATE`;
      await lockSchedules(tx, [origin.passId]);
      const b = await tx.booking.findFirstOrThrow({
        where,
        include: { lesson: true, pass: true },
      });
      if (b.status === "present") return { ok: true };
      const today = dayInJakarta();
      if (
        b.version !== version ||
        !checkinOpen(b) ||
        b.pass.access !== "active" ||
        b.pass.start > today ||
        (b.pass.end && b.pass.end < today)
      )
        throw new ConflictException(
          "Absensi belum dibuka atau paket tidak aktif.",
        );
      await recordAttendance(tx, b, "present", b.lesson);
      if (!b.confirmedAt)
        await tx.booking.update({
          where: { id },
          data: { confirmedAt: new Date() },
        });
      return { ok: true };
    });
  }
  @Post("bookings/:id/confirm") async confirm(
    @Param("id", ParseIntPipe) id: number,
    @Req() req: AccountRequest,
  ) {
    if (req.account.role === "coach") throw new ForbiddenException();
    return this.db.$transaction(async (tx) => {
      const booking = await tx.booking.findFirstOrThrow({
        where: {
          id,
          ...(req.account.role === "admin"
            ? {}
            : {
                student: { accounts: { some: { accountId: req.account.id } } },
              }),
        },
      });
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${booking.lessonId} FOR UPDATE`;
      await lockSchedules(tx, [booking.passId]);
      const b = await tx.booking.findUniqueOrThrow({
        where: { id, pass: { removedAt: null }, student: { removedAt: null } },
        include: { pass: true, lesson: true },
      });
      if (
        b.status !== "scheduled" ||
        b.pass.access !== "active" ||
        !b.confirmBy ||
        b.confirmBy <= new Date()
      )
        throw new ConflictException(
          "Pertemuan ini sudah tidak bisa dikonfirmasi.",
        );
      await checkSchedule(tx, b.pass, b.lesson, b);
      if (b.confirmedAt) return { ok: true };
      await tx.booking.update({
        where: { id },
        data: { confirmedAt: new Date() },
      });
      return { ok: true };
    });
  }
}
