import { useState } from "react";
import { CalendarDays, Users, Clock } from "lucide-react";
import { dayInJakarta, statuses } from "../../shared/workflow";
import { displayDate, lessonReportStatus, type Lesson } from "./model";
import { LessonCalendar } from "./lesson-calendar";
import { Panel, Table, Metrics, shortButton } from "./club-view";
import { Attendance } from "./forms";
import { ReportForm } from "./operations";
import { ProgressReview } from "./progress-review";
import { FilterViews, TableFilters } from "./table-filters";

const sessionViews = [
  "Jadwal",
  "Kalender",
  "Rekap kehadiran",
  "Perkembangan murid",
];
const routes = ["lessons", "calendar", "attendance", "reports"];

function AttendanceRecap({
  lessons,
  open,
}: {
  lessons: Lesson[];
  open: (id: number) => void;
}) {
  const [query, search] = useState(""),
    [status, filter] = useState("");
  const rows = lessons
    .flatMap((l) => [
      {
        l,
        key: "c" + l.id,
        kind: "Pelatih",
        name: l.coach,
        status: l.coachAttendance,
      },
      ...l.bookings.map((b) => ({
        l,
        key: "b" + b.id,
        kind: "Murid",
        name: b.student.name,
        status: b.status,
      })),
    ])
    .filter(
      (r) =>
        (!status || r.status === status) &&
        [r.name, r.l.program, r.l.groupName]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    );
  return (
    <Panel title="Rekap kehadiran">
      <TableFilters
        hint="Cari nama atau kelas"
        search={query}
        changeSearch={search}
        fields={[
          {
            label: "Status",
            all: "Semua status",
            value: status,
            change: filter,
            options: Object.entries(statuses).map(([value, label]) => ({
              value,
              label,
            })),
          },
        ]}
        count={rows.length}
        unit="entri"
      />
      <Table
        rows={rows}
        filters={[query, status]}
        heads={["Jenis", "Waktu / sesi", "Nama", "Status", "Aksi"]}
        empty="Belum ada sesi yang sesuai."
      >
        {(r) => (
          <tr key={r.key}>
            <td>{r.kind}</td>
            <td>
              {displayDate(r.l.date)} · {r.l.time}
              <small>{r.l.groupName || r.l.program}</small>
            </td>
            <td>{r.name}</td>
            <td>{statuses[r.status]}</td>
            <td>{shortButton("Buka sesi", () => open(r.l.id), "accent")}</td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}

function SessionList({
  lessons,
  open,
}: {
  lessons: Lesson[];
  open: (id: number) => void;
}) {
  const [query, search] = useState(""),
    [date, filter] = useState("");
  const rows = lessons
    .filter(
      (l) =>
        (!date || l.date === date) &&
        [
          l.program,
          l.groupName,
          l.location,
          ...l.bookings.map((b) => b.student.name),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.time.localeCompare(b.time),
    );
  return (
    <Panel title="Daftar sesi">
      <TableFilters
        hint="Cari kelas, lokasi, atau murid"
        search={query}
        changeSearch={search}
        fields={[
          {
            label: "Tanggal latihan",
            type: "date",
            value: date,
            change: filter,
          },
        ]}
        count={rows.length}
        unit="sesi"
      />
      <Table
        rows={rows}
        filters={[query, date]}
        heads={["Kelas", "Waktu", "Peserta", "Laporan"]}
        empty="Belum ada sesi yang sesuai."
      >
        {(l) => (
          <tr key={l.id}>
            <td>
              <button type="button" className="link session-name"
                aria-label={"Buka sesi " + (l.groupName || l.program)}
                onClick={() => open(l.id)}>
                {l.groupName || l.program}
              </button>
              <small>{l.location}</small>
            </td>
            <td>
              {displayDate(l.date)} · {l.time}
            </td>
            <td>
              {l.bookings
                .filter((b) => !b.replacement)
                .map((b) => b.student.name)
                .join(", ") || "—"}
            </td>
            <td>{lessonReportStatus(l)}</td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}

export function CoachView({
  page,
  lessons,
  saved,
  nav,
}: {
  page: string;
  lessons: Lesson[];
  saved: (msg: string) => Promise<void>;
  nav: (route: string) => void;
}) {
  const open = (id: number) => nav("lessons/" + id);
  const [, sessionId, step, bookingId] = page.split("/");
  if (sessionId) {
    const selected = lessons.find((l) => l.id === Number(sessionId));
    if (!selected)
      return (
        <Panel title="Sesi tidak tersedia">
          {shortButton("Kembali ke jadwal", () => nav("lessons"))}
        </Panel>
      );
    const report = step === "laporan";
    return (
      <Panel
        title={selected.groupName || selected.program}
        sub={
          displayDate(selected.date) +
          " · " +
          selected.time +
          " WIB · " +
          selected.location
        }
        action={shortButton("Kembali ke jadwal", () => nav("lessons"))}
      >
        <div className="user-form" key={selected.id}>
          <FilterViews
            label="Detail sesi"
            views={["Kehadiran", "Laporan latihan"]}
            value={report ? "Laporan latihan" : "Kehadiran"}
            change={(view) => {
              const tab =
                view === "Laporan latihan" ? "/laporan" : "/kehadiran";
              nav(
                "lessons/" +
                  selected.id +
                  tab +
                  (bookingId ? "/" + bookingId : ""),
              );
            }}
          />
          <div hidden={report}>
            <Attendance lesson={selected} refresh={saved} />
          </div>
          <div hidden={!report}>
            <ReportForm
              bookingId={bookingId ? Number(bookingId) : undefined}
              selectBooking={(id) => nav("lessons/" + selected.id + "/laporan/" + id)}
              lesson={selected}
              active={report}
              saved={() => saved("")}
            />
          </div>
        </div>
      </Panel>
    );
  }
  const rows = lessons.flatMap((l) =>
    l.bookings.filter((b) => !b.replacement).map((b) => ({ l, b })),
  );
  const students = Array.from(
    new Map([...rows].reverse().map((r) => [r.b.studentId, r])).values(),
  );
  if (page === "dashboard") {
    const today = dayInJakarta();
    const upcoming = lessons
      .filter((l) => l.date >= today)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const daily = upcoming.filter((l) => l.date === today);
    const sessions = daily.length ? daily : upcoming.slice(0, 1);
    return (
      <div className="role-stack">
        <Metrics
          items={[
            { name: "Sesi hari ini", value: daily.length, icon: CalendarDays },
            {
              name: "Murid binaan",
              value: students.length,
              icon: Users,
              go: () => nav("reports"),
            },
            {
              name: "Absensi murid tertunda hari ini",
              value: rows.filter(
                ({ l, b }) => l.date === today && b.status === "scheduled",
              ).length,
              icon: Clock,
            },
          ]}
        />
        <Panel
          title={daily.length ? "Sesi hari ini" : "Sesi berikutnya"}
          sub={sessions.length ? displayDate(sessions[0].date) : undefined}
          action={shortButton("Semua sesi", () => nav("lessons"))}
        >
          <div className="portal-list">
            {sessions.length ? (
              sessions.map((l) => (
                <button
                  key={l.id}
                  className="lesson-row"
                  onClick={() => open(l.id)}
                >
                  <b>{l.time}</b>
                  <span className="row-main">
                    <strong>{l.groupName || l.program}</strong>
                    <small>
                      {l.location} ·{" "}
                      {l.bookings.filter((b) => !b.replacement).length} peserta
                    </small>
                  </span>
                  <span className="badge">Buka sesi</span>
                </button>
              ))
            ) : (
              <p>Belum ada jadwal mengajar berikutnya.</p>
            )}
          </div>
        </Panel>
      </div>
    );
  }
  return (
    <div className="role-stack">
      <FilterViews
        label="Tampilan sesi"
        views={sessionViews}
        value={sessionViews[routes.indexOf(page)]}
        change={(view) => nav(routes[sessionViews.indexOf(view)])}
      />
      {page === "lessons" && <SessionList lessons={lessons} open={open} />}
      {page === "calendar" && <LessonCalendar lessons={lessons} open={open} />}
      {page === "attendance" && (
        <AttendanceRecap lessons={lessons} open={open} />
      )}
      {page === "reports" && (
        <>
          <ProgressReview
            lessons={lessons}
            openReport={(id, bookingId) =>
              nav("lessons/" + id + "/laporan/" + bookingId)
            }
          />
          <Panel title="Murid binaan">
            <Table
              rows={students}
              filters={[]}
              heads={[
                "Murid",
                "Kelas / kelompok",
                "Jadwal",
                "Kehadiran",
                "Paket",
              ]}
              empty="Belum ada murid yang terjadwal."
            >
              {({ l, b }) => (
                <tr key={b.studentId}>
                  <td>{b.student.name}</td>
                  <td>{l.groupName || l.program}</td>
                  <td>{displayDate(l.date)}</td>
                  <td>{statuses[b.status]}</td>
                  <td>{b.pass.name}</td>
                </tr>
              )}
            </Table>
          </Panel>
        </>
      )}
    </div>
  );
}
