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
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { id, label } from "../shared/workflow";
import { AdminGuard, OperationsGuard } from "./auth";
import { Db } from "./db";

export const assignment = {
  coachId: id.nullable().optional(),
  manualCoach: z.string().trim().max(180).optional(),
};

export async function resolveCoach(
  tx: Prisma.TransactionClient,
  data: { coachId?: number | null; manualCoach?: string; coach?: string },
) {
  if (data.coachId && data.manualCoach)
    throw new BadRequestException(
      "Pilih pelatih terdaftar atau isi nama manual.",
    );
  // Older clients submit only the display name. A manual label never grants access.
  const legacy =
    data.coachId === undefined && !data.manualCoach ? data.coach : undefined;
  const coachId =
    data.coachId ??
    (legacy
      ? (await tx.coach.findUnique({ where: { name: legacy } }))?.id
      : undefined);
  if (!coachId)
    return { coachId: null, manualCoach: data.manualCoach || legacy || null };
  await tx.$queryRaw`SELECT id FROM "Coach" WHERE id=${coachId} FOR UPDATE`;
  const coach = await tx.coach.findUniqueOrThrow({ where: { id: coachId } });
  if (!coach.active) throw new ConflictException("Pelatih sudah nonaktif.");
  return { coachId, manualCoach: null, name: coach.name };
}

const groupInput = z.object({
  ...assignment,
  name: label,
  program: label,
  location: label,
  studentIds: z.array(id).max(1000),
  version: z.number().int().nonnegative().optional(),
});

@Controller("groups")
@UseGuards(AdminGuard, OperationsGuard)
export class GroupsController {
  constructor(private db: Db) {}

  @Post()
  create(@Body() body: unknown) {
    return this.save(body);
  }

  @Put(":id")
  edit(@Param("id", ParseIntPipe) groupId: number, @Body() body: unknown) {
    return this.save(body, groupId);
  }

  private save(body: unknown, groupId?: number) {
    const data = groupInput.parse(body);
    return this.db.$transaction(async (tx) => {
      if (groupId) {
        await tx.$queryRaw`SELECT id FROM "SwimGroup" WHERE id=${groupId} FOR UPDATE`;
        const current = await tx.swimGroup.findUniqueOrThrow({
          where: { id: groupId },
        });
        if (current.version !== data.version)
          throw new ConflictException(
            "Grup telah berubah. Muat ulang sebelum menyimpan.",
          );
      }
      const { coachId, manualCoach } = await resolveCoach(tx, data);
      const students = await tx.student.count({
        where: { id: { in: data.studentIds } },
      });
      if (students !== data.studentIds.length)
        throw new BadRequestException(
          "Periksa murid yang dipilih. Setiap murid hanya boleh ditambahkan sekali.",
        );
      const fields = {
        name: data.name,
        program: data.program,
        location: data.location,
        coachId,
        manualCoach,
      };
      const members = data.studentIds.map((studentId) => ({ studentId }));
      if (!groupId)
        return tx.swimGroup.create({
          data: { ...fields, members: { create: members } },
        });
      return tx.swimGroup.update({
        where: { id: groupId },
        data: {
          ...fields,
          version: { increment: 1 },
          members: { deleteMany: {}, create: members },
        },
      });
    });
  }
}
