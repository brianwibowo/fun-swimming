import { dayInJakarta } from "../../shared/workflow";
import { overlaps } from "../../shared/schedule";
import type { Desk, Invoice, Lesson, Plan } from "./model";

// A service request is billed first. Only a lesson with a participant
// assigned to that pass confirms a place in the training calendar.
export function reservationSchedule(desk: Desk) {
  const lessons = new Map<number, Lesson>();
  for (const lesson of desk.lessons) {
    for (const b of lesson.bookings) {
      if (b.status !== "present" && b.status !== "scheduled") continue;
      const first = lessons.get(b.passId);
      if (!first || lesson.date + lesson.time < first.date + first.time)
        lessons.set(b.passId, lesson);
    }
  }
  const today = dayInJakarta();
  const passes = new Map(desk.passes.map((p) => [p.id, p]));
  return (i: Invoice) => {
    if (i.cancelled) return { label: "Invoice dibatalkan" };
    if (!i.passId) return { label: "Menunggu profil" };
    const lesson = lessons.get(i.passId);
    if (lesson) return { label: "Sesi tercatat", lesson };
    const pass = passes.get(i.passId);
    if (
      !pass ||
      pass.access !== "active" ||
      !pass.remaining ||
      (pass.end && pass.end < today)
    )
      return { label: "Periksa keanggotaan" };
    return { label: "Menunggu jadwal", pass };
  };
}

export function coachConflict(
  desk: Desk,
  plan: Plan,
  coachId: number,
  date: string,
  time: string,
) {
  if (!coachId || !date || !time) return;
  const slot = { date, time, duration: plan.duration ?? 60 };
  const booked = desk.lessons.find(
    (l) => l.coachId === coachId && overlaps(slot, l),
  );
  if (booked)
    return `Pelatih sudah mengajar kelas lain pukul ${booked.time} WIB.`;
  const schedule = reservationSchedule(desk);
  for (const i of desk.invoices) {
    const r = i.reservation;
    if (i.cancelled || r?.coachId !== coachId || r.date !== date) continue;
    const state = schedule(i);
    if (i.passId && !state.pass) continue;
    const duration = desk.plans.find((p) => p.id === r.planId)?.duration ?? 60;
    if (overlaps(slot, { date, time: r.time, duration }))
      return `Ada permintaan lain untuk pelatih ini pukul ${r.time} WIB.`;
  }
}
