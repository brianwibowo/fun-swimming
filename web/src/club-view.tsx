import { Dialog } from "./dialog";
import { RemoveButton } from "./roster-removal";
import { ServiceCatalog } from "./service-catalog";
import { Form, Field, type ButtonTone } from "./forms";
import { PaginatedList } from "./pagination";
import { TableFilters, options, FilterViews } from "./table-filters";
import { exportCsv } from "./export";
import { useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  Users,
  CheckSquare,
  UserRound,
  Layers,
  CalendarDays,
  WalletCards,
  CreditCard,
  Settings,
  LayoutGrid,
  ArrowRight,
} from "lucide-react";
import { dayInJakarta, statuses, type Status } from "../../shared/workflow";
import {
  api,
  displayDate,
  memberNumber,
  rupiah,
  type Desk,
  type Pass,
  type Lesson,
  type Student,
} from "./model";

export const pages = {
  dashboard: {
    name: "Dashboard",
    icon: LayoutGrid,
    description: "",
  },
  students: {
    name: "Data Murid",
    icon: Users,
    description: "Kelola profil siswa, wali, kelompok, dan status keanggotaan.",
  },
  coaches: {
    name: "Data Pelatih",
    icon: UserRound,
    description: "Kelola profil, lisensi, dan penugasan pelatih FSC.",
  },
  lessons: {
    name: "Jadwal & Sesi",
    icon: CalendarDays,
    description: "Kelola jenis layanan, pelatih, waktu, dan lokasi latihan.",
  },
  plans: {
    name: "Katalog Layanan",
    icon: Layers,
    description: "Kelola katalog program, harga, kapasitas, dan masa berlaku.",
  },
  finance: {
    name: "Keuangan",
    icon: WalletCards,
    description:
      "Kelola pembayaran, pengeluaran, dan honor pelatih.",
  },
  members: {
    name: "Keanggotaan",
    icon: CreditCard,
    description:
      "Pantau paket, sisa pertemuan, masa aktif, dan tindak lanjut perpanjangan.",
  },
  settings: {
    name: "Pengaturan",
    icon: Settings,
    description: "",
  },
};
export const sessionTabs = [
  { route: "lessons", label: "Kalender" },
  { route: "lessons/list", label: "Daftar pertemuan" },
  { route: "lessons/groups", label: "Grup latihan" },
  { route: "attendance", label: "Rekap kehadiran" },
  { route: "reports", label: "Perkembangan murid" },
] as const;
type MenuPage = keyof typeof pages;
export type Page = MenuPage | (typeof sessionTabs)[number]["route"];
export const groups: { label: string; pages: MenuPage[] }[] = [
  { label: "Ringkasan", pages: ["dashboard", "students", "coaches"] },
  { label: "Operasional", pages: ["lessons"] },
  { label: "Bisnis", pages: ["plans", "finance", "members"] },
  { label: "Pengaturan", pages: ["settings"] },
];
function shiftDay(day: string, offset: number) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
export function passStatus(
  p: Pick<Pass, "access" | "start" | "end" | "remaining">,
  today = dayInJakarta(),
  reminderDays = 7,
) {
  if (p.access === "frozen") return "Dibekukan";
  if (p.access === "expired") return "Kedaluwarsa";
  if (p.end && p.end < today) return "Kedaluwarsa";
  if (p.remaining === 0) return "Sesi habis";
  if (p.start > today) return "Belum mulai";
  if (p.remaining === 1 || (p.end && p.end <= shiftDay(today, reminderDays)))
    return "Segera berakhir";
  return "Aktif";
}
function active(p: Pass, today: string) {
  return (
    p.access === "active" &&
    p.remaining > 0 &&
    p.start <= today &&
    (!p.end || p.end >= today)
  );
}
export function Panel({
  title,
  sub,
  action,
  children,
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel">
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {sub && <small>{sub}</small>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}
export function StatusBadge({ label }: { label: string }) {
  const tone = ["Aktif", "Hadir", "Lunas", "Selesai", "Dibayar", "Dibaca"].includes(label)
    ? "good"
    : ["Kedaluwarsa", "Alpa", "Jatuh tempo"].includes(label)
      ? "danger"
      : ["Segera berakhir", "Sebagian", "Izin", "Belum dibayar"].includes(label)
        ? "warning"
        : "neutral";
  return (
    <span className="badge status-badge" data-tone={tone}>
      {label}
    </span>
  );
}
export function Table<T>({
  heads,
  rows,
  filters,
  children,
  empty,
}: {
  heads: string[];
  rows: T[];
  filters: string[];
  children: (row: T) => ReactNode;
  empty?: string;
}) {
  return (
    <PaginatedList rows={rows} filters={filters}>
      {(visible) => (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {heads.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.length ? (
                visible.map(children)
              ) : (
                <tr>
                  <td colSpan={heads.length} className="no-rows">
                    {empty ?? "Belum ada data."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </PaginatedList>
  );
}
export const shortButton = (
  label: string,
  action: () => void,
  tone?: ButtonTone | "primary",
) => (
  <button
    className={tone === "primary" ? "primary" : "secondary"}
    data-tone={tone === "primary" ? undefined : tone}
    onClick={action}
  >
    {label}
  </button>
);
type Metric = {
  name: string;
  value: string | number;
  icon: typeof Users;
  selected?: boolean;
  go?: () => void;
};
export function Metrics({
  items,
  details = false,
}: {
  items: Metric[];
  details?: boolean;
}) {
  return (
    <div className="stats">
      {items.map(({ name, value, icon: Icon, selected, go }) => {
        const content = (
          <>
            <span className="stat-top">
              <span className="metric-icon">
                <Icon size={14} aria-hidden="true" />
              </span>
              <span className="stat-label">{name}</span>
              {selected !== undefined && (
                <Check size={15} strokeWidth={2.5} className="metric-check" aria-hidden="true" />
              )}
              {details && go && (
                <ChevronRight
                  size={16}
                  className="metric-details"
                  aria-hidden="true"
                />
              )}
            </span>
            <strong className={typeof value === "string" && value.includes("Rp") ? "metric-amount" : undefined}>
              {value}
            </strong>
          </>
        );
        return go ? (
          <button
            type="button"
            key={name}
            className="stat"
            aria-label={`Lihat ${name}, ${value}`}
            aria-pressed={selected}
            onClick={go}
          >
            {content}
          </button>
        ) : (
          <section className="stat" key={name}>
            {content}
          </section>
        );
      })}
    </div>
  );
}
export function StudentsTable({
  filters,
  desk,
  items,
  open,
  remove,
}: {
  desk: Desk;
  filters: string[];
  items: Student[];
  open: (id: number) => void;
  remove?: (id: number) => void;
}) {
  return (
    <Table
      rows={items}
      filters={filters}
      heads={[
        "Murid",
        "Kelas / kelompok",
        "Jadwal",
        "Pelatih",
        "Kehadiran",
        "Keanggotaan",
        ...(remove ? ["Aksi"] : []),
      ]}
      empty={!items.length ? "Belum ada murid yang cocok." : undefined}
    >
      {(s) => {
        const lesson = desk.lessons.find((l) =>
          l.bookings.some((b) => b.studentId === s.id),
        );
        const booking = lesson?.bookings.find((b) => b.studentId === s.id);
        const currentGroups = desk.swimGroups.filter((g) =>
          g.members.some((m) => m.studentId === s.id),
        );
        const passes = desk.passes.filter((p) => p.studentId === s.id);
        const p = passes.find((p) => active(p, dayInJakarta())) ?? passes[0];
        return (
          <tr key={s.id}>
            <td>
              <button className="student-cell" onClick={() => open(s.id)}>
                <span className="avatar">
                  {s.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")}
                </span>
                <span>
                  <b>{s.name}</b>
                  <small>{memberNumber(s)}</small>
                </span>
              </button>
            </td>
            <td>
              {currentGroups.length ? currentGroups.map((g) => (
                <div key={g.id}>{g.program}<small>{g.name}</small></div>
              )) : (
                <>
                  {lesson?.program ?? p?.program ?? s.importInfo?.program ?? "—"}
                  <small>{s.importInfo?.groupName}</small>
                </>
              )}
            </td>
            <td>{lesson ? displayDate(lesson.date) : s.importInfo?.trainingDay || "—"}</td>
            <td>{lesson ? lesson.coach : s.importInfo?.coach || "—"}</td>
            <td>{booking ? statuses[booking.status] : "—"}</td>
            <td>
              <StatusBadge
                label={
                  p
                    ? passStatus(p, dayInJakarta(), desk.settings.reminderDays)
                    : s.importInfo?.membership
                      ? s.importInfo.membership + " (impor)"
                      : "Belum ada paket"
                }
              />
            </td>
            {remove && (
              <td>
                <RemoveButton name={"murid " + s.name} onClick={() => remove(s.id)} />
              </td>
            )}
          </tr>
        );
      }}
    </Table>
  );
}
const weekday = new Intl.DateTimeFormat("id-ID", {
  weekday: "short",
  timeZone: "UTC",
});
const activityTime = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Jakarta",
});

function recorded(l: Lesson) {
  return l.bookings.filter((b) =>
    ["present", "absent", "excused"].includes(b.status),
  );
}
function AttendanceTrend({
  lessons,
  today,
}: {
  lessons: Lesson[];
  today: string;
}) {
  const [period, choose] = useState("Mingguan");
  const weekly = period === "Mingguan";
  const buckets = Array.from({ length: weekly ? 7 : 6 }, (_, i) => {
    const date = weekly
      ? shiftDay(today, i - 6)
      : new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 6 + i, 1))
          .toISOString()
          .slice(0, 7);
    const rows = lessons
      .filter((l) => l.date.startsWith(date) && l.date <= today)
      .flatMap(recorded);
    const present = rows.filter((b) => b.status === "present").length;
    const label = weekly
      ? weekday.format(new Date(date))
      : new Intl.DateTimeFormat("id-ID", {
          month: "short",
          timeZone: "UTC",
        }).format(new Date(date + "-01"));
    return {
      date,
      label,
      present,
      count: rows.length,
      percent: rows.length ? Math.round((100 * present) / rows.length) : null,
    };
  });
  const count = buckets.reduce((n, b) => n + b.count, 0),
    present = buckets.reduce((n, b) => n + b.present, 0);
  return (
    <Panel
      title="Tren Kehadiran"
      action={
        <FilterViews
          label="Periode tren"
          views={["Mingguan", "Bulanan"]}
          value={period}
          change={choose}
        />
      }
    >
      <div className="trend-summary">
        <small>Rata-rata kehadiran</small>
        <strong>
          {count ? Math.round((100 * present) / count) + "%" : "—"}
        </strong>
      </div>
      <ol
        className="attendance-week"
        style={{ gridTemplateColumns: "repeat(" + buckets.length + ",1fr)" }}
      >
        {buckets.map((b) => (
          <li
            key={b.date}
            title={
              b.count
                ? b.present + " hadir dari " + b.count + " tercatat"
                : "Belum ada absensi"
            }
          >
            <span>{b.percent == null ? "—" : b.percent + "%"}</span>
            <div className="attendance-track">
              <i style={{ height: (b.percent ?? 0) + "%" }} />
            </div>
            <small>{b.label}</small>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
function Composition({
  passes,
  today,
  go,
}: {
  passes: Pass[];
  today: string;
  go: () => void;
}) {
  const groups = new Map<number, string>();
  for (const p of passes)
    if (active(p, today) && !groups.has(p.studentId))
      groups.set(
        p.studentId,
        p.program.startsWith("Privat")
          ? "Murid privat"
          : p.program === "Grup Anak"
            ? "Grup anak"
            : p.program === "Grup Dewasa"
              ? "Grup dewasa"
              : "Program lainnya",
      );
  let at = 0;
  const categories = [
    "Murid privat",
    "Grup anak",
    "Grup dewasa",
    "Program lainnya",
  ]
    .map((name, i) => ({
      name,
      n: [...groups.values()].filter((x) => x === name).length,
      color: ["#2457ca", "#81a6ee", "#a2b5da", "#c2a5e9"][i],
    }))
    .filter((c) => c.n || c.name !== "Program lainnya");
  const slices = categories
    .filter((c) => c.n)
    .map((c) => {
      const from = at;
      at += (c.n / groups.size) * 100;
      return c.color + " " + from + "% " + at + "%";
    });
  return (
    <Panel title="Komposisi Murid" action={shortButton("Lihat murid", go)}>
      <div className="composition">
        <div
          className="donut"
          style={{
            background: slices.length
              ? "conic-gradient(" + slices.join(",") + ")"
              : undefined,
          }}
        >
          <div>
            <b>{groups.size}</b>
            <small>murid aktif</small>
          </div>
        </div>
        <ul>
          {categories.map((c) => (
            <li key={c.name}>
              <i style={{ background: c.color }} />
              {c.name}
              <b>{c.n}</b>
              <span className="composition-meter">
                <i
                  style={{
                    width: (100 * c.n) / (groups.size || 1) + "%",
                    background: c.color,
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
export function Dashboard({
  desk,
  openLesson,
  openStudent,
  nav,
  createLesson,
}: {
  desk: Desk;
  openLesson: (id: number) => void;
  openStudent: (id: number) => void;
  nav: (page: Page) => void;
  createLesson: () => void;
}) {
  const { lessons, students, coaches, passes } = desk;
  const today = dayInJakarta();
  const todaysRecords = lessons
    .filter((l) => l.date === today)
    .flatMap(recorded);
  const activities = desk.activities ?? [];
  const now = Date.now();
  const ordered = [...lessons].sort((a, b) =>
    (a.date + a.time).localeCompare(b.date + b.time),
  );
  const pending: Lesson[] = [];
  const agenda: Lesson[] = [];
  for (const lesson of ordered) {
    const start = new Date(
      lesson.date + "T" + lesson.time + ":00+07:00",
    ).getTime();
    if (start <= now && lesson.bookings.some((b) => b.status === "scheduled")) {
      pending.push(lesson);
    } else if (start + lesson.duration * 60000 > now && agenda.length < 5) {
      agenda.push(lesson);
    }
  }
  return (
    <div className="dashboard-agenda">
      <Metrics
        details
        items={[
          {
            name: "Total murid aktif",
            value: new Set(
              passes.filter((p) => active(p, today)).map((p) => p.studentId),
            ).size,
            icon: Users,
            go: () => nav("students"),
          },
          {
            name: "Total pelatih",
            value: coaches.length,
            icon: UserRound,
            go: () => nav("coaches"),
          },
          {
            name: "Sesi latihan hari ini",
            value: lessons.filter((l) => l.date === today).length,
            icon: CalendarDays,
            go: () => nav("lessons"),
          },
          {
            name: "Kehadiran hari ini",
            value: todaysRecords.length
              ? new Intl.NumberFormat("id-ID", {
                  style: "percent",
                  maximumFractionDigits: 1,
                }).format(
                  todaysRecords.filter((b) => b.status === "present").length /
                    todaysRecords.length,
                )
              : "—",
            icon: CheckSquare,
            go: () => nav("attendance"),
          },
        ]}
      />
      {pending.length > 0 && (
        <details className="agenda-pending">
          <summary>
            <CheckSquare size={16} />
            <span>{pending.length} pertemuan perlu absensi</span>
            <ChevronRight size={15} className="agenda-chevron" />
          </summary>
          <ul>
            {pending.map((l) => (
              <li key={l.id}>
                <button onClick={() => openLesson(l.id)}>
                  <span>
                    <strong>{l.groupName || l.program}</strong>
                    <small>
                      {displayDate(l.date)} · {l.time} WIB · {l.coach}
                    </small>
                  </span>
                  <span className="agenda-action">Catat</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="dashboard-panels">
        <Composition passes={passes} today={today} go={() => nav("students")} />
        <AttendanceTrend lessons={lessons} today={today} />
      </div>
      <div className="dashboard-panels">
        <section className="panel agenda-panel">
          <header>
            <h2>Jadwal Berikutnya</h2>
            {lessons.length > 0 && (
              <button className="agenda-link" onClick={() => nav("lessons")}>
                Semua jadwal <ArrowRight size={14} />
              </button>
            )}
          </header>
          {agenda.length ? (
            <ul>
              {agenda.map((l) => (
                <li key={l.id}>
                  <button onClick={() => openLesson(l.id)}>
                    <span className="agenda-time">
                      <strong>{l.time}</strong>
                      <small>{displayDate(l.date)}</small>
                    </span>
                    <span className="agenda-class">
                      <strong>{l.groupName || l.program}</strong>
                      <small>
                        {l.coach} · {l.location}
                      </small>
                    </span>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="agenda-empty">
              <CalendarDays size={22} aria-hidden="true" />
              <p>Belum ada jadwal latihan berikutnya.</p>
              {shortButton("Buat pertemuan", createLesson, "primary")}
            </div>
          )}
        </section>
        <Panel title="Aktivitas Terbaru">
          <div className="portal-list">
            {activities.length ? (
              activities.map((a) => (
                <div key={a.id}>
                  <strong>
                    {a.booking.student.name} · {statuses[a.after]}
                  </strong>
                  <p>
                    {a.booking.lesson.program} ·{" "}
                    {activityTime.format(new Date(a.at))} WIB
                  </p>
                </div>
              ))
            ) : (
              <p>Belum ada perubahan absensi.</p>
            )}
          </div>
        </Panel>
      </div>
      <Panel
        title="Murid Terbaru"
        action={shortButton("Lihat semua", () => nav("students"))}
      >
        <StudentsTable
          filters={[]}
          desk={desk}
          items={students.slice(0, 5)}
          open={openStudent}
        />
      </Panel>
    </div>
  );
}
export function AttendancePage({
  desk,
  open,
}: {
  desk: Desk;
  open: (id: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(""),
    [kind, setKind] = useState("Murid"),
    [date, setDate] = useState("");
  const rows = desk.lessons
    .filter((l) => (kind !== "Pelatih" || l.coachId != null) && (!date || l.date === date))
    .flatMap((l) =>
      kind === "Pelatih"
        ? [
            {
              l,
              b: {
                id: l.id,
                status: l.coachAttendance,
                student: { name: l.coach },
              },
            },
          ]
        : l.bookings.map((b) => ({ l, b })),
    );
  const labels: Partial<Record<Status, string>> = {
    present: "Hadir",
    excused: "Izin",
    absent: "Alpa",
    scheduled: "Belum dicatat",
  };
  const filtered = rows.filter(
    ({ b, l }) =>
      (!status || b.status === status) &&
      [b.student.name, l.program, l.groupName, l.coach]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Metrics
        items={Object.entries(labels).map(([key, name]) => ({
          name,
          value: rows.filter(({ b }) => b.status === key).length,
          icon: CheckSquare,
          selected: status === key,
          go: () => setStatus(status === key ? "" : key),
        }))}
      />
      <Panel
        title="Rekap kehadiran"
        sub="Pilih murid atau pelatih untuk memeriksa absensi per sesi."
      >
        <TableFilters
          hint={
            kind === "Murid"
              ? "Cari murid, kelas, atau pelatih"
              : "Cari pelatih atau kelas"
          }
          search={query}
          changeSearch={setQuery}
          views={
            <FilterViews
              label="Jenis kehadiran"
              views={["Murid", "Pelatih"]}
              value={kind}
              change={setKind}
            />
          }
          fields={[
            {
              label: "Status kehadiran",
              all: "Semua status",
              value: status,
              change: setStatus,
              options: Object.entries(statuses).map(([value, label]) => ({
                value,
                label,
              })),
            },
            {
              label: "Tanggal latihan",
              type: "date",
              value: date,
              change: setDate,
            },
          ]}
          count={filtered.length}
          unit="catatan"
          onExport={() =>
            exportCsv(
              "kehadiran",
              ["Tanggal", "Waktu", "Nama", "Kelas", "Pelatih", "Status"],
              filtered.map(({ l, b }) => [
                l.date,
                l.time,
                b.student.name,
                l.program,
                l.coach,
                statuses[b.status],
              ]),
            )
          }
        />
        <Table
          rows={filtered}
          filters={[kind, query, status, date]}
          heads={[
            "Waktu",
            kind === "Murid" ? "Nama murid" : "Nama pelatih",
            "Kelas",
            "Pelatih",
            "Status",
            "Aksi",
          ]}
          empty={
            !filtered.length
              ? "Belum ada absensi untuk pilihan ini."
              : undefined
          }
        >
          {({ b, l }) => (
            <tr key={b.id}>
              <td>
                {displayDate(l.date)} · {l.time}
              </td>
              <td>{b.student.name}</td>
              <td>{l.program}</td>
              <td>{l.coach}</td>
              <td>
                <StatusBadge label={statuses[b.status]} />
              </td>
              <td>{shortButton("Ubah", () => open(l.id), "accent")}</td>
            </tr>
          )}
        </Table>
      </Panel>
    </>
  );
}
export function Catalog({
  desk,
  edit,
  issue,
}: {
  desk: Desk;
  edit: (id: number) => void;
  issue: (id: number) => void;
}) {
  return <ServiceCatalog plans={desk.plans} edit={edit} issue={issue} />;
}
export function Membership({
  desk,
  open,
  remove,
  renew,
  refresh,
}: {
  desk: Desk;
  refresh: (msg: string) => Promise<void>;
  open: (id: number) => void;
  renew: (id: number, passId: number) => void;
  remove: (id: number) => void;
}) {
  const [reminder, showReminder] = useState(false);
  const [editing, edit] = useState<Pass | null>(null);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const names = new Map(desk.students.map((s) => [s.id, s.name]));
  const items = desk.passes.filter(
    (p) =>
      (!filter ||
        passStatus(p, dayInJakarta(), desk.settings.reminderDays) === filter) &&
      [p.name, names.get(p.studentId)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <Metrics
        items={["Aktif", "Segera berakhir", "Kedaluwarsa", "Sesi habis"].map(
          (name) => ({
            name,
            value: desk.passes.filter(
              (p) =>
                passStatus(p, dayInJakarta(), desk.settings.reminderDays) ===
                name,
            ).length,
            icon: CreditCard,
            selected: filter === name,
            go: () => setFilter(filter === name ? "" : name),
          }),
        )}
      />
      {reminder && (
        <Dialog title="Atur pengingat" close={() => showReminder(false)}>
          <div>
            <Form
              label="Simpan pengingat"
              submit={async (v) => {
                await api("settings/reminders", "PUT", {
                  reminderDays: +v.days,
                  reminderChannel: v.channel,
                });
                await refresh("Pengingat diperbarui.");
                showReminder(false);
              }}
            >
              <Field label="Ingatkan berapa hari sebelum paket berakhir?">
                <input
                  type="number"
                  min={1}
                  max={90}
                  name="days"
                  defaultValue={desk.settings.reminderDays}
                  required
                />
              </Field>
              <Field label="Kanal notifikasi">
                <select
                  name="channel"
                  defaultValue={desk.settings.reminderChannel}
                >
                  <option value="dashboard">Notifikasi dashboard</option>
                  <option value="email">Email (simulasi)</option>
                  <option value="whatsapp">WhatsApp (simulasi)</option>
                </select>
              </Field>
            </Form>
          </div>
        </Dialog>
      )}
      {editing && (
        <Dialog
          title={
            (editing.access === "active"
              ? "Bekukan paket"
              : "Buka kembali paket") +
            " · " +
            names.get(editing.studentId)
          }
          close={() => edit(null)}
        >
          <div>
            <Form
              key={editing.id}
              tone={editing.access === "active" ? "warning" : "success"}
              label={
                editing.access === "active"
                  ? "Bekukan paket"
                  : "Aktifkan kembali"
              }
              submit={async (v) => {
                const access =
                  editing.access === "active" ? "frozen" : "active";
                await api("passes/" + editing.id + "/access", "PUT", {
                  access,
                  end: v.end || undefined,
                });
                await refresh(
                  access === "frozen"
                    ? "Paket dibekukan."
                    : "Paket aktif kembali.",
                );
                edit(null);
              }}
            >
              <p>
                {editing.name} · Sisa {editing.remaining} sesi
              </p>
              {editing.access === "active" ? (
                <p>
                  Bekukan setelah izin atau pindah jadwal dikonfirmasi lewat
                  chat.
                </p>
              ) : editing.end && editing.end < dayInJakarta() ? (
                <Field label="Tanggal akhir jika masa aktif sudah habis">
                  <input
                    type="date"
                    name="end"
                    min={dayInJakarta()}
                    required={editing.access === "expired"}
                  />
                </Field>
              ) : null}
            </Form>
          </div>
        </Dialog>
      )}
      <Panel
        action={shortButton(
          "Atur pengingat",
          () => showReminder(true),
          "accent",
        )}
        title="Daftar keanggotaan"
      >
        <TableFilters
          hint="Cari nama murid atau paket"
          search={query}
          changeSearch={setQuery}
          fields={[
            {
              label: "Status keanggotaan",
              all: "Semua status",
              value: filter,
              change: setFilter,
              options: options([
                "Aktif",
                "Segera berakhir",
                "Kedaluwarsa",
                "Sesi habis",
                "Belum mulai",
                "Dibekukan",
              ]),
            },
          ]}
          count={items.length}
          unit="keanggotaan"
        />
        <Table
          rows={items}
          filters={[query, filter]}
          heads={[
            "Murid",
            "Paket",
            "Masa berlaku",
            "Sisa sesi",
            "Status",
            "Aksi",
          ]}
          empty={
            !items.length ? "Belum ada paket untuk pilihan ini." : undefined
          }
        >
          {(p) => (
            <tr key={p.id}>
              <td>
                <button className="link" onClick={() => open(p.studentId)}>
                  {names.get(p.studentId)}
                </button>
              </td>
              <td>{p.name}</td>
              <td>
                {displayDate(p.start)}
                <small>
                  {p.end ? "s.d. " + displayDate(p.end) : "Tanpa batas akhir"}
                </small>
              </td>
              <td>
                <span className="balance-value">
                  {p.remaining} / {p.credits}
                </span>
                <progress
                  className="balance-bar"
                  aria-label="Sisa sesi"
                  value={p.remaining}
                  max={p.credits}
                />
              </td>
              <td>
                <StatusBadge
                  label={passStatus(
                    p,
                    dayInJakarta(),
                    desk.settings.reminderDays,
                  )}
                />
              </td>
              <td>
                <div className="row-actions">
                  {shortButton(
                    "Perpanjang",
                    () => renew(p.studentId, p.id),
                    "accent",
                  )}
                  {(p.access !== "active" ||
                    (p.remaining > 0 && (!p.end || p.end >= dayInJakarta()))) &&
                    shortButton(
                      p.access === "active" ? "Bekukan" : "Buka kembali",
                      () => edit(p),
                      p.access === "active" ? "warning" : "success",
                    )}
                  <RemoveButton
                    name={"keanggotaan " + names.get(p.studentId) + " · " + p.name + " #" + p.id}
                    onClick={() => remove(p.id)}
                  />
                </div>
              </td>
            </tr>
          )}
        </Table>
      </Panel>
    </>
  );
}
