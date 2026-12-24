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
import { checkCoach, checkStudents } from "./removal";
import { roleInput } from "../shared/workflow";
import { hashPassword } from "./password";

const name = z.string().trim().min(1).max(100);
const profileIds = z.array(z.number().int().positive()).max(100);
function sameProfiles(left: number[], right: number[]) {
  return left.length === right.length && left.every((id) => right.includes(id));
}
const managedAccountFields = {
  ...accountFields,
  students: { select: { studentId: true }, orderBy: { studentId: "asc" } },
} as const;
const createUser = z.object({
  name,
  email: emailInput,
  password: newPassword,
  role: roleInput.default("admin"),
  coachId: z.number().int().positive().optional(),
  studentIds: profileIds.default([]),
});
@Controller("users")
@UseGuards(AdminGuard, UserManagementGuard)
export class UsersController {
  constructor(private db: Db) {}
  @Get() list() {
    return this.db.adminAccount.findMany({
      select: managedAccountFields,
      orderBy: { id: "asc" },
    });
  }
  @Post() async create(@Body() body: unknown) {
    const { name, email, password, role, coachId, studentIds } =
      createUser.parse(body);
    if (
      (role === "coach") !== !!coachId ||
      (role === "student") !== studentIds.length > 0 ||
      new Set(studentIds).size !== studentIds.length
    )
      throw new BadRequestException("Pilih profil yang sesuai dengan peran.");
    const passwordHash = await hashPassword(password);
    try {
      return await this.db.$transaction(async (tx) => {
        if (coachId && !(await checkCoach(tx, coachId)).active)
          throw new BadRequestException("Pilih pelatih aktif.");
        await checkStudents(tx, studentIds);
        return tx.adminAccount.create({
          data: {
            name,
            email,
            role,
            coachId,
            students: {
              create: studentIds.map((studentId) => ({ studentId })),
            },
            passwordHash,
          },
          select: role === "student" ? managedAccountFields : accountFields,
        });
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
    const {
      name: displayName,
      active,
      password,
      studentIds,
      previousStudentIds,
    } = z
      .object({
        name,
        active: z.boolean(),
        password: newPassword.or(z.literal("")).optional(),
        studentIds: profileIds.min(1).optional(),
        previousStudentIds: profileIds.optional(),
      })
      .parse(body);
    const passwordHash = password ? await hashPassword(password) : undefined;
    const revokeAccess = !active || !!passwordHash;
    return this.db.$transaction(async (tx) => {
      const user = await tx.adminAccount.update({
        where: { id },
        data: {
          name: displayName,
          active,
          ...(passwordHash && { passwordHash }),
          ...(revokeAccess && { recoveryDigest: null, recoveryUntil: null }),
        },
        select: managedAccountFields,
      });
      const linked = user.students.map((s) => s.studentId);
      if (active && user.coachId) await checkCoach(tx, user.coachId);
      if (active && !studentIds) await checkStudents(tx, linked);
      if (studentIds) {
        if (
          user.role !== "student" ||
          new Set(studentIds).size !== studentIds.length
        )
          throw new BadRequestException(
            "Pilih profil yang sesuai dengan peran.",
          );
        if (
          previousStudentIds &&
          !sameProfiles(linked, previousStudentIds) &&
          !sameProfiles(linked, studentIds)
        )
          throw new ConflictException(
            "Tautan siswa telah berubah. Muat ulang daftar pengguna.",
          );
        await checkStudents(
          tx,
          active ? studentIds : studentIds.filter((id) => !linked.includes(id)),
        );
        await tx.accountStudent.deleteMany({
          where: { accountId: id, studentId: { notIn: studentIds } },
        });
        await tx.accountStudent.createMany({
          data: studentIds.map((studentId) => ({ accountId: id, studentId })),
          skipDuplicates: true,
        });
        user.students = studentIds
          .sort((a, b) => a - b)
          .map((studentId) => ({ studentId }));
      }
      if (revokeAccess)
        await tx.adminSession.deleteMany({ where: { adminId: id } });
      return user;
    });
  }
}
