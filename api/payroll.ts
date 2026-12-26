import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import { date, dayInJakarta, id } from "../shared/workflow";
import { AdminGuard, OperationsGuard } from "./auth";
import { Db } from "./db";

const payrollInput = z.object({
  coachId: id,
  start: date,
  end: date,
  amount: z.number().int().positive().max(2_000_000_000),
  requestKey: z.uuid(),
});

function overlappingPeriod({
  coachId,
  start,
  end,
}: {
  coachId: number;
  start: string;
  end: string;
}) {
  // Recaps include both boundary dates.
  return { coachId, start: { lte: end }, end: { gte: start } };
}

@Controller("payrolls")
@UseGuards(AdminGuard, OperationsGuard)
export class PayrollController {
  constructor(private db: Db) {}

  @Post()
  create(@Body() body: unknown) {
    const data = payrollInput.parse(body);
    if (data.start > data.end)
      throw new BadRequestException(
        "Akhir periode harus sesudah atau sama dengan awal periode.",
      );
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Coach" WHERE id=${data.coachId} FOR UPDATE`;
      const coach = await tx.coach.findUniqueOrThrow({
        where: { id: data.coachId },
      });
      const existing = await tx.payroll.findUnique({
        where: { requestKey: data.requestKey },
      });
      if (existing) {
        if (
          existing.amount !== data.amount ||
          existing.coachId !== data.coachId ||
          existing.start !== data.start ||
          existing.end !== data.end
        )
          throw new ConflictException("Identitas rekap sudah digunakan.");
        return existing;
      }
      if (coach.removedAt)
        throw new ConflictException(
          "Pulihkan pelatih sebelum membuat rekap baru.",
        );
      const prior = await tx.payroll.findFirst({
        where: overlappingPeriod(data),
      });
      if (prior)
        throw new ConflictException(
          `Periode honor bertumpang tindih dengan rekap #${prior.id} (${prior.start} – ${prior.end}). Pilih tanggal lain.`,
        );
      return tx.payroll.create({ data: { ...data, coachName: coach.name } });
    });
  }

  @Put(":id/pay")
  pay(@Param("id", ParseIntPipe) payrollId: number, @Body() body: unknown) {
    const payment = z
      .object({ date: date.refine((v) => v <= dayInJakarta()) })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payroll" WHERE id=${payrollId} FOR UPDATE`;
      const payroll = await tx.payroll.findUniqueOrThrow({
        where: { id: payrollId },
        include: { expense: true },
      });
      // The unique expense itself is the paid state. There is no second balance to update.
      if (payroll.expense) {
        if (payroll.expense.date !== payment.date)
          throw new ConflictException("Honor sudah dibayar pada tanggal lain.");
        return payroll.expense;
      }
      // Older recaps may overlap. Serialize payments for each coach, even
      // when two admins pay different recaps at the same time.
      await tx.$queryRaw`SELECT id FROM "Coach" WHERE id=${payroll.coachId} FOR UPDATE`;
      const paid = await tx.payroll.findFirst({
        where: { ...overlappingPeriod(payroll), expense: { isNot: null } },
      });
      if (paid)
        throw new ConflictException(
          `Sebagian atau seluruh periode ini sudah dibayar melalui rekap #${paid.id} (${paid.start} – ${paid.end}).`,
        );
      return tx.expense.create({ data: { payrollId, date: payment.date } });
    });
  }
}
