import "reflect-metadata";
import { Catch, ArgumentsHost, ExceptionFilter, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import type { NextFunction, Request, Response } from "express";
import { json } from "express";
import { StudentImportController } from "./student-import";
import { PayrollController } from "./payroll";
import { ReminderDelivery, RemindersController } from "./reminders";
import { GroupsController } from "./groups";
import { ServiceThumbnailsController } from "./service-thumbnails";
import { Db } from "./db";
import { UsersController } from "./users";
import {
  AdminGuard,
  AuthController,
  OperationsGuard,
  UserManagementGuard,
} from "./auth";
import { OperationsController } from "./operations";
import { PortalController } from "./portal";
import { PassAccess } from "./pass-access";
import { ClubController } from "./club";
import { RemovalController } from "./removal";

@Catch(ZodError, Prisma.PrismaClientKnownRequestError)
class InputErrors implements ExceptionFilter {
  catch(
    error: ZodError | Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ) {
    let status = 400,
      message = "Periksa kembali isian formulir.";
    if (error instanceof ZodError)
      message +=
        " " +
        error.issues
          .map((i) => i.path.join(".") || i.message)
          .slice(0, 3)
          .join(", ");
    else if (error.code === "P2025") {
      status = 404;
      message = "Data tidak ditemukan.";
    } else if (error.code === "P2002") {
      status = 409;
      message = "Data sudah ada atau jadwal pelatih bertabrakan.";
    } else {
      status = 500;
      message = "Gagal menyimpan data.";
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json({ message });
  }
}
@Module({
  controllers: [
    RemovalController,
    ServiceThumbnailsController,
    StudentImportController,
    PayrollController,
    RemindersController,
    GroupsController,
    PortalController,
    UsersController,
    AuthController,
    ClubController,
    OperationsController,
  ],
  providers: [
    Db,
    PassAccess,
    ReminderDelivery,
    AdminGuard,
    OperationsGuard,
    UserManagementGuard,
  ],
})
class App {}
async function start() {
  const app = await NestFactory.create<NestExpressApplication>(App);
  app.set("trust proxy", "loopback, linklocal, uniquelocal");
  app.setGlobalPrefix("api");
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      ((!req.is("application/json") &&
        !(
          req.method === "PUT" &&
          /^\/api\/plans\/\d+\/thumbnail$/.test(req.path) &&
          req.is("multipart/form-data")
        )) ||
        req.headers["sec-fetch-site"] === "cross-site")
    )
      return res.status(403).json({ message: "Permintaan tidak diizinkan." });
    next();
  });
  app.use("/api/student-import", json({ limit: "2mb" }));
  app.use(json());
  app.useGlobalFilters(new InputErrors());
  app.enableShutdownHooks();
  await app.listen(
    Number(process.env.PORT || 3100),
    process.env.HOST || "127.0.0.1",
  );
}
void start();
