import { z } from "zod";

export const minPasswordLength = 6;

export const statuses = {
  scheduled: "Terjadwal",
  present: "Hadir",
  excused: "Izin",
  absent: "Alpa",
  moved: "Dijadwalkan ulang",
  cancelled: "Dibatalkan pelatih",
} as const;
export type Status = keyof typeof statuses;
export const statusSchema = z.enum([
  "scheduled",
  "present",
  "excused",
  "absent",
  "moved",
  "cancelled",
]);

// Provisional policy: each student owns their pass, including Privat Silver/Bronze.
export const consumesCredit = (status: Status) => status === "present";

type Question = { key: string; label: string; choices?: string[] };
const yesNo = ["Ya", "Tidak", "Belum diketahui"];
export const questions: Record<"child" | "adult", Question[]> = {
  child: [
    { key: "speech", label: "Apakah anak bisa bicara?", choices: yesNo },
    {
      key: "nameResponse",
      label: "Apakah anak merespons ketika dipanggil namanya?",
      choices: yesNo,
    },
    {
      key: "focus",
      label: "Saat diajak ngobrol, apakah anak fokus terhadap lawan bicara?",
      choices: yesNo,
    },
    {
      key: "eyeContact",
      label: "Apakah anak melakukan kontak mata saat bicara?",
      choices: yesNo,
    },
    {
      key: "condition",
      label:
        "Apakah ada penyakit atau gangguan yang dialami? Jelaskan singkat.",
    },
    {
      key: "history",
      label: "Apakah ada riwayat kejang, epilepsi, atau kelainan bawaan?",
    },
    { key: "behavior", label: "Apakah ada gangguan perilaku atau kecemasan?" },
    {
      key: "walking",
      label: "Apakah anak sudah bisa berjalan?",
      choices: yesNo,
    },
    { key: "trauma", label: "Apakah ada trauma tenggelam?", choices: yesNo },
    {
      key: "swimming",
      label: "Apakah sudah terbiasa berenang?",
      choices: yesNo,
    },
    {
      key: "bath",
      label: "Air yang digunakan untuk mandi di rumah",
      choices: ["Hangat", "Dingin", "Keduanya", "Belum diketahui"],
    },
  ],
  adult: [
    {
      key: "condition",
      label: "Apakah ada penyakit atau keluhan? Jika iya, sebutkan.",
    },
    {
      key: "doctor",
      label: "Apakah sudah konsultasi ke dokter?",
      choices: yesNo,
    },
    {
      key: "symptoms",
      label: "Apakah ada gangguan kesehatan seperti nyeri atau kebas?",
    },
  ],
};
export const dayInJakarta = (now = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
export const endDate = (start: string, days: number | null) => {
  if (days === null) return null;
  const date = new Date(start + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days - 1);
  return date.toISOString().slice(0, 10);
};
export const label = z.string().trim().min(1).max(180);
export const date = z.iso
  .date()
  .refine((v) => v >= "1900-01-01" && v <= "2099-12-31");
export const id = z.number().int().positive().max(2147483647);
export const studentInput = z
  .object({
    name: label,
    kind: z.enum(["child", "adult"]),
    birthPlace: label,
    gender: z.enum(["Laki-laki", "Perempuan"]).nullable().optional(),
    birthDate: date.refine(
      (v) => v <= dayInJakarta(),
      "Tanggal lahir melewati hari ini",
    ),
    guardian: z.string().trim().max(180).optional(),
    address: z.string().trim().max(500).optional(),
    phone: z
      .string()
      .trim()
      .max(32)
      .transform((v) =>
        v
          .replace(/[ ()-]/g, "")
          .replace(/^\+/, "")
          .replace(/^0/, "62"),
      )
      .pipe(z.string().regex(/^\d{8,15}$/, "Nomor WhatsApp perlu 8–15 digit")),
    answers: z.record(z.string().max(30), z.string().trim().max(1500)),
  })
  .superRefine((s, ctx) => {
    if (s.kind === "child" && (!s.guardian || !s.address))
      ctx.addIssue({
        code: "custom",
        message: "Isi nama wali dan alamat anak",
      });
    for (const [key, value] of Object.entries(s.answers)) {
      const q = questions[s.kind].find((q) => q.key === key);
      if (!q || (q.choices && value && !q.choices.includes(value)))
        ctx.addIssue({
          code: "custom",
          message: "Jawaban formulir tidak sesuai",
        });
    }
  });
export const planInput = z.object({
  program: label,
  name: label,
  price: z.number().int().min(0).max(2_000_000_000),
  credits: z.number().int().min(1).max(1000),
  days: z.number().int().min(1).max(3650).nullable(),
  duration: z.number().int().min(1).max(720).nullable().optional(),
  description: z.string().trim().max(3000).optional(),
  enabled: z.boolean().optional(),
  capacity: z.number().int().min(1).max(200),
});

export const roles = {
  admin: "Admin",
  coach: "Pelatih",
  student: "Siswa",
  guardian: "Wali",
} as const;
export const roleInput = z.enum(["admin", "coach", "student", "guardian"]);
export type Role = keyof typeof roles;

export const swimSkills = {
  breathing: "Adaptasi air dan pernapasan",
  floating: "Mengapung dan meluncur",
  movement: "Koordinasi gerak dasar",
} as const;
const percent = z.number().int().min(0).max(100).optional();
export const evaluationInput = z.object({
  exercise: z.string().trim().max(180).optional(),
  next: z.string().trim().max(1500).optional(),
  breathing: percent,
  floating: percent,
  movement: percent,
});
export type SwimEvaluation = z.infer<typeof evaluationInput>;
