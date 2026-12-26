import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { Db } from "./db";
import { checkPass } from "./removal";
import { dayInJakarta, endDate } from "../shared/workflow";

export function confirmationDeadline(l: {
  date: string;
  time: string;
  duration: number;
}) {
  const end = new Date(
    new Date(l.date + "T" + l.time + ":00+07:00").getTime() +
      l.duration * 60000,
  );
  return end.getTime() > Date.now() ? end : null;
}

@Injectable()
export class PassAccess implements OnModuleInit, OnModuleDestroy {
  constructor(private db: Db) {}
  private timer?: NodeJS.Timeout;
  private running = false;
  onModuleInit() {
    const tick = () => this.sweep().catch((e) => Logger.error(e, "PassAccess"));
    void tick();
    this.timer = setInterval(tick, 30000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  async sweep() {
    if (this.running) return;
    this.running = true;
    try {
      const due = await this.db.booking.findMany({
        where: {
          status: "scheduled",
          pass: { removedAt: null },
          student: { removedAt: null },
          confirmedAt: null,
          confirmBy: { lte: new Date() },
        },
        orderBy: { confirmBy: "asc" },
        take: 200,
        select: { id: true, lessonId: true, passId: true },
      });
      for (const b of due)
        await this.db.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id=${b.lessonId} FOR UPDATE`;
          await tx.$queryRaw`SELECT id FROM "Pass" WHERE id=${b.passId} FOR UPDATE`;
          const current = await tx.booking.findUnique({
            where: {
              id: b.id,
              pass: { removedAt: null },
              student: { removedAt: null },
            },
            include: { pass: true },
          });
          if (
            !current ||
            // The booking may have switched packages since the sweep started.
            current.passId !== b.passId ||
            current.status !== "scheduled" ||
            current.confirmedAt ||
            !current.confirmBy ||
            current.confirmBy > new Date()
          )
            return;
          if (current.pass.access !== "active") {
            await tx.booking.update({
              where: { id: b.id },
              data: { confirmBy: null },
            });
            return;
          }
          await tx.booking.update({
            where: { id: b.id },
            data: {
              status: "absent",
              version: { increment: 1 },
              changes: {
                create: {
                  before: "scheduled",
                  after: "absent",
                  delta: 0,
                  balance: current.pass.remaining,
                },
              },
            },
          });
          await tx.pass.update({
            where: { id: b.passId },
            data: { access: "expired", blockedOn: dayInJakarta() },
          });
        });
    } finally {
      this.running = false;
    }
  }
  async change(passId: number, access: "active" | "frozen", newEnd?: string) {
    return this.db.$transaction(async (tx) => {
      const p = await checkPass(tx, passId);
      if (p.access === access) return p;
      const today = dayInJakarta();
      if (access === "frozen") {
        if (p.access !== "active" || !p.remaining || (p.end && p.end < today))
          throw new ConflictException("Paket ini tidak dapat dibekukan.");
        return tx.pass.update({
          where: { id: passId },
          data: { access, blockedOn: today },
        });
      }
      let end = p.end;
      if (p.access === "frozen" && p.blockedOn && end) {
        const from = p.blockedOn > p.start ? p.blockedOn : p.start;
        const days = Math.max(
          0,
          (Date.parse(today) - Date.parse(from)) / 86400000,
        );
        end = endDate(end, days + 1);
      }
      if (end && end < today) {
        if (!newEnd || newEnd < today)
          throw new BadRequestException(
            "Pilih tanggal akhir baru mulai hari ini.",
          );
        end = newEnd;
      }
      await tx.booking.updateMany({
        where: {
          passId,
          status: "scheduled",
          confirmedAt: null,
          confirmBy: { lte: new Date() },
        },
        data: { confirmBy: null },
      });
      return tx.pass.update({
        where: { id: passId },
        data: { access, end, blockedOn: null },
      });
    });
  }
}
