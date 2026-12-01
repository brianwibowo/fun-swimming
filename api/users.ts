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
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  type AccountRequest,
  accountFields,
  AdminGuard,
  newPassword,
  emailInput,
  primaryAdmin,
  UserManagementGuard,
} from "./auth";
import { Db } from "./db";
import { roleInput } from "../shared/workflow";
import { hashPassword } from "./password";

const name = z.string().trim().min(1).max(100);
const createUser = z.object({
  name,
  email: emailInput,
  password: newPassword,
  role: roleInput.default("admin"),
  coachId: z.number().int().positive().optional(),
  studentIds: z.array(z.number().int().positive()).max(100).default([]),
});
@Controller("users")
@UseGuards(AdminGuard, UserManagementGuard)
export class UsersController {
  constructor(private db: Db) {}
  @Get() list() {
    return this.db.adminAccount.findMany({
      select: accountFields,
      orderBy: { id: "asc" },
    });
  }
  @Post() async create(@Body() body: unknown) {
    const { name, email, password, role, coachId, studentIds } =
      createUser.parse(body);
    if (
      (role === "coach") !== !!coachId ||
      (role === "student" && studentIds.length !== 1) ||
      (role === "guardian" && !studentIds.length) ||
      ((role === "admin" || role === "coach") && studentIds.length) ||
      new Set(studentIds).size !== studentIds.length
    )
      throw new BadRequestException("Pilih profil yang sesuai dengan peran.");
    if (
      coachId &&
      !(await this.db.coach.count({ where: { id: coachId, active: true } }))
    )
      throw new BadRequestException("Pilih pelatih aktif.");
    if (
      studentIds.length &&
      (await this.db.student.count({ where: { id: { in: studentIds } } })) !==
        studentIds.length
    )
      throw new BadRequestException("Murid tidak ditemukan.");
    try {
      return await this.db.adminAccount.create({
        data: {
          name,
          email,
          role,
          coachId,
          students: { create: studentIds.map((studentId) => ({ studentId })) },
          passwordHash: await hashPassword(password),
        },
        select: accountFields,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException("Email sudah dipakai.");
      throw error;
    }
  }
  @Put(":id") async edit(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: unknown,
    @Req() req: AccountRequest,
  ) {
    if (id === primaryAdmin || id === req.account.id)
      throw new BadRequestException(
        "Gunakan Akun saya untuk mengubah profil sendiri. Akun admin utama dilindungi.",
      );
    const { name: displayName, active } = z
      .object({ name, active: z.boolean() })
      .parse(body);
    return this.db.$transaction(async (tx) => {
      const user = await tx.adminAccount.update({
        where: { id },
        data: {
          name: displayName,
          active,
          ...(!active && { recoveryDigest: null, recoveryUntil: null }),
        },
        select: accountFields,
      });
      if (!active) await tx.adminSession.deleteMany({ where: { adminId: id } });
      return user;
    });
  }
}
