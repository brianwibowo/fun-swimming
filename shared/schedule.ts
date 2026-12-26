type Slot = { date: string; time: string; duration: number };

const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// End times are exclusive, so two adjacent sessions are allowed.
export function overlaps(a: Slot, b: Slot) {
  if (a.date !== b.date) return false;
  const start = minutes(a.time);
  const other = minutes(b.time);
  return start < other + b.duration && other < start + a.duration;
}

export function reservesCredit(
  booking: {
    status: string;
    confirmedAt?: string | Date | null;
    confirmBy?: string | Date | null;
    lesson: Slot;
  },
  now = Date.now(),
) {
  if (booking.status !== "scheduled") return false;
  // Keep unresolved confirmations reserved until attendance is recorded.
  // Old rows with no confirmation window must not lock a pass indefinitely.
  if (booking.confirmBy || booking.confirmedAt) return true;
  const { date, time, duration } = booking.lesson;
  return Date.parse(date + "T" + time + ":00+07:00") + duration * 60000 > now;
}
