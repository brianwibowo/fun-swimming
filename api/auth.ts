import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  Get,
  Put,
  ForbiddenException,
  HttpException,
  Injectable,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
  type ExecutionContext,
  type OnModuleInit,
} from "@nestjs/common";
import { randomBytes, createHash } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { Db } from "./db";
import { minPasswordLength, roleInput, type Role } from "../shared/workflow";
import { Reflector } from "@nestjs/core";
import { SetMetadata } from "@nestjs/common";
import { hashPassword, verifies } from "./password";

const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const digest = (req: Request) =>
  hash(
    (req.headers.cookie || "").match(
      /(?:^|;\s*)fsc_session=([a-f0-9]{64})(?:;|$)/,
    )?.[1] || "",
  );
const cookie = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api",
});
export const emailInput = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const newPassword = z
  .string()
  .min(minPasswordLength, `Gunakan minimal ${minPasswordLength} karakter.`)
  .max(256);
export const accountFields = {
  id: true,
  email: true,
  name: true,
  active: true,
  role: true,
  coachId: true,
} as const;
export const primaryAdmin = 1;
export type AccountRequest = Request & {
  account: {
    id: number;
    email: string;
    name: string;
    role: Role;
    coachId: number | null;
    canManageUsers: boolean;
  };
};
const hours = 12 * 60 * 60 * 1000;

