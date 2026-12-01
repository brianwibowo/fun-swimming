import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayInJakarta } from "../../shared/workflow";
import { displayDate, type Lesson } from "./model";
import { Panel } from "./club-view";

export function LessonCalendar({
  lessons,
  open,
  reports = false,
}: {
  lessons: Lesson[];
  open: (id: number) => void;
  reports?: boolean;
}) {
  const today = dayInJakarta();
  const [selected, select] = useState(today);
  const month = selected.slice(0, 7);
  const start = new Date(month + "-01T00:00:00Z");
  const days = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const shift = (n: number) =>
    select(
      new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1))
        .toISOString()
        .slice(0, 10),
    );
  const byDate = new Map<string, Lesson[]>();
  for (const l of lessons)
    if (l.date.startsWith(month))
      byDate.set(l.date, [...(byDate.get(l.date) ?? []), l]);
  const daily = (byDate.get(selected) ?? [])
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time));
  return (
    <Panel
      title={reports ? "Kalender Report & Progress" : "Kalender Kelas & Jadwal"}
      action={
        <div className="calendar-nav">
          <button
            className="icon"
            aria-label="Bulan sebelumnya"
            onClick={() => shift(-1)}
          >
            <ChevronLeft size={16} />
          </button>
          <strong>
            {new Intl.DateTimeFormat("id-ID", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }).format(start)}
          </strong>
          <button
            className="icon"
            aria-label="Bulan berikutnya"
            onClick={() => shift(1)}
          >
            <ChevronRight size={16} />
          </button>
          <button className="secondary" onClick={() => select(today)}>
            Hari ini
          </button>
        </div>
      }
    >
      <div className="calendar-layout">
        <div className="month-grid">
          {["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"].map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: (start.getUTCDay() + 6) % 7 }, (_, i) => (
            <span key={"blank" + i} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const date = month + "-" + String(i + 1).padStart(2, "0");
            const count = byDate.get(date)?.length ?? 0;
            return (
              <button
                key={date}
                aria-pressed={date === selected}
                aria-label={displayDate(date) + ", " + count + " sesi"}
                onClick={() => select(date)}
              >
                <b>{i + 1}</b>
                {count > 0 && <small>{count} sesi</small>}
              </button>
            );
          })}
        </div>
        <div className="calendar-sessions">
          <strong>{displayDate(selected)}</strong>
          {daily.length ? (
            daily.map((l) => (
              <button
                key={l.id}
                className="lesson-row"
                onClick={() => open(l.id)}
              >
                <b>{l.time}</b>
                <span className="row-main">
                  <strong>{l.groupName || l.program}</strong>
                  <small>
                    {l.coach} · {l.location}
                  </small>
                </span>
                <span className="badge">
                  {reports
                    ? l.reportVersion
                      ? "Edit laporan"
                      : "Isi laporan"
                    : "Buka sesi"}
                </span>
              </button>
            ))
          ) : (
            <p>Belum ada sesi pada tanggal ini.</p>
          )}
        </div>
      </div>
    </Panel>
  );
}
