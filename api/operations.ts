import { recordAttendance } from "./attendance";
import { lockSchedules } from "./scheduling";
import {
  evaluationInput,
  date as localDate,
  endDate,
  studentInput,
} from "../shared/workflow";
import {
  BadRequestException,
  Body,
  ConflictException,
  ForbiddenException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  Req,
} from "@nestjs/common";
import { z } from "zod";
import { dayInJakarta, date, id, label } from "../shared/workflow";
import {
  AdminGuard,
  UserManagementGuard,
  OperationsGuard,
  CoachAction,
  type AccountRequest,
  checkInstructor,
} from "./auth";
import { Db } from "./db";
import { checkCoach, checkPass, checkStudents } from "./removal";

const note = z.string().trim().max(3000);
const coachFields = z.object({
  name: label,
  qualification: note,
  license: note,
  specialties: note,
  active: z.boolean(),
});
export const billFields = z.object({
  amount: z.number().int().min(0).max(2000000000),
  due: date,
});
export function invoiceData(data: z.infer<typeof billFields>) {
  const issued = dayInJakarta();
  if (data.due < issued)
    throw new BadRequestException(
      "Jatuh tempo harus sama atau sesudah tanggal terbit.",
    );
  return { ...data, issued };
}
const paymentFields = z.object({
  amount: z.number().int().positive().max(2000000000),
  date: date.refine((v) => v <= dayInJakarta()),
  method: z.enum(["Transfer", "Tunai", "QRIS", "Lainnya"]),
  reference: note,
  requestKey: z.uuid(),
});
const reportFields = z.object({
  version: z.number().int().nonnegative(),
  material: note,
  notes: note,
  progress: z
    .array(
      z.object({
        bookingId: id,
        attendance: z
          .object({
            version: z.number().int().nonnegative(),
            status: z.enum(["present", "absent", "excused"]),
          })
          .optional(),
        text: note,
        evaluation: evaluationInput.optional(),
      }),
    )
    .max(200),
});

