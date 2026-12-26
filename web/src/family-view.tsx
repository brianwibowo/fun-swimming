import { useCallback, useEffect, useState } from "react";
import {
  dayInJakarta,
  statuses,
  swimSkills,
  type Status,
  type SwimEvaluation,
} from "../../shared/workflow";
import {
  api,
  displayDate,
  memberNumber,
  type Pass,
  type Lesson,
} from "./model";
import { Panel, Table, passStatus, shortButton } from "./club-view";
import { Form, Field } from "./forms";
import { FilterViews } from "./table-filters";
import "./member-card.css";

type FamilyPass = Pick<
  Pass,
  | "id"
  | "name"
  | "program"
  | "credits"
  | "remaining"
  | "start"
  | "end"
  | "access"
>;
type FamilyBooking = {
  id: number;
  passId: number;
  status: Status;
  progress: string;
  reportedAt: string | null;
  evaluation: SwimEvaluation;
  confirmedAt: string | null;
  confirmBy: string | null;
  canCheckIn: boolean;
  version: number;
  lesson: Pick<
    Lesson,
    | "program"
    | "coach"
    | "date"
    | "time"
    | "location"
    | "material"
    | "duration"
    | "groupName"
    | "reportVersion"
  >;
};
export type FamilyStudent = {
  id: number;
  name: string;
  createdAt: string;
  passes: FamilyPass[];
  bookings: FamilyBooking[];
};
function current(p: FamilyPass, today: string) {
  return (
    p.access === "active" &&
    p.remaining > 0 &&
    p.start <= today &&
    (!p.end || p.end >= today)
  );
}
function startsAt(b: FamilyBooking) {
  return Date.parse(b.lesson.date + "T" + b.lesson.time + ":00+07:00");
}
function endsAt(b: FamilyBooking) {
  return b.confirmBy
    ? Date.parse(b.confirmBy)
    : startsAt(b) + b.lesson.duration * 60000;
}
function checkInMessage(b: FamilyBooking, passes: FamilyPass[]) {
  const pass = passes.find((p) => p.id === b.passId);
  if (
    !pass ||
    pass.access !== "active" ||
    pass.start > b.lesson.date ||
    (pass.end && pass.end < b.lesson.date)
  )
    return "Paket tidak aktif untuk sesi ini. Hubungi admin untuk meninjau jadwal.";
  if (!pass.remaining)
    return "Sesi paket sudah habis. Hubungi admin untuk mengganti paket pada jadwal ini.";
  return "Absensi belum tersedia.";
}

export function nextPortalRefresh(students: FamilyStudent[]) {
  const now = Date.now();
  let next = Date.parse(dayInJakarta() + "T00:00:00+07:00") + 86400000;
  for (const student of students) {
    for (const b of student.bookings) {
      if (b.status !== "scheduled") continue;
      for (const boundary of [startsAt(b), endsAt(b)])
        if (boundary > now && boundary < next) next = boundary;
    }
  }
  return next;
}
const views = ["Ringkasan", "Paket saya", "Riwayat & progres"] as const;
const routes = ["dashboard", "members", "history"];

