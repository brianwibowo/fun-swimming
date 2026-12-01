import { ProgressReview } from "./progress-review";
import { useState } from "react";
import { CalendarDays, CheckSquare, Users, Clock } from "lucide-react";
import { dayInJakarta, statuses } from "../../shared/workflow";
import { displayDate, type Lesson } from "./model";
import { Panel, Table, Metrics, shortButton } from "./club-view";
import { Attendance, SelectAttendance } from "./forms";
import { ReportForm } from "./operations";
import { TableFilters } from "./table-filters";
export function CoachView({
  page,
  lessons,
  name,
  saved,
  nav,
}: {
  page: string;
  lessons: Lesson[];
  name: string;
  saved: (msg: string) => Promise<void>;
  nav: (page: "lessons" | "reports" | "attendance") => void;
}) {
  const [opened, open] = useState<number | null>(null),
    [q, search] = useState(""),
    [status, filter] = useState("");
  const [chooseLesson, setChooseLesson] = useState(false);
  const selected = lessons.find((l) => l.id === opened);
  const rows = lessons.flatMap((l) =>
    l.bookings.filter((b) => !b.replacement).map((b) => ({ l, b })),
  );
  const students = Array.from(
    new Map([...rows].reverse().map((r) => [r.b.studentId, r])).values(),
  );
  const table = (
    <Table
      rows={students}
      filters={[]}
      heads={["Murid", "Kelas / kelompok", "Jadwal", "Kehadiran", "Paket"]}
      empty="Murid muncul setelah didaftarkan pada sesi Anda."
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
  );
  const upcoming = lessons
    .filter((l) => l.date >= dayInJakarta())
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const schedule = (items: Lesson[]) => (
    <div className="portal-list">
      {items.length ? (
        items.map((l) => (
          <div key={l.id}>
            <strong>{l.groupName || l.program}</strong>
            <p>
              {displayDate(l.date)} · {l.time} WIB · {l.location}
            </p>
            <small>
              {l.bookings
                .filter((b) => !b.replacement)
                .map((b) => b.student.name)
                .join(", ") || "Belum ada peserta"}
            </small>
          </div>
        ))
      ) : (
        <p>Belum ada jadwal mengajar.</p>
      )}
    </div>
  );
  if (selected)
    return (
      <Panel
        title={
          (page === "reports" ? "Daily Progress Report" : "Absensi Sesi") +
          " · " +
          selected.program
        }
        action={shortButton("Kembali", () => open(null))}
      >
        <div className="user-form">
          {page === "reports" ? (
            <ReportForm
              lesson={selected}
              history={lessons}
              saved={async () => {
                await saved("Laporan tersimpan.");
                open(null);
              }}
            />
          ) : (
            <Attendance
              lesson={selected}
              refresh={async (msg) => {
                await saved(msg);
                open(null);
              }}
            />
          )}
        </div>
      </Panel>
    );
  if (page === "lessons")
    return (
      <Panel title="Jadwal Saya">
        {schedule(
          [...lessons].sort((a, b) =>
            (a.date + a.time).localeCompare(b.date + b.time),
          ),
        )}
      </Panel>
    );
  if (page === "reports")
    return (
      <>
        <Panel title="Murid Binaan">{table}</Panel>
        <ProgressReview lessons={lessons} />
        <Panel title="Laporan Pertemuan">
          <Table
            rows={lessons}
            filters={[]}
            heads={["Pertemuan", "Tanggal", "Evaluasi", ""]}
            empty="Belum ada pertemuan untuk dilaporkan."
          >
            {(l) => (
              <tr key={l.id}>
                <td>{l.groupName || l.program}</td>
                <td>{displayDate(l.date)}</td>
                <td>
                  {l.bookings
                    .filter((b) => b.progress)
                    .map((b) => b.student.name + " · " + b.progress)
                    .join("; ") || "Belum ada evaluasi"}
                </td>
                <td>
                  {shortButton(
                    l.reportVersion ? "Edit report" : "Isi report",
                    () => open(l.id),
                  )}
                </td>
              </tr>
            )}
          </Table>
        </Panel>
      </>
    );
  const presence = lessons
    .flatMap((l) => [
      {
        l,
        key: "c" + l.id,
        kind: "Pelatih",
        who: l.coach,
        status: l.coachAttendance,
      },
      ...l.bookings.map((b) => ({
        l,
        key: "b" + b.id,
        kind: "Murid",
        who: b.student.name,
        status: b.status,
      })),
    ])
    .filter(
      (r) =>
        (!status || r.status === status) &&
        (r.who + " " + r.l.program).toLowerCase().includes(q.toLowerCase()),
    );
  if (page === "attendance")
    return (
      <Panel
        title="Absensi Murid & Pelatih"
        action={shortButton(chooseLesson ? "Tutup" : "Input Kehadiran", () =>
          setChooseLesson(!chooseLesson),
        )}
      >
        {chooseLesson && (
          <div className="user-form">
            <SelectAttendance
              lessons={lessons}
              open={(id) => {
                setChooseLesson(false);
                open(id);
              }}
            />
          </div>
        )}
        <TableFilters
          hint="Cari nama atau kelas"
          search={q}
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
          count={presence.length}
          unit="entri"
        />
        <Table
          rows={presence}
          filters={[q, status]}
          heads={["Jenis", "Waktu / sesi", "Nama", "Status", ""]}
          empty="Belum ada sesi yang sesuai."
        >
          {(r) => (
            <tr key={r.key}>
              <td>{r.kind}</td>
              <td>
                {displayDate(r.l.date)} · {r.l.time}
                <small>{r.l.program}</small>
              </td>
              <td>{r.who}</td>
              <td>{statuses[r.status]}</td>
              <td>
                {shortButton(
                  r.status === "scheduled" ? "Catat hadir" : "Ubah status",
                  () => open(r.l.id),
                )}
              </td>
            </tr>
          )}
        </Table>
      </Panel>
    );
  return (
    <div className="role-stack">
      <section className="panel role-welcome">
        <div>
          <small>Area Pelatih</small>
          <h2>Halo, {name}</h2>
          <p>Jadwal, kehadiran, dan perkembangan murid binaan Anda.</p>
        </div>
        <span className="avatar">
          {name
            .split(" ")
            .slice(0, 2)
            .map((w) => w[0])
            .join("")}
        </span>
      </section>
      <Metrics
        items={[
          {
            name: "Murid yang dilatih",
            value: students.length,
            icon: Users,
            go: () => nav("reports"),
          },
          {
            name: "Kelompok / sesi",
            value: lessons.length,
            icon: CalendarDays,
            go: () => nav("lessons"),
          },
          {
            name: "Kehadiran tercatat",
            value: rows.filter((r) => r.b.status === "present").length,
            icon: CheckSquare,
            go: () => nav("attendance"),
          },
          {
            name: "Belum dicatat",
            value: rows.filter((r) => r.b.status === "scheduled").length,
            icon: Clock,
            go: () => nav("attendance"),
          },
        ]}
      />
      <div className="dashboard-panels">
        <Panel
          title="Jadwal Murid Binaan"
          action={shortButton("Semua jadwal", () => nav("lessons"))}
        >
          {schedule(upcoming.slice(0, 3))}
        </Panel>
        <Panel
          title="Ringkasan Kehadiran"
          action={shortButton("Buka kehadiran", () => nav("attendance"))}
        >
          <div className="portal-list">
            {rows.slice(0, 4).map(({ b, l }) => (
              <div key={b.id}>
                <strong>{b.student.name}</strong>
                <p>
                  {l.program} · {displayDate(l.date)} · {statuses[b.status]}
                </p>
              </div>
            ))}
            {!rows.length && <p>Belum ada kehadiran murid binaan.</p>}
          </div>
        </Panel>
      </div>
      <Panel
        title="Daftar Murid yang Dilatih"
        action={shortButton("Lihat report murid", () => nav("reports"))}
      >
        {table}
      </Panel>
    </div>
  );
}