@Controller()
@UseGuards(AdminGuard, OperationsGuard)
export class OperationsController {
  constructor(private db: Db) {}
  @Post("coaches") addCoach(@Body() body: unknown) {
    return this.db.coach.create({ data: coachFields.parse(body) });
  }
  @Put("coaches/:id") updateCoach(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
  ) {
    const data = coachFields.parse(body);
    return this.db.$transaction(async (tx) => {
      const coach = await tx.coach.update({
        where: { id, removedAt: null },
        data,
      });
      // Assignment also locks this coach, so a new class cannot slip past this check.
      if (!data.active) {
        const upcoming = await tx.lesson.findMany({
          where: { coachId: id, date: { gte: dayInJakarta() } },
          select: { date: true, time: true, duration: true },
          orderBy: [{ date: "asc" }, { time: "asc" }],
        });
        const now = Date.now();
        const next = upcoming.find((l) =>
          Date.parse(l.date + "T" + l.time + ":00+07:00") + l.duration * 60000 > now,
        );
        if (next)
          throw new ConflictException(
            "Pelatih masih bertugas pada " + next.date + " pukul " + next.time +
              " WIB. Selesaikan sesi atau alihkan penugasan di Jadwal & Sesi sebelum menonaktifkan pelatih.",
          );
      }
      await tx.lesson.updateMany({
        where: { coachId: id, reportVersion: 0 },
        data: { coach: coach.name },
      });
      return coach;
    });
  }
  @UseGuards(UserManagementGuard) @Put("settings") settings(
    @Body() body: unknown,
  ) {
    const data = z
      .object({
        name: label,
        location: label,
        reminderDays: z.number().int().min(0).max(90),
        color: z.string().regex(/^#[a-f\d]{6}$/i),
      })
      .parse(body);
    return this.db.clubSettings.update({ where: { id: 1 }, data });
  }
  @CoachAction()
  @Get("bookings/:id/progress-history")
  async history(
    @Req() req: AccountRequest,
    @Param("id", ParseIntPipe) id: number,
  ) {
    const { lesson, studentId, status } =
      await this.db.booking.findUniqueOrThrow({
        where: { id },
        select: {
          studentId: true,
          status: true,
          lesson: {
            select: {
              date: true,
              time: true,
              instructor: { select: { id: true, active: true } },
            },
          },
        },
      });
    checkInstructor(req, lesson.instructor);
    if (req.account.role === "coach" && ["moved", "cancelled"].includes(status))
      throw new ForbiddenException(
        "Murid sudah tidak terdaftar pada sesi ini.",
      );
    const history = await this.db.booking.findMany({
      where: {
        studentId,
        status: "present",
        reportedAt: { not: null },
        lesson: {
          OR: [
            { date: { lt: lesson.date } },
            { date: lesson.date, time: { lt: lesson.time } },
          ],
        },
      },
      select: {
        id: true,
        progress: true,
        evaluation: { select: { exercise: true } },
        lesson: { select: { date: true, coach: true, material: true } },
      },
      orderBy: [
        { lesson: { date: "desc" } },
        { lesson: { time: "desc" } },
        { id: "desc" },
      ],
    });
    return history.map((b) => ({
      id: b.id,
      date: b.lesson.date,
      coach: b.lesson.coach,
      exercise: b.evaluation?.exercise || b.lesson.material,
      result: b.progress,
    }));
  }

  @CoachAction() @Put("lessons/:id/report") report(
    @Req() req: AccountRequest,
    @Param("id", ParseIntPipe) lessonId: number,
    @Body() body: unknown,
  ) {
    const data = reportFields.parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${lessonId} FOR UPDATE`;
      const l = await tx.lesson.findUniqueOrThrow({
        where: { id: lessonId },
        include: {
          bookings: true,
          instructor: { select: { id: true, active: true } },
        },
      });
      checkInstructor(req, l.instructor);
      if (new Date(l.date + "T" + l.time + ":00+07:00").getTime() > Date.now())
        throw new ConflictException("Latihan belum dimulai.");
      if (data.version !== l.reportVersion)
        throw new ConflictException(
          "Laporan telah berubah. Tutup dan muat ulang data.",
        );
      const entries = new Map(data.progress.map((e) => [e.bookingId, e]));
      if (
        entries.size !== data.progress.length ||
        data.progress.some((e) => !l.bookings.some((b) => b.id === e.bookingId))
      )
        throw new BadRequestException("Periksa daftar peserta pertemuan.");
      await lockSchedules(tx, l.bookings
        .filter((b) => entries.get(b.id)?.attendance)
        .map((b) => b.passId));
      for (const b of l.bookings.sort((a, b) => a.passId - b.passId)) {
        const e = entries.get(b.id);
        if (!e) continue;
        if (e.attendance) {
          if (
            b.version !== e.attendance.version ||
            ["moved", "cancelled"].includes(b.status)
          )
            throw new ConflictException(
              "Absensi telah berubah. Muat ulang pertemuan.",
            );
          await recordAttendance(tx, b, e.attendance.status, l);
        }
        const present = (e.attendance?.status ?? b.status) === "present";
        if (!present && (e.text || e.evaluation))
          throw new BadRequestException(
            "Evaluasi hanya dapat diisi untuk murid yang hadir.",
          );
        // Older reports used one exercise (material) for the whole session.
        const exercise = e.evaluation?.exercise ?? data.material;
        const publish = present && !!e.text && !!exercise;
        if (present && !publish && (e.text || e.evaluation || !e.attendance))
          throw new BadRequestException("Lengkapi Exercise dan Result.");
        if (present && !publish) continue;
        if (e.evaluation) {
          const scores = {
            exercise: null,
            next: null,
            breathing: null,
            floating: null,
            movement: null,
            ...e.evaluation,
          };
          await tx.swimEvaluation.upsert({
            where: { bookingId: b.id },
            create: { bookingId: b.id, ...scores },
            update: scores,
          });
        } else if (e.attendance && e.attendance.status !== "present") {
          await tx.swimEvaluation.deleteMany({ where: { bookingId: b.id } });
        }
        await tx.booking.update({
          where: { id: e.bookingId },
          data: {
            progress: e.text,
            reportedAt: publish ? new Date() : null,
            createdBy: publish ? (b.createdBy ?? req.account.id) : null,
          },
        });
      }
      return tx.lesson.update({
        where: { id: lessonId },
        data: {
          material: data.material,
          notes: data.notes,
          reportVersion: { increment: 1 },
        },
      });
    });
  }
  @Put("settings/reminders") reminders(@Body() body: unknown) {
    const data = z
      .object({
        reminderDays: z.number().int().min(1).max(90),
        reminderChannel: z.enum(["dashboard", "email", "whatsapp"]).optional(),
      })
      .parse(body);
    return this.db.clubSettings.update({ where: { id: 1 }, data });
  }
  @Post("service-bookings") reserve(@Body() body: unknown) {
    const v = z
      .object({
        requestKey: z.uuid(),
        planId: id,
        studentId: id.optional(),
        name: label,
        guardian: note,
        phone: studentInput.shape.phone,
        date: localDate,
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        coachId: id.optional(),
        location: label,
        notes: note,
        amount: billFields.shape.amount,
      })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${v.requestKey}))::text`;
      const prior = await tx.invoice.findUnique({
        where: { requestKey: v.requestKey },
      });
      if (prior) return { id: prior.id };
      const plan = await tx.plan.findUniqueOrThrow({
        where: { id: v.planId, enabled: true },
      });
      const coach = v.coachId ? await checkCoach(tx, v.coachId) : null;
      if (coach && !coach.active)
        throw new ConflictException("Pelatih sudah nonaktif.");
      if (v.studentId) await checkStudents(tx, [v.studentId]);
      const student = v.studentId
        ? await tx.student.findUniqueOrThrow({
            where: { id: v.studentId },
            select: { id: true, name: true },
          })
        : null;
      const reservation = {
        name: student?.name ?? v.name,
        guardian: v.guardian,
        phone: v.phone,
        date: v.date,
        time: v.time,
        location: v.location,
        notes: v.notes,
        coach: coach?.name ?? "",
        plan: plan.name,
        program: plan.program,
        credits: plan.credits,
        days: plan.days,
        price: plan.price,
      };
      const pass = student
        ? await tx.pass.create({
            data: {
              studentId: student.id,
              name: plan.name,
              program: plan.program,
              price: plan.price,
              credits: plan.credits,
              remaining: plan.credits,
              start: v.date,
              end: endDate(v.date, plan.days),
            },
          })
        : null;
      const today = dayInJakarta();
      return tx.invoice.create({
        data: {
          requestKey: v.requestKey,
          pass: pass ? { connect: { id: pass.id } } : undefined,
          reservation: {
            create: { ...reservation, planId: plan.id, coachId: v.coachId },
          },
          amount: v.amount,
          issued: today,
          due: v.date > today ? v.date : today,
        },
        select: { id: true },
      });
    });
  }
  @Post("invoices/:id/enroll") enroll(
    @Param("id", ParseIntPipe) invoiceId: number,
    @Body() body: unknown,
  ) {
    const { studentId } = z.object({ studentId: id }).parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id=${invoiceId} FOR UPDATE`;
      const i = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { reservation: true },
      });
      if (i.cancelled || !i.reservation)
        throw new ConflictException("Booking tidak tersedia.");
      if (i.passId) {
        const pass = await tx.pass.findUniqueOrThrow({
          where: { id: i.passId },
        });
        if (pass.studentId !== studentId)
          throw new ConflictException("Booking sudah terhubung ke murid lain.");
        return { id: pass.id };
      }
      const r = i.reservation;
      await checkStudents(tx, [studentId]);
      const pass = await tx.pass.create({
        data: {
          studentId,
          name: r.plan,
          program: r.program,
          price: r.price,
          credits: r.credits,
          remaining: r.credits,
          start: r.date,
          end: endDate(r.date, r.days),
        },
      });
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { passId: pass.id },
      });
      return { id: pass.id };
    });
  }
  @Post("invoices") invoice(@Body() body: unknown) {
    const { passId, ...bill } = billFields.extend({ passId: id }).parse(body);
    return this.db.$transaction(async (tx) => {
      await checkPass(tx, passId);
      return tx.invoice.create({ data: { passId, ...invoiceData(bill) } });
    });
  }
  @Put("invoices/:id/cancel") cancel(
    @Param("id", ParseIntPipe) invoiceId: number,
    @Body() body: unknown,
  ) {
    const { reason } = z.object({ reason: note.min(1) }).parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id=${invoiceId} FOR UPDATE`;
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { payments: true },
      });
      if (invoice.payments.some((p) => !p.voidReason))
        throw new ConflictException(
          "Koreksi penerimaan aktif sebelum membatalkan invoice.",
        );
      return tx.invoice.update({
        where: { id: invoiceId },
        data: { cancelled: invoice.cancelled || reason },
      });
    });
  }
  @Post("invoices/:id/payments") pay(
    @Param("id", ParseIntPipe) invoiceId: number,
    @Body() body: unknown,
  ) {
    const data = paymentFields.parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id=${invoiceId} FOR UPDATE`;
      const invoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
        include: { payments: true },
      });
      const existing = invoice.payments.find(
        (p) => p.requestKey === data.requestKey,
      );
      if (existing) {
        if (
          existing.amount !== data.amount ||
          existing.date !== data.date ||
          existing.method !== data.method ||
          existing.reference !== data.reference
        )
          throw new ConflictException("Identitas pembayaran sudah digunakan.");
        return existing;
      }
      const paid = invoice.payments.reduce(
        (sum, p) => sum + (p.voidReason ? 0 : p.amount),
        0,
      );
      if (invoice.cancelled || data.amount > invoice.amount - paid)
        throw new ConflictException(
          "Nominal melebihi sisa tagihan atau invoice dibatalkan.",
        );
      return tx.payment.create({ data: { ...data, invoiceId } });
    });
  }
  @Put("payments/:id/void") voidPayment(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
  ) {
    const { reason } = z.object({ reason: note.min(1) }).parse(body);
    return this.db.$transaction(async (tx) => {
      const payment = await tx.payment.findUniqueOrThrow({ where: { id } });
      await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id=${payment.invoiceId} FOR UPDATE`;
      await tx.payment.updateMany({
        where: { id, voidReason: "" },
        data: { voidReason: reason },
      });
      return { ok: true };
    });
  }
}