function MemberCard({
  name,
  year,
  memberId,
  active,
  fallbackStatus,
}: {
  name: string;
  year: string;
  memberId: string;
  active: FamilyPass[];
  fallbackStatus: string;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  const programs = [...new Set(active.map((p) => p.program))];
  return (
    <div className="member-summary">
      <header className="role-welcome">
        <div>
          <small>Area Siswa / Wali</small>
          <h1>Halo, {name}!</h1>
          <p>Ringkasan kehadiran dan progres latihanmu.</p>
        </div>
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
      </header>
      <section
        className="member-card"
        aria-label="Kartu anggota Fun Swimming Course"
      >
        <header>
          <img src="/fsc-logo.webp" alt="Fun Swimming Course" />
          <span className="member-status">
            {active.length ? "Active Member" : fallbackStatus}
          </span>
        </header>
        <div className="member-details">
          <div>
            <small>Member ID</small>
            <h2>{memberId}</h2>
          </div>
          <dl className="member-fields">
            <div>
              <dt>Nama pemegang</dt>
              <dd>{name}</dd>
            </div>
            <div>
              <dt>Program aktif</dt>
              <dd>{programs.join(" · ") || "Belum ada"}</dd>
            </div>
          </dl>
          <div className="member-seal" aria-hidden="true">
            <b>FSC</b>
            <span>
              Swim
              <br />
              Member
            </span>
          </div>
        </div>
        <footer>
          <span>Kartu identitas anggota Fun Swimming Course</span>
          <strong>Member since {year}</strong>
        </footer>
      </section>
    </div>
  );
}

export function FamilyView({
  student,
  profiles,
  selectProfile,
  selectedBooking,
  view,
  nav,
  saved,
}: {
  student: FamilyStudent;
  profiles: FamilyStudent[];
  selectProfile: (id: number) => void;
  selectedBooking?: number;
  view: (typeof views)[number];
  nav: (route: string) => void;
  saved: (msg: string) => Promise<void>;
}) {
  const today = dayInJakarta();
  const [chosen, choose] = useState(0);
  const [historyPass, filterHistory] = useState(0);
  useEffect(() => {
    if (selectedBooking) filterHistory(0);
  }, [selectedBooking]);
  const active = student.passes.filter((p) => current(p, today));
  const pass =
    student.passes.find((p) => p.id === chosen) ||
    active[0] ||
    student.passes[0];
  const agenda = student.bookings
    .filter((b) => b.status === "scheduled" && endsAt(b) > Date.now())
    .sort((a, b) =>
      (a.lesson.date + a.lesson.time).localeCompare(
        b.lesson.date + b.lesson.time,
      ),
    );
  const requested = agenda.find((b) => b.id === selectedBooking);
  const currentSession = agenda.find((b) => b.canCheckIn);
  const sessions =
    currentSession && requested && currentSession !== requested
      ? [currentSession, requested]
      : [currentSession ?? requested ?? agenda[0]].filter(Boolean);
  const attendedToday = student.bookings.filter(
    (b) =>
      b.status === "present" &&
      (b.lesson.date === today ||
        (b.confirmedAt && dayInJakarta(new Date(b.confirmedAt)) === today)),
  );
  const bookings = student.bookings.filter(
    (b) => !historyPass || b.passId === historyPass,
  );
  const year = dayInJakarta(new Date(student.createdAt)).slice(0, 4);
  const memberId = memberNumber(student);
  return (
    <div className="family-view">
      <div className="family-toolbar">
        <FilterViews
          label="Beranda siswa"
          views={[...views]}
          value={view}
          change={(v) => nav(routes[views.findIndex((name) => name === v)])}
        />
        {profiles.length > 1 && (
          <Field label="Profil siswa">
            <select
              aria-label="Profil siswa"
              value={student.id}
              onChange={(e) => selectProfile(Number(e.target.value))}
            >
              {profiles.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {view !== "Ringkasan" && <h1>{view}</h1>}
      {view === "Ringkasan" && (
        <MemberCard
          name={student.name}
          memberId={memberId}
          year={year}
          active={active}
          fallbackStatus={
            student.passes.length
              ? passStatus(student.passes[0], today)
              : "Belum ada paket"
          }
        />
      )}
      {view === "Ringkasan" && (
        <div className="dashboard-panels">
          <Panel title="Jadwal dan kehadiran" sub={student.name}>
            <div className="portal-list">
              {sessions.map((nextSession) => (
                <div key={nextSession.id}>
                  <strong>
                    {nextSession.lesson.groupName || nextSession.lesson.program}
                  </strong>
                  <p>
                    {displayDate(nextSession.lesson.date)} ·{" "}
                    {nextSession.lesson.time} WIB ·{" "}
                    {nextSession.lesson.duration} menit
                  </p>
                  <small>
                    {nextSession.lesson.coach} · {nextSession.lesson.location}
                  </small>
                  {nextSession.canCheckIn ? (
                    <Form
                      label="Absen sesi ini"
                      tone="success"
                      submit={async () => {
                        await api(
                          "bookings/" + nextSession.id + "/check-in",
                          "POST",
                          { version: nextSession.version },
                        );
                        await saved(
                          "Absensi tercatat. Satu sesi paket terpakai.",
                        );
                      }}
                    />
                  ) : (
                    <p>{checkInMessage(nextSession, student.passes)}</p>
                  )}
                </div>
              ))}
              {attendedToday.map((b) => (
                <div key={b.id}>
                  <strong>{b.lesson.groupName || b.lesson.program}</strong>
                  <p>
                    {displayDate(b.lesson.date)} · {b.lesson.time} WIB
                  </p>
                  <span className="badge">Absensi tercatat</span>
                </div>
              ))}
              {!sessions.length && !attendedToday.length && (
                <p>Belum ada sesi terjadwal.</p>
              )}
            </div>
          </Panel>
          <Panel title="Paket aktif">
            <div className="portal-list">
              {active.map((p) => (
                <div key={p.id}>
                  <strong>{p.name}</strong>
                  <p>
                    {p.remaining} sesi tersisa
                    {p.end && " · Berakhir " + displayDate(p.end)}
                  </p>
                  {shortButton("Detail paket", () => {
                    choose(p.id);
                    nav("members");
                  })}
                </div>
              ))}
              {!active.length && <p>Belum ada paket aktif.</p>}
            </div>
          </Panel>
        </div>
      )}
      {view === "Paket saya" && (
        <Panel title={student.name} sub={"ID anggota · " + memberId}>
          <div className="portal-list">
            {student.passes.length > 1 && (
              <Field label="Paket">
                <select
                  aria-label="Paket"
                  value={pass?.id}
                  onChange={(e) => choose(Number(e.target.value))}
                >
                  {student.passes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · #{p.id}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {pass ? (
              <>
                <PackageDetails
                  pass={pass}
                  today={today}
                  bookings={student.bookings}
                />
                <div>
                  {shortButton("Lihat riwayat paket", () => {
                    filterHistory(pass.id);
                    nav("history");
                  })}
                </div>
              </>
            ) : (
              <p>Belum ada paket untuk siswa ini.</p>
            )}
          </div>
        </Panel>
      )}
      {view === "Riwayat & progres" && (
        <>
          <Panel title={"Riwayat kehadiran · " + student.name}>
            {!!student.passes.length && (
              <div className="portal-list">
                <Field label="Paket">
                  <select
                    aria-label="Paket"
                    value={historyPass}
                    onChange={(e) => {
                      filterHistory(Number(e.target.value));
                      if (selectedBooking) nav("history");
                    }}
                  >
                    <option value={0}>Semua paket</option>
                    {student.passes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · #{p.id}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
            <Table
              rows={bookings.filter((b) => b.status !== "scheduled")}
              filters={[String(student.id), String(historyPass)]}
              heads={["Tanggal", "Latihan", "Status"]}
              empty="Belum ada kehadiran tercatat."
            >
              {(b) => (
                <tr key={b.id}>
                  <td>{displayDate(b.lesson.date)}</td>
                  <td>{b.lesson.program}</td>
                  <td>{statuses[b.status]}</td>
                </tr>
              )}
            </Table>
          </Panel>
          <ProgressHistory
            student={student.name}
            bookings={bookings}
            selectedBooking={selectedBooking}
          />
        </>
      )}
    </div>
  );
}

function PackageDetails({
  pass,
  today,
  bookings,
}: {
  pass: FamilyPass;
  today: string;
  bookings: FamilyBooking[];
}) {
  const used = pass.credits - pass.remaining;
  const usage = Math.round((100 * used) / pass.credits);
  const firstActiveDay = today < pass.start ? pass.start : today;
  const daysRemaining = pass.end
    ? Math.max(
        0,
        Math.floor(
          (Date.parse(pass.end) - Date.parse(firstActiveDay)) / 86400000,
        ) + 1,
      )
    : null;
  const duration = pass.end
    ? Math.floor((Date.parse(pass.end) - Date.parse(pass.start)) / 86400000) + 1
    : null;
  const upcoming = bookings
    .filter(
      (b) =>
        b.passId === pass.id &&
        b.status === "scheduled" &&
        endsAt(b) > Date.now(),
    )
    .sort((a, b) =>
      (a.lesson.date + a.lesson.time).localeCompare(
        b.lesson.date + b.lesson.time,
      ),
    )[0]?.lesson;
  const coach =
    upcoming?.coach ||
    bookings.find(
      (b) => b.passId === pass.id && b.status === "present" && b.reportedAt,
    )?.lesson.coach;
  return (
    <>
      <div>
        <strong>
          {pass.name} · {passStatus(pass)}
        </strong>
        <p>
          {displayDate(pass.start)} –{" "}
          {pass.end ? displayDate(pass.end) : "Tanpa batas tanggal"}
        </p>
        {coach && <p>Pelatih · {coach}</p>}
        {upcoming && (
          <p>
            Sesi berikutnya · {displayDate(upcoming.date)} · {upcoming.time} WIB
            · {upcoming.location}
          </p>
        )}
      </div>
      <label>
        {pass.remaining} sesi tersisa dari {pass.credits}
        <progress max={100} value={usage} />
      </label>
      {pass.access === "active" &&
        daysRemaining !== null &&
        duration !== null && (
          <label>
            Masa aktif · {daysRemaining} hari tersisa
            <progress
              max={duration}
              value={Math.max(0, Math.min(duration, duration - daysRemaining))}
            />
          </label>
        )}
    </>
  );
}

function ProgressHistory({
  student,
  bookings,
  selectedBooking,
}: {
  student: string;
  bookings: FamilyBooking[];
  selectedBooking?: number;
}) {
  const scrollToReport = useCallback((entry: HTMLElement | null) => {
    entry?.scrollIntoView({ block: "center" });
  }, []);
  const reports = bookings
    .filter((b) => b.status === "present" && b.reportedAt)
    .sort((a, b) =>
      (b.lesson.date + b.lesson.time).localeCompare(
        a.lesson.date + a.lesson.time,
      ),
    );
  const scores = Object.entries(swimSkills).flatMap(([key, label]) => {
    const skill = key as keyof typeof swimSkills;
    const record = reports.find((b) => b.evaluation[skill] != null);
    return record ? [{ label, score: record.evaluation[skill]! }] : [];
  });
  return (
    <>
      <Panel
        title="Perkembangan renang"
        action={
          reports.length
            ? shortButton("Ekspor progres PDF", () => window.print(), "success")
            : undefined
        }
      >
        <div className="portal-list">
          {scores.map((row) => (
            <label key={row.label}>
              {row.label} · {row.score}%<progress max={100} value={row.score} />
            </label>
          ))}
          {!scores.length && <p>Belum ada nilai keterampilan.</p>}
        </div>
      </Panel>
      <Panel title="Laporan per pertemuan" sub={student}>
        <div className="portal-list">
          {reports.map((b) => (
            <article
              key={b.id}
              ref={b.id === selectedBooking ? scrollToReport : undefined}
              className={b.id === selectedBooking ? "inset" : undefined}
            >
              <h3>
                {displayDate(b.lesson.date)} · {b.lesson.program}
              </h3>
              <small>
                {b.lesson.coach} · {b.lesson.time} WIB · {b.lesson.location}
              </small>
              <p>
                <b>Latihan</b> ·{" "}
                {b.evaluation.exercise || b.lesson.material || "—"}
              </p>
              {b.progress && (
                <p>
                  <b>Hasil</b> · {b.progress}
                </p>
              )}
              {b.evaluation.next && (
                <p>
                  <b>Target berikutnya</b> · {b.evaluation.next}
                </p>
              )}
            </article>
          ))}
          {!reports.length && (
            <p>Belum ada laporan pertemuan untuk {student}.</p>
          )}
        </div>
      </Panel>
    </>
  );
}
