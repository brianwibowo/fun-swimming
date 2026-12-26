import { recordAttendance } from "./attendance";
import {
  BadRequestException,
  Body,
  ConflictException,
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
import { Prisma } from "@prisma/client";
import { confirmationDeadline, PassAccess } from "./pass-access";
import { Db } from "./db";
import { assignment, resolveCoach } from "./groups";
import { checkPass, checkStudents } from "./removal";
import { checkSchedule, lockSchedules } from "./scheduling";
import { overlaps } from "../shared/schedule";
import { billFields, invoiceData } from "./operations";
import {
  AdminGuard,
  OperationsGuard,
  type AccountRequest,
  CoachAction,
  checkInstructor,
} from "./auth";
import {
  consumesCredit,
  dayInJakarta,
  date,
  endDate,
  id,
  label,
  planInput,
  statusSchema,
  studentInput,
} from "../shared/workflow";

const passInput = z.object({
  studentId: id,
  planId: id,
  start: date,
  bill: billFields.optional(),
  requestKey: z.uuid().optional(),
});
const lessonInput = z.object({
  planId: id,
  ...assignment,
  coach: z.string().trim().max(180).optional(),
  groupId: id.nullable().optional(),
  groupVersion: z.number().int().nonnegative().optional(),
  memberPassIds: z.array(id).max(200).default([]),
  singlePassId: id.optional(),
  location: label.optional(),
  duration: z.number().int().min(1).max(720).optional(),
  groupName: z.string().trim().max(180).optional(),
  date,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});
const bookingInput = z.object({ passId: id });
const importInfoView = {
  select: {
    program: true,
    groupName: true,
    trainingDay: true,
    coach: true,
    membership: true,
  },
};
const attendanceInput = z.object({
  coachStatus: z.enum(["scheduled", "present", "excused", "absent"]).optional(),
  previousCoachStatus: z.string().optional(),
  entries: z
    .array(
      z.object({
        bookingId: id,
        version: z.number().int().nonnegative(),
        status: statusSchema,
      }),
    )
    .max(200),
});
export const lessonView = {
  bookings: {
    orderBy: { id: "asc" },
    include: {
      _count: { select: { changes: true } },
      evaluation: true,
      student: {
        select: {
          name: true,
          birthPlace: true,
          birthDate: true,
          gender: true,
          guardian: true,
          removedAt: true,
        },
      },
      pass: { select: { name: true, remaining: true, access: true, removedAt: true } },
      replacement: { select: { lessonId: true } },
    },
  },
} satisfies Prisma.LessonInclude;

export function bookingWithEvaluation<
  T extends { evaluation: import("@prisma/client").SwimEvaluation | null },
>(b: T) {
  const { bookingId, ...fields } = b.evaluation ?? {};
  return {
    ...b,
    evaluation: Object.fromEntries(
      Object.entries(fields).filter(([, v]) => v !== null),
    ),
  };
}
export function lessonWithEvaluation<
  T extends {
    bookings: { evaluation: import("@prisma/client").SwimEvaluation | null }[];
  },
>(l: T) {
  return { ...l, bookings: l.bookings.map(bookingWithEvaluation) };
}

async function eligiblePass(
  tx: Prisma.TransactionClient,
  passId: number,
  lesson: { program: string; date: string },
) {
  const pass = await checkPass(tx, passId);
  if (pass.access !== "active")
    throw new ConflictException(
      "Aktifkan kembali paket sebelum menambah jadwal.",
    );
  if (
    pass.program !== lesson.program ||
    pass.start > lesson.date ||
    (pass.end && pass.end < lesson.date)
  )
    throw new BadRequestException(
      "Paket tidak sesuai dengan program atau tanggal pertemuan.",
    );
  if (!pass.remaining) throw new ConflictException("Sesi paket sudah habis.");
  return pass;
}

@Controller()
@UseGuards(AdminGuard, OperationsGuard)
export class ClubController {
  constructor(
    private db: Db,
    private access: PassAccess,
  ) {}
  @Put("passes/:id/access") changeAccess(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
  ) {
    const { access, end } = z
      .object({ access: z.enum(["active", "frozen"]), end: date.optional() })
      .parse(body);
    return this.access.change(id, access, end);
  }

  @Get("desk")
  async desk() {
    const [
      students,
      plans,
      passes,
      lessons,
      activities,
      coaches,
      settings,
      invoices,
      swimGroups,
      payrolls,
    ] = await this.db.$transaction([
      this.db.student.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          name: true,
          kind: true,
          guardian: true,
          createdAt: true,
          removedAt: true,
          contact: { select: { phone: true } },
          importInfo: importInfoView,
        },
      }),
      this.db.plan.findMany({ orderBy: { id: "asc" } }),
      this.db.pass.findMany({ orderBy: { id: "desc" } }),
      this.db.lesson.findMany({
        orderBy: [{ date: "desc" }, { time: "asc" }],
        include: lessonView,
      }),
      this.db.change.findMany({
        take: 4,
        orderBy: [{ at: "desc" }, { id: "desc" }],
        select: {
          id: true,
          at: true,
          after: true,
          booking: {
            select: {
              student: { select: { name: true } },
              lesson: { select: { program: true } },
            },
          },
        },
      }),
      this.db.coach.findMany({ orderBy: { name: "asc" } }),
      this.db.clubSettings.findUniqueOrThrow({ where: { id: 1 } }),
      this.db.invoice.findMany({
        orderBy: { id: "desc" },
        include: { reservation: true, payments: { orderBy: { id: "desc" } } },
      }),
      this.db.swimGroup.findMany({
        orderBy: [{ name: "asc" }, { id: "asc" }],
        include: { members: { select: { studentId: true } } },
      }),
      this.db.payroll.findMany({
        orderBy: { id: "desc" },
        include: { expense: true },
      }),
    ]);
    const removedStudents = students.filter((s) => s.removedAt);
    const removedIds = new Set(removedStudents.map((s) => s.id));
    const hiddenPass = (p: (typeof passes)[number]) =>
      p.removedAt !== null || removedIds.has(p.studentId);
    return {
      swimGroups,
      payrolls,
      demoPreview:
        process.env.NODE_ENV !== "production" &&
        process.env.FSC_DEMO_PREVIEW === "true",
      students: students.filter((s) => !s.removedAt),
      plans,
      passes: passes.filter((p) => !hiddenPass(p)),
      lessons: lessons.map(lessonWithEvaluation),
      activities,
      coaches: coaches.filter((c) => !c.removedAt),
      removed: {
        students: removedStudents,
        coaches: coaches.filter((c) => c.removedAt),
        passes: passes.filter(hiddenPass),
      },
      settings,
      invoices,
    };
  }
  @Post("students")
  addStudent(@Body() body: unknown) {
    return this.saveStudent(body);
  }
  @Put("students/:id")
  editStudent(@Param("id", ParseIntPipe) id: number, @Body() body: unknown) {
    return this.saveStudent(body, id);
  }
  private saveStudent(body: unknown, id?: number) {
    const { phone, ...fields } = studentInput.parse(body);
    return this.db.$transaction(async (tx) => {
      // Keep the same Student → Contact lock order as bulk import.
      await tx.$executeRaw`LOCK TABLE "Student" IN ROW EXCLUSIVE MODE`;
      const contact = await tx.contact.upsert({
        where: { phone },
        update: { phone },
        create: { phone },
      });
      const data = {
        ...fields,
        guardian: fields.kind === "child" ? fields.guardian : null,
        address: fields.kind === "child" ? fields.address : null,
        contactId: contact.id,
      };
      return id
        ? tx.student.update({
            where: { id, removedAt: null },
            data,
            select: { id: true },
          })
        : tx.student.create({ data, select: { id: true } });
    });
  }
  @Get("students/:id")
  student(@Param("id", ParseIntPipe) studentId: number) {
    return this.db.student.findUniqueOrThrow({
      where: { id: studentId },
      include: {
        contact: true,
        importInfo: importInfoView,
        accounts: {
          select: {
            account: { select: { id: true, email: true, active: true } },
          },
          orderBy: { accountId: "asc" },
        },
        passes: {
          where: { removedAt: null, student: { removedAt: null } },
          orderBy: { id: "desc" },
        },
        bookings: {
          orderBy: { id: "desc" },
          include: {
            lesson: true,
            pass: { select: { name: true } },
            changes: { orderBy: { id: "desc" } },
          },
        },
      },
    });
  }
  @Post("plans") addPlan(@Body() body: unknown) {
    return this.db.plan.create({ data: planInput.parse(body) });
  }
  @Put("plans/:id")
  updatePlan(@Param("id", ParseIntPipe) planId: number, @Body() body: unknown) {
    // Program is the stable link between issued passes and lessons.
    const fields = planInput.omit({ program: true }).parse(body);
    return this.db.plan.update({ where: { id: planId }, data: fields });
  }
  @Post("passes")
  async issuePass(@Body() body: unknown) {
    const data = passInput.parse(body);
    const plan = await this.db.plan.findUniqueOrThrow({
      where: { id: data.planId },
    });
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Student" WHERE id=${data.studentId} FOR UPDATE`;
      await checkStudents(tx, [data.studentId]);
      if (data.requestKey) {
        const existing = await tx.pass.findUnique({
          where: { requestKey: data.requestKey },
        });
        if (existing) {
          if (existing.studentId !== data.studentId)
            throw new ConflictException();
          return existing;
        }
      }
      if (!plan.enabled) throw new ConflictException("Paket sudah diarsipkan.");
      return tx.pass.create({
        data: {
          studentId: data.studentId,
          program: plan.program,
          name: plan.name,
          price: plan.price,
          credits: plan.credits,
          remaining: plan.credits,
          start: data.start,
          end: endDate(data.start, plan.days),
          requestKey: data.requestKey,
          ...(data.bill
            ? { invoices: { create: invoiceData(data.bill) } }
            : {}),
        },
      });
    });
  }
  @Post("lessons") addLesson(@Body() body: unknown) {
    return this.saveLesson(body);
  }
  @Put("lessons/:id") editLesson(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
  ) {
    return this.saveLesson(body, id);
  }
  private saveLesson(body: unknown, lessonId?: number) {
    const data = lessonInput.extend({ planId: id.optional() }).parse(body);
    if (
      (lessonId && (data.singlePassId || data.memberPassIds.length)) ||
      (data.singlePassId && data.memberPassIds.length)
    )
      throw new BadRequestException("Periksa kembali peserta pertemuan.");
    return this.db.$transaction(async (tx) => {
      if (lessonId)
        await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${lessonId} FOR UPDATE`;
      const old = lessonId
        ? await tx.lesson.findUniqueOrThrow({
            where: { id: lessonId },
            include: {
              bookings: { include: { pass: true, _count: { select: { changes: true } } } },
            },
          })
        : null;
      if (
        old &&
        (old.reportVersion ||
          old.coachAttendance !== "scheduled" ||
          // A pass reassignment also bumps the version, but is not attendance.
          old.bookings.some((b) => b.status !== "scheduled" || b._count.changes > 0))
      )
        throw new ConflictException(
          "Pertemuan sudah memiliki riwayat absensi atau laporan.",
        );
      const plan = data.planId
        ? await tx.plan.findUniqueOrThrow({ where: { id: data.planId } })
        : null;
      if (!old && !plan?.enabled)
        throw new BadRequestException("Pilih paket aktif.");
      const program = old?.program ?? plan!.program;
      const capacity = old?.capacity ?? plan!.capacity;
      if (
        old?.bookings.some(
          (b) =>
            b.pass.start > data.date || (b.pass.end && b.pass.end < data.date),
        )
      )
        throw new ConflictException(
          "Tanggal di luar masa aktif paket peserta.",
        );
      const groupId =
        data.groupId === undefined && !data.groupName
          ? old?.groupId
          : data.groupId;
      if (groupId)
        await tx.$queryRaw`SELECT id FROM "SwimGroup" WHERE id=${groupId} FOR UPDATE`;
      const group = groupId
        ? await tx.swimGroup.findUniqueOrThrow({
            where: { id: groupId },
            include: { members: { select: { studentId: true } } },
          })
        : null;
      if (
        group &&
        (group.program !== program ||
          (data.groupVersion !== undefined &&
            data.groupVersion !== group.version))
      )
        throw new ConflictException(
          "Periksa kembali grup dan kategori latihan.",
        );
      const overrideCoach =
        data.coachId !== undefined ||
        data.manualCoach !== undefined ||
        data.coach !== undefined;
      const defaults = old && old.groupId === (group?.id ?? null) ? old : group;
      const selected = await resolveCoach(
        tx,
        overrideCoach || !defaults
          ? data
          : {
              coachId: defaults.coachId,
              manualCoach:
                "manualCoach" in defaults
                  ? (defaults.manualCoach ?? "")
                  : !defaults.coachId && defaults.coach !== "Belum ditentukan"
                    ? defaults.coach
                    : "",
            },
      );
      const duration = data.duration ?? old?.duration ?? plan?.duration ?? 60;
      const from = Number(data.time.slice(0, 2)) * 60 + Number(data.time.slice(3));
      if (from + duration > 1440)
        throw new BadRequestException("Pertemuan melewati pergantian hari.");
      const peers = !selected.coachId
        ? []
        : await tx.lesson.findMany({
            where: {
              date: data.date,
              coachId: selected.coachId,
              ...(lessonId ? { id: { not: lessonId } } : {}),
            },
          });
      if (peers.some((l) => overlaps(l, { date: data.date, time: data.time, duration })))
        throw new ConflictException(
          "Jadwal pelatih bertabrakan dengan pertemuan lain.",
        );
      const location =
        data.location ??
        defaults?.location ??
        old?.location ??
        (await tx.clubSettings.findUniqueOrThrow({ where: { id: 1 } }))
          .location;
      const groupName = group?.name ?? data.groupName ?? old?.groupName ?? "";
      let linkedGroup = group?.id ?? null;
      if (groupName && !linkedGroup) {
        const existing = await tx.swimGroup.upsert({
          where: { program_name: { program, name: groupName } },
          create: {
            program,
            name: groupName,
            location,
            coachId: selected.coachId,
            manualCoach: selected.manualCoach,
          },
          update: {},
        });
        linkedGroup = existing.id;
      }
      const values = {
        coach: selected.name ?? selected.manualCoach ?? "Belum ditentukan",
        coachId: selected.coachId,
        groupId: linkedGroup,
        program,
        capacity,
        duration,
        location,
        date: data.date,
        time: data.time,
        groupName,
      };
      if (
        old &&
        (old.date !== values.date ||
          old.time !== values.time ||
          old.duration !== values.duration ||
          old.location !== values.location)
      ) {
        // A previously unrecorded lesson can move from the past to a new date.
        // Do not put a removed student or membership back on the agenda.
        const roster = old.bookings.filter((b) => b.status === "scheduled");
        const deadline = confirmationDeadline(values);
        if (roster.length && confirmationDeadline(old) && !deadline)
          throw new ConflictException("Tidak dapat memindahkan peserta ke jadwal yang sudah selesai.");
        await lockSchedules(tx, roster.map((b) => b.passId));
        for (const b of roster) {
          const pass = await checkPass(tx, b.passId);
          await checkSchedule(tx, pass, values, b);
        }
        await tx.reminder.updateMany({
          where: {
            kind: "schedule",
            booking: { lessonId: old.id, status: "scheduled" },
          },
          data: { readAt: null, sentAt: new Date() },
        });
        await tx.booking.updateMany({
          where: { lessonId: old.id, status: "scheduled" },
          data: { confirmedAt: null, confirmBy: deadline },
        });
      }
      if (old) return tx.lesson.update({ where: { id: old.id }, data: values });
      const lesson = await tx.lesson.create({ data: values });
      const ids = data.singlePassId ? [data.singlePassId] : data.memberPassIds;
      if (ids.length) {
        if ((!group && !data.singlePassId) || ids.length > capacity)
          throw new BadRequestException("Periksa kapasitas atau pilihan grup.");
        const deadline = confirmationDeadline(lesson);
        if (data.singlePassId && !deadline)
          throw new ConflictException("Pilih pertemuan yang belum selesai.");
        const members = new Set(group?.members.map((m) => m.studentId));
        await lockSchedules(tx, ids);
        const bookings = [];
        for (const passId of ids) {
          const pass = await eligiblePass(tx, passId, lesson);
          if (!data.singlePassId && !members.delete(pass.studentId))
            throw new BadRequestException(
              "Pilih satu paket untuk setiap anggota grup.",
            );
          await checkSchedule(tx, pass, lesson);
          bookings.push({
            passId,
            lessonId: lesson.id,
            studentId: pass.studentId,
            confirmBy: deadline,
          });
        }
        await tx.booking.createMany({ data: bookings });
      }
      return lesson;
    });
  }
  @Post("lessons/:id/bookings")
  book(@Param("id", ParseIntPipe) lessonId: number, @Body() body: unknown) {
    const { passId } = bookingInput.parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} FOR UPDATE`;
      const lesson = await tx.lesson.findUniqueOrThrow({
        where: { id: lessonId },
        include: {
          _count: {
            select: {
              bookings: {
                where: { status: { notIn: ["moved", "cancelled"] } },
              },
            },
          },
        },
      });
      await lockSchedules(tx, [passId]);
      const pass = await eligiblePass(tx, passId, lesson);
      if (lesson._count.bookings >= lesson.capacity)
        throw new ConflictException("Kelas sudah penuh.");
      await checkSchedule(tx, pass, lesson);
      return tx.booking.create({
        data: {
          lessonId,
          passId,
          studentId: pass.studentId,
          confirmBy: confirmationDeadline(lesson),
        },
      });
    });
  }
  @Put("bookings/:id/pass")
  changeBookingPass(@Param("id", ParseIntPipe) bookingId: number, @Body() body: unknown) {
    const { passId, version } = bookingInput
      .extend({ version: z.number().int().nonnegative() })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      const { lessonId } = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { lessonId: true },
      });
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${lessonId} FOR UPDATE`;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { lesson: true },
      });
      if (booking.status !== "scheduled" || booking.charged)
        throw new ConflictException("Hanya paket sesi terjadwal yang dapat diganti.");
      if (booking.passId === passId) return booking;
      if (booking.version !== version)
        throw new ConflictException("Jadwal atau paket telah berubah. Muat ulang sesi.");
      await lockSchedules(tx, [booking.passId, passId]);
      const pass = await eligiblePass(tx, passId, booking.lesson);
      if (pass.studentId !== booking.studentId)
        throw new BadRequestException("Paket bukan milik murid ini.");
      await checkSchedule(tx, pass, booking.lesson, booking);
      return tx.booking.update({
        where: { id: bookingId },
        data: { passId, version: { increment: 1 } },
      });
    });
  }
  @Post("bookings/:id/move")
  move(@Param("id", ParseIntPipe) bookingId: number, @Body() body: unknown) {
    const { targetId, version } = z
      .object({ targetId: id, version: z.number().int().nonnegative() })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      const original = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
      });
      if (original.lessonId === targetId)
        throw new BadRequestException("Pilih pertemuan yang berbeda.");
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id IN (${original.lessonId},${targetId}) ORDER BY id FOR UPDATE`;
      const source = await tx.booking.findUniqueOrThrow({
        where: { id: bookingId },
        include: { replacement: true },
      });
      if (source.replacement?.lessonId === targetId) return source.replacement;
      if (source.replacement || source.version !== version)
        throw new ConflictException(
          "Jadwal atau status peserta telah berubah.",
        );
      const target = await tx.lesson.findUniqueOrThrow({
        where: { id: targetId },
        include: { bookings: true },
      });
      const deadline = confirmationDeadline(target);
      if (!deadline) throw new ConflictException("Pertemuan pengganti sudah selesai.");
      await lockSchedules(tx, [source.passId]);
      const pass = await checkPass(tx, source.passId);
      await checkSchedule(tx, pass, target, source);
      if (
        target.bookings.some((b) => b.studentId === source.studentId) ||
        target.bookings.filter(
          (b) => !["moved", "cancelled"].includes(b.status),
        ).length >= target.capacity
      )
        throw new ConflictException(
          "Peserta sudah terdaftar atau kelas tujuan penuh.",
        );
      const delta = Number(source.charged);
      if (delta)
        await tx.pass.update({
          where: { id: pass.id },
          data: { remaining: { increment: delta } },
        });
      await tx.booking.update({
        where: { id: source.id },
        data: {
          status: "moved",
          charged: false,
          version: { increment: 1 },
          changes: {
            create: {
              before: source.status,
              after: "moved",
              delta,
              balance: pass.remaining + delta,
            },
          },
        },
      });
      return tx.booking.create({
        data: {
          lessonId: targetId,
          studentId: source.studentId,
          passId: pass.id,
          replacesId: source.id,
          confirmBy: deadline,
        },
      });
    });
  }
  @CoachAction()
  @Put("lessons/:id/attendance")
  attendance(
    @Req() req: AccountRequest,
    @Param("id", ParseIntPipe) lessonId: number,
    @Body() body: unknown,
  ) {
    const { entries, coachStatus, previousCoachStatus } =
      attendanceInput.parse(body);
    if (new Set(entries.map((e) => e.bookingId)).size !== entries.length)
      throw new BadRequestException("Peserta tercatat ganda.");
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} FOR UPDATE`;
      const lesson = await tx.lesson.findUniqueOrThrow({
        where: { id: lessonId },
        include: {
          instructor: { select: { id: true, active: true } },
          bookings: { include: { replacement: { select: { id: true } } } },
        },
      });
      checkInstructor(req, lesson.instructor);
      if (coachStatus && coachStatus !== lesson.coachAttendance) {
        if (!lesson.coachId)
          throw new BadRequestException(
            "Pilih pelatih terdaftar sebelum mencatat kehadiran pelatih.",
          );
        if (previousCoachStatus !== lesson.coachAttendance)
          throw new ConflictException("Absensi pelatih telah berubah.");
        if (
          ["present", "absent"].includes(coachStatus) &&
          new Date(lesson.date + "T" + lesson.time + ":00+07:00").getTime() >
            Date.now()
        )
          throw new BadRequestException("Latihan belum dimulai.");
        await tx.lesson.update({
          where: { id: lessonId },
          data: { coachAttendance: coachStatus },
        });
      }
      const changes = entries
        .map((entry) => {
          const booking = lesson.bookings.find((b) => b.id === entry.bookingId);
          if (
            booking?.status === "moved" &&
            booking.status !== entry.status &&
            booking.replacement
          )
            throw new ConflictException(
              "Peserta sudah dipindahkan. Catat kehadiran di pertemuan pengganti.",
            );
          if (!booking)
            throw new BadRequestException(
              "Peserta tidak terdaftar pada pertemuan ini.",
            );
          if (
            booking.status !== entry.status &&
            booking.version !== entry.version
          )
            throw new ConflictException(
              "Absensi sudah berubah. Muat ulang sebelum mengoreksi.",
            );
          return { entry, booking };
        })
        .filter(({ entry, booking }) => entry.status !== booking.status)
        .sort((a, b) => a.booking.passId - b.booking.passId);
      const nextStatuses = new Map(
        changes.map(({ entry }) => [entry.bookingId, entry.status]),
      );
      const occupied = lesson.bookings.filter(
        (b) =>
          !["moved", "cancelled"].includes(nextStatuses.get(b.id) ?? b.status),
      ).length;
      if (occupied > lesson.capacity)
        throw new ConflictException("Koreksi melebihi kapasitas kelas.");
      await lockSchedules(tx, changes.map(({ booking }) => booking.passId));
      for (const { entry, booking } of changes) {
        const charged = consumesCredit(entry.status);
        if (
          (charged || entry.status === "absent") &&
          new Date(lesson.date + "T" + lesson.time + ":00+07:00").getTime() >
            Date.now()
        )
          throw new BadRequestException("Jadwal latihan belum dimulai.");
        await recordAttendance(tx, booking, entry.status, lesson);
      }
      return { ok: true };
    });
  }
}
