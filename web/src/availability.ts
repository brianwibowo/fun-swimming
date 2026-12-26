import { overlaps, reservesCredit } from "../../shared/schedule";
import type { Booking, Lesson, Pass } from "./model";

// Ignore the source only while previewing a move or changing the booking's pass.
export function availability(lessons: Lesson[], source?: Booking) {
  const scheduled = new Map<number, number>();
  const occupied = new Map<number, Lesson[]>();
  const now = Date.now();
  for (const lesson of lessons) {
    for (const b of lesson.bookings) {
      if (b.id === source?.id) continue;
      if (reservesCredit({ ...b, lesson }, now))
        scheduled.set(b.passId, (scheduled.get(b.passId) ?? 0) + 1);
      if (b.status === "present" || b.status === "scheduled") {
        const list = occupied.get(b.studentId) ?? [];
        list.push(lesson);
        occupied.set(b.studentId, list);
      }
    }
  }
  const remaining = (pass: Pass) =>
    pass.remaining -
    (scheduled.get(pass.id) ?? 0) +
    Number(source?.passId === pass.id && source.status === "present");
  const clashes = (
    studentId: number,
    slot: Pick<Lesson, "date" | "time" | "duration">,
    ignoreId?: number,
  ) =>
    occupied
      .get(studentId)
      ?.some((other) => other.id !== ignoreId && overlaps(slot, other)) ??
    false;
  return {
    remaining,
    clashes,
    matches(pass: Pass, lesson: Lesson) {
      return (
        pass.program === lesson.program &&
        pass.access === "active" &&
        remaining(pass) > 0 &&
        pass.start <= lesson.date &&
        (!pass.end || pass.end >= lesson.date) &&
        !lesson.bookings.some(
          (b) => b.studentId === pass.studentId && b.id !== source?.id,
        ) &&
        !clashes(pass.studentId, lesson)
      );
    },
  };
}

export function stillOpen(l: Pick<Lesson, "date" | "time" | "duration">) {
  return (
    Date.parse(l.date + "T" + l.time + ":00+07:00") + l.duration * 60000 >
    Date.now()
  );
}
