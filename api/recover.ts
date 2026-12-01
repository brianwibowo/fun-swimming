import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";

async function issue() {
  const db = new PrismaClient();
  try {
    const code = randomBytes(24).toString("base64url");
    const until = new Date(Date.now() + 15 * 60 * 1000);
    const admin = await db.adminAccount.update({
      where: process.argv[2]
        ? { email: process.argv[2].trim().toLowerCase(), active: true }
        : { id: 1, active: true },
      data: {
        recoveryDigest: createHash("sha256").update(code).digest("hex"),
        recoveryUntil: until,
      },
      select: { email: true },
    });
    console.log(
      "Email: " + admin.email + "\nKode pemulihan (15 menit): " + code,
    );
  } finally {
    await db.$disconnect();
  }
}
issue().catch(() => {
  console.error("Gagal membuat kode. Periksa koneksi database dan migrasi.");
  process.exitCode = 1;
});