@Injectable()
export class AdminGuard implements CanActivate, OnModuleInit {
  constructor(private db: Db) {}
  async onModuleInit() {
    const admin = await this.db.adminAccount.findUniqueOrThrow({
      where: { id: 1 },
    });
    if (admin.passwordHash) return;
    const initial = newPassword.safeParse(process.env.ADMIN_PASSWORD);
    if (!initial.success)
      throw Error(`Atur ADMIN_PASSWORD awal sepanjang ${minPasswordLength}–256 karakter.`);
    await this.db.adminAccount.updateMany({
      where: { id: 1, passwordHash: null },
      data: { email: emailInput.parse(process.env.ADMIN_EMAIL || admin.email), passwordHash: await hashPassword(initial.data) },
    });
  }
  async session(req: Request) {
    const session = await this.db.adminSession.findUnique({
      where: { digest: digest(req) },
      select: { expiresAt: true, admin: { select: accountFields } },
    });
    return session && session.admin.active && session.expiresAt > new Date()
      ? {
          id: session.admin.id,
          name: session.admin.name,
          email: session.admin.email,
          role: roleInput.parse(session.admin.role),
          coachId: session.admin.coachId,
          canManageUsers: session.admin.role === "admin",
          expiresAt: session.expiresAt,
        }
      : null;
  }
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AccountRequest>();
    const account = await this.session(req);
    if (!account)
      throw new UnauthorizedException("Sesi berakhir. Silakan masuk kembali.");
    req.account = account;
    return true;
  }
}
@Injectable()
export class UserManagementGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    if (
      !ctx.switchToHttp().getRequest<AccountRequest>().account?.canManageUsers
    )
      throw new ForbiddenException(
        "Hanya admin yang dapat mengelola pengguna.",
      );
    return true;
  }
}
export function checkInstructor(
  req: AccountRequest,
  instructor: { id: number; active: boolean } | null,
) {
  if (
    req.account.role === "coach" &&
    (!instructor?.active || req.account.coachId !== instructor.id)
  )
    throw new ForbiddenException("Pertemuan ini di luar jadwal Anda.");
}
export const CoachAction = () => SetMetadata("coachAction", true);
@Injectable()
export class OperationsGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const { role } = ctx.switchToHttp().getRequest<AccountRequest>().account;
    if (
      role === "admin" ||
      (role === "coach" &&
        this.reflector.get<boolean>("coachAction", ctx.getHandler()))
    )
      return true;
    throw new ForbiddenException("Halaman ini khusus admin.");
  }
}
@Controller("auth")
export class AuthController {
  constructor(
    private db: Db,
    private guard: AdminGuard,
  ) {}
  private attempts = new Map<string, { hits: number; until: number }>();
  private limit(req: Request, scope: string) {
    const now = Date.now();
    for (const [k, a] of this.attempts)
      if (a.until <= now) this.attempts.delete(k);
    const key = scope + ":" + req.ip;
    const attempts = this.attempts.get(key) ?? { hits: 0, until: now + 300000 };
    if (attempts.hits >= 10)
      throw new HttpException(
        "Terlalu banyak percobaan. Coba lagi dalam lima menit.",
        429,
      );
    attempts.hits++;
    this.attempts.set(key, attempts);
    return key;
  }
  @Get("session") async session(@Req() req: Request) {
    return { admin: await this.guard.session(req) };
  }
  @Post("login") async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const attempt = this.limit(req, "login");
    const fields = z
      .object({
        email: emailInput,
        password: z.string().min(1).max(256),
      })
      .safeParse(body);
    const invalid = () =>
      new UnauthorizedException("Email atau kata sandi tidak sesuai.");
    if (!fields.success) throw invalid();
    const admin = await this.db.adminAccount.findUnique({
      where: { email: fields.data.email },
    });
    if (
      !admin?.active ||
      !admin.passwordHash ||
      !(await verifies(fields.data.password, admin.passwordHash))
    )
      throw invalid();
    const token = randomBytes(32).toString("hex"),
      expiresAt = new Date(Date.now() + hours);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "AdminAccount" WHERE id=${admin.id} FOR UPDATE`;
      const current = await tx.adminAccount.findUniqueOrThrow({
        where: { id: admin.id },
      });
      if (!current.active || current.passwordHash !== admin.passwordHash)
        throw invalid();
      await tx.adminSession.deleteMany({
        where: {
          OR: [{ expiresAt: { lte: new Date() } }, { digest: digest(req) }],
        },
      });
      await tx.adminSession.create({
        data: { digest: hash(token), adminId: admin.id, expiresAt },
      });
    });
    this.attempts.delete(attempt);
    res.cookie("fsc_session", token, { ...cookie(), maxAge: hours });
    return { ok: true };
  }
  @UseGuards(AdminGuard) @Put("profile") profile(
    @Req() req: AccountRequest,
    @Body() body: unknown,
  ) {
    const data = z
      .object({ name: z.string().trim().min(1).max(100) })
      .parse(body);
    return this.db.adminAccount.update({
      where: { id: req.account.id, active: true },
      data,
      select: accountFields,
    });
  }
  @UseGuards(AdminGuard) @Post("password") async change(
    @Body() body: unknown,
    @Req() req: AccountRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = z
      .object({ current: z.string().min(1).max(256), password: newPassword })
      .parse(body);
    const attempt = this.limit(req, "change");
    const admin = await this.db.adminAccount.findUniqueOrThrow({
      where: { id: req.account.id, active: true },
    });
    if (
      !admin.passwordHash ||
      !(await verifies(data.current, admin.passwordHash))
    )
      throw new BadRequestException("Kata sandi saat ini tidak sesuai.");
    if (data.current === data.password)
      throw new BadRequestException("Pilih kata sandi baru yang berbeda.");
    const passwordHash = await hashPassword(data.password);
    await this.db.$transaction(async (tx) => {
      const changed = await tx.adminAccount.updateMany({
        where: {
          id: req.account.id,
          active: true,
          passwordHash: admin.passwordHash,
        },
        data: { passwordHash, recoveryDigest: null, recoveryUntil: null },
      });
      if (!changed.count)
        throw new UnauthorizedException("Akun telah berubah. Masuk kembali.");
      await tx.adminSession.deleteMany({ where: { adminId: req.account.id } });
    });
    this.attempts.delete(attempt);
    res.clearCookie("fsc_session", cookie());
    return { ok: true };
  }
  @Post("recover") async recover(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const attempt = this.limit(req, "recover");
    const data = z
      .object({
        email: emailInput,
        code: z.string().trim().min(1).max(100),
        password: newPassword,
      })
      .parse(body);
    const where = {
      active: true,
      email: data.email,
      recoveryDigest: hash(data.code),
      recoveryUntil: { gt: new Date() },
    };
    const invalid = () =>
      new BadRequestException(
        "Kode pemulihan tidak sesuai atau sudah kedaluwarsa.",
      );
    const target = await this.db.adminAccount.findFirst({
      where,
      select: { id: true },
    });
    if (!target) throw invalid();
    const passwordHash = await hashPassword(data.password);
    await this.db.$transaction(async (tx) => {
      const changed = await tx.adminAccount.updateMany({
        where: { ...where, recoveryUntil: { gt: new Date() } },
        data: { passwordHash, recoveryDigest: null, recoveryUntil: null },
      });
      if (!changed.count) throw invalid();
      await tx.adminSession.deleteMany({ where: { adminId: target.id } });
    });
    this.attempts.delete(attempt);
    res.clearCookie("fsc_session", cookie());
    return { ok: true };
  }
  @Post("logout") async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.db.adminSession.deleteMany({ where: { digest: digest(req) } });
    res.clearCookie("fsc_session", cookie());
    return { ok: true };
  }
}
