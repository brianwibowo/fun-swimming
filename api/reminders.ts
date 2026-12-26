import {
  Controller,
  Get,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { AdminGuard, type AccountRequest } from "./auth";
import { Db } from "./db";

// Build recipients from the current assignment, including accounts linked after booking.
// The unique key also covers concurrent requests and multiple scheduler processes.
@Injectable()
export class ReminderDelivery implements OnModuleInit, OnModuleDestroy {
  constructor(private db: Db) {}
  private timer?: NodeJS.Timeout;
  private pending?: Promise<number>;

  onModuleInit() {
    const tick = () =>
      void this.deliver().catch((e) => Logger.error(e, "ReminderDelivery"));
    tick();
    this.timer = setInterval(tick, 60_000);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  deliver() {
    if (this.pending) return this.pending;
    this.pending = this.db.$executeRaw`
      WITH candidates AS (
        SELECT a.id AS recipient, b.id AS booking,
          CASE WHEN b.status = 'scheduled' THEN 'schedule' ELSE 'published' END AS kind,
          COALESCE(b."reportedAt", CURRENT_TIMESTAMP AT TIME ZONE 'UTC') AS sent
        FROM "AccountStudent" s
        JOIN "AdminAccount" a ON a.id = s."accountId" AND a.active AND a.role = 'student'
        JOIN "Booking" b ON b."studentId" = s."studentId"
        JOIN "Lesson" l ON l.id = b."lessonId"
        JOIN "Pass" p ON p.id = b."passId"
        WHERE (b.status = 'scheduled' AND p."removedAt" IS NULL AND
          p.access = 'active' AND p.remaining > 0 AND
          p.start <= l.date AND (p."end" IS NULL OR p."end" >= l.date) AND
          (l.date || ' ' || l.time)::timestamp + l.duration * interval '1 minute' > CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
          OR (b.status = 'present' AND b."reportedAt" IS NOT NULL)
        UNION ALL
        SELECT a.id, b.id, 'incomplete', CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
        FROM "Lesson" l
        JOIN "Coach" c ON c.id = l."coachId" AND c.active
        JOIN "AdminAccount" a ON a."coachId" = c.id AND a.role = 'coach' AND a.active
        JOIN "Booking" b ON b."lessonId" = l.id
        WHERE b.status = 'present' AND b."reportedAt" IS NULL
          AND (l.date || ' ' || l.time)::timestamp + l.duration * interval '1 minute' <= CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta'
      )
      INSERT INTO "Reminder" ("accountId", "bookingId", kind, "sentAt")
      SELECT recipient, booking, kind, sent FROM candidates c
      WHERE NOT EXISTS (SELECT 1 FROM "Reminder" r
        WHERE r."accountId"=c.recipient AND r."bookingId"=c.booking AND r.kind=c.kind
          AND (c.kind <> 'published' OR r."sentAt" >= c.sent))
      ORDER BY recipient, booking, kind
      ON CONFLICT ("accountId", "bookingId", kind) DO UPDATE
        SET "sentAt" = EXCLUDED."sentAt", "readAt" = NULL
        WHERE EXCLUDED.kind = 'published' AND "Reminder"."sentAt" < EXCLUDED."sentAt"
    `.finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }
}

type Reminder = {
  id: number;
  bookingId: number;
  lessonId: number;
  studentId: number;
  recipient: string;
  student: string;
  groupName: string;
  date: string;
  time: string;
  kind: "schedule" | "published" | "incomplete";
  sentAt: Date;
  readAt: Date | null;
};

@Controller("reminders")
@UseGuards(AdminGuard)
export class RemindersController {
  constructor(
    private db: Db,
    private delivery: ReminderDelivery,
  ) {}

  @Get()
  async list(@Req() req: AccountRequest) {
    const { role, id } = req.account;
    await this.delivery.deliver();
    // Re-check current links on every read. A reassignment revokes access immediately.
    const records = await this.db.$queryRaw<Reminder[]>`
      SELECT r.id, r.kind, r."sentAt", r."readAt", r."bookingId", b."studentId", b."lessonId",
        a.name AS recipient, s.name AS student, l.date, l.time,
        COALESCE(NULLIF(l."groupName", ''), l.program) AS "groupName"
      FROM "Reminder" r
      JOIN "AdminAccount" a ON a.id = r."accountId" AND a.active
      JOIN "Booking" b ON b.id = r."bookingId"
      JOIN "Lesson" l ON l.id = b."lessonId"
      JOIN "Student" s ON s.id = b."studentId"
      JOIN "Pass" p ON p.id = b."passId"
      WHERE (${role === "admin"} OR r."accountId" = ${id}) AND (
        (r.kind = 'incomplete' AND a.role = 'coach' AND a."coachId" = l."coachId"
          AND EXISTS (SELECT 1 FROM "Coach" c WHERE c.id=l."coachId" AND c.active)
          AND b.status = 'present' AND b."reportedAt" IS NULL)
        OR (a.role = 'student' AND EXISTS (
          SELECT 1 FROM "AccountStudent" link
          WHERE link."accountId"=a.id AND link."studentId"=b."studentId"
        ) AND (
          (r.kind = 'published' AND b.status = 'present' AND b."reportedAt" IS NOT NULL)
          OR (r.kind = 'schedule' AND b.status = 'scheduled' AND
            p."removedAt" IS NULL AND p.access = 'active' AND p.remaining > 0 AND
            p.start <= l.date AND (p."end" IS NULL OR p."end" >= l.date) AND
            (l.date || ' ' || l.time)::timestamp + l.duration * interval '1 minute' > CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
        ))
      )
      ORDER BY r."sentAt" DESC, r.id DESC
    `;
    const titles = {
      incomplete: "Lengkapi laporan latihan",
      schedule: "Jadwal latihan tersedia",
      published: "Laporan latihan tersedia",
    };
    return records.map((r) => ({
      ...r,
      message: titles[r.kind] + " · " + r.student,
    }));
  }

  @Put(":id/read")
  async read(
    @Req() req: AccountRequest,
    @Param("id", ParseIntPipe) id: number,
  ) {
    await this.db.reminder.updateMany({
      where: { id, accountId: req.account.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { ok: true };
  }
}
