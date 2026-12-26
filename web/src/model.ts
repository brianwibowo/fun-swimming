import type { Role, SwimEvaluation } from "../../shared/workflow";
export type InternalUser = {
  id: number;
  name: string;
  email: string;
  active: boolean;
  role: Role;
  coachId: number | null;
  students?: { studentId: number }[];
};
export type Session = Pick<InternalUser, "id" | "name" | "email" | "role"> & {
  canManageUsers: boolean;
  expiresAt: string;
};
import type { Status } from "../../shared/workflow";
export type Student = {
  removedAt: string | null;
  createdAt: string;
  id: number;
  name: string;
  kind: "child" | "adult" | null;
  guardian: string | null;
  contact: { phone: string } | null;
  importInfo: {
    program: string | null;
    groupName: string | null;
    trainingDay: string | null;
    coach: string | null;
    membership: string | null;
  } | null;
};
export type Plan = {
  enabled: boolean;
  duration: number | null;
  description: string;
  id: number;
  name: string;
  program: string;
  price: number;
  days: number | null;
  credits: number;
  capacity: number;
};
export type Pass = {
  removedAt: string | null;
  access: "active" | "frozen" | "expired";
  id: number;
  name: string;
  program: string;
  price: number;
  start: string;
  end: string | null;
  credits: number;
  remaining: number;
  studentId: number;
};
export type Booking = {
  _count: { changes: number };
  reportedAt: string | null;
  evaluation: SwimEvaluation;
  confirmedAt: string | null;
  confirmBy: string | null;
  replacement: { lessonId: number } | null;
  progress: string;
  id: number;
  studentId: number;
  passId: number;
  status: Status;
  version: number;
  student: {
    name: string;
    removedAt: string | null;
    birthPlace: string | null;
    birthDate: string | null;
    gender: string | null;
    guardian: string | null;
  };
  pass: Pick<Pass, "name" | "remaining" | "access" | "removedAt">;
};
export type SwimGroup = {
  id: number;
  name: string;
  program: string;
  location: string;
  coachId: number | null;
  manualCoach: string | null;
  version: number;
  members: { studentId: number }[];
};
export type Payroll = {
  id: number;
  coachId: number;
  coachName: string;
  start: string;
  end: string;
  amount: number;
  expense: { id: number; date: string } | null;
};
export type Lesson = {
  coachId: number | null;
  groupId: number | null;
  groupName: string;
  location: string;
  duration: number;
  material: string;
  notes: string;
  reportVersion: number;
  coachAttendance: Status;
  id: number;
  program: string;
  date: string;
  time: string;
  coach: string;
  capacity: number;
  bookings: Booking[];
};
export function lessonReportStatus(lesson: Lesson) {
  const present = lesson.bookings.filter((b) => b.status === "present");
  const published = present.filter((b) => b.reportedAt).length;
  if (!published) return "Belum diisi";
  return published === present.length ? "Tersimpan" : "Sebagian";
}
export type Coach = {
  removedAt: string | null;
  id: number;
  name: string;
  license: string;
  specialties: string;
  qualification: string;
  active: boolean;
};
export type Settings = {
  name: string;
  location: string;
  reminderDays: number;
  reminderChannel: string;
  color: string;
};
export type Payment = {
  id: number;
  amount: number;
  date: string;
  method: string;
  reference: string;
  voidReason: string;
};
export type ServiceReservation = {
  coachId: number | null;
  planId: number | null;
  name: string;
  guardian: string;
  phone: string;
  date: string;
  time: string;
  coach: string;
  location: string;
  notes: string;
  plan: string;
  program: string;
  credits: number;
};
export type Invoice = {
  reservation: ServiceReservation | null;
  id: number;
  passId: number | null;
  amount: number;
  issued: string;
  due: string;
  cancelled: string;
  payments: Payment[];
};
export type Desk = {
  removed: { students: Student[]; passes: Pass[]; coaches: Coach[] };
  swimGroups: SwimGroup[];
  payrolls: Payroll[];
  demoPreview: boolean;
  coaches: Coach[];
  settings: Settings;
  invoices: Invoice[];
  activities?: {
    id: number;
    at: string;
    after: Status;
    booking: { student: { name: string }; lesson: { program: string } };
  }[];
  students: Student[];
  plans: Plan[];
  passes: Pass[];
  lessons: Lesson[];
};
export type Detail = Student & {
  accounts: { account: Pick<InternalUser, "id" | "email" | "active"> }[];
  gender: string | null;
  birthPlace: string | null;
  birthDate: string | null;
  address: string | null;
  answers: Record<string, string>;
  passes: Pass[];
  bookings: {
    id: number;
    lesson: Lesson;
    status: Status;
    progress: string;
    pass: { name: string };
    changes: {
      id: number;
      before: Status;
      after: Status;
      delta: number;
      balance: number;
      at: string;
    }[];
  }[];
};
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
): Promise<T> {
  const form = data instanceof FormData;
  const res = await fetch("/api/" + path, {
    method,
    headers:
      method === "GET" || form ? {} : { "Content-Type": "application/json" },
    body:
      method === "GET" ? undefined : form ? data : JSON.stringify(data ?? {}),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    if (res.status === 401 && path !== "auth/login")
      window.dispatchEvent(new Event("fsc:signed-out"));
    throw new Error(error.message || "Permintaan gagal. Coba lagi.");
  }
  return res.json();
}
const currency = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const date = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const yearInJakarta = new Intl.DateTimeFormat("id-ID", {
  year: "numeric",
  timeZone: "Asia/Jakarta",
});
export const rupiah = (n: number) => currency.format(n);
export const displayDate = (s: string) =>
  date.format(new Date(s + "T00:00:00Z"));
export function memberNumber(student: Pick<Student, "id" | "createdAt">) {
  const year = yearInJakarta.format(new Date(student.createdAt));
  return "FSC-" + year + "-" + String(student.id).padStart(4, "0");
}
export function defaultBillAmount(plan: Pick<Pass, "program" | "price">) {
  return ["Privat Silver", "Privat Bronze", "Ekstrakurikuler"].includes(
    plan.program,
  )
    ? undefined
    : plan.price;
}
