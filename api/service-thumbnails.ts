import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import sharp from "sharp";
import { imageTypes, maxImageBytes } from "../shared/service-images";
import { id } from "../shared/workflow";
import { AdminGuard, OperationsGuard, type AccountRequest } from "./auth";
import { Db } from "./db";

type Upload = { mimetype: string; buffer: Buffer };

async function decodeThumbnail(file?: Upload) {
  if (!file?.buffer.length || !imageTypes.includes(file.mimetype))
    throw new BadRequestException("Pilih gambar JPG, PNG, atau WEBP.");
  try {
    const source = sharp(file.buffer, { limitInputPixels: 25_000_000 });
    const meta = await source.metadata();
    if ("image/" + meta.format !== file.mimetype) throw Error("Format");
    return await source
      .rotate()
      .resize(800, 480, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw new BadRequestException(
      "Gambar tidak valid. Pilih JPG, PNG, atau WEBP hingga 25 megapiksel.",
    );
  }
}

function thumbnail(image?: Uint8Array) {
  return {
    image: image ? "data:image/webp;base64," + Buffer.from(image).toString("base64") : null,
  };
}

@Controller("plans/:planId/thumbnail")
@UseGuards(AdminGuard)
export class ServiceThumbnailsController {
  constructor(private db: Db) {}

  private service(planId: number, onlyEnabled = false) {
    return this.db.plan.findUniqueOrThrow({
      where: { id: id.parse(planId), enabled: onlyEnabled || undefined },
      select: { program: true },
    });
  }

  @Get()
  async read(@Param("planId", ParseIntPipe) planId: number, @Req() req: AccountRequest) {
    const where = await this.service(planId, req.account.role !== "admin");
    const row = await this.db.serviceThumbnail.findUnique({ where });
    return thumbnail(row?.image);
  }

  @Put()
  @UseGuards(OperationsGuard)
  @UseInterceptors(FileInterceptor("image", {
    limits: { fileSize: maxImageBytes, files: 1, fields: 0 },
  }))
  async replace(@Param("planId", ParseIntPipe) planId: number, @UploadedFile() file?: Upload) {
    const where = await this.service(planId);
    const image = await decodeThumbnail(file);
    await this.db.serviceThumbnail.upsert({
      where,
      create: { ...where, image },
      update: { image },
      select: { program: true },
    });
    return thumbnail(image);
  }

  @Delete()
  @UseGuards(OperationsGuard)
  async remove(@Param("planId", ParseIntPipe) planId: number) {
    const where = await this.service(planId);
    await this.db.serviceThumbnail.deleteMany({ where });
    return thumbnail();
  }
}
