import { useState } from "react";
import {
  dayInJakarta,
  statuses,
  swimSkills,
  type Status,
  type SwimEvaluation,
} from "../../shared/workflow";
import { api, displayDate, type Pass, type Lesson } from "./model";
import { Panel, Table, passStatus, shortButton } from "./club-view";
import { Form } from "./forms";
import { Field } from "./forms";

type FamilyPass = Pick<
  Pass,
  "id" | "name" | "credits" | "remaining" | "start" | "end" | "access"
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
export function FamilyView({
  student: s,
  program,
  onProgram,
  saved,
}: {
  student: FamilyStudent;
  program: boolean;
  onProgram: () => void;
  saved: (msg: string) => Promise<void>;
}) {
  const today = dayInJakarta();
  const [chosen, choose] = useState<number | null>(null);
  const active = s.passes.filter((p) => current(p, today));
  const p =
    (program && s.passes.find((p) => p.id === chosen)) ||
    active[0] ||
    s.passes[0];
  const bks = program
    ? s.bookings.filter((b) => b.passId === p?.id)
    : s.bookings;
  const agenda = bks
    .filter((b) => b.status === "scheduled" && b.lesson.date >= today)
    .sort((a, b) =>
      (a.lesson.date + a.lesson.time).localeCompare(
        b.lesson.date + b.lesson.time,
      ),
    );
  const reports = bks.filter((b) => b.status === "present" && b.reportedAt);
  const year = dayInJakarta(new Date(s.createdAt)).slice(0, 4);
  const memberId = "FSC-" + year + "-" + String(s.id).padStart(4, "0");
  const [checkedId, setCheckedId] = useState<number | null>(null);
  const justChecked = bks.find(
    (b) => b.id === checkedId && b.status === "present",
  );
  const displayed = justChecked
    ? [justChecked, ...agenda.slice(0, 1)]
    : agenda.slice(0, 1);
  const next = agenda[0]?.lesson;
  const usage = p
    ? Math.round(((p.credits - p.remaining) * 100) / p.credits)
    : 0;
  const daysRemaining = p?.end
    ? Math.max(
        0,
        Math.floor((Date.parse(p.end) - Date.parse(today)) / 86400000) + 1,
      )
    : null;
  const duration = p?.end
    ? Math.floor((Date.parse(p.end) - Date.parse(p.start)) / 86400000) + 1
    : null;
  const elapsed =
    duration && daysRemaining !== null
      ? Math.max(
          0,
          Math.min(100, Math.round(100 * (1 - daysRemaining / duration))),
        )
      : null;
  const scoreRows = Object.entries(swimSkills).flatMap(([key, label]) => {
    const skill = key as keyof typeof swimSkills;
    const booking = reports.find((b) => b.evaluation[skill] != null);
    return booking ? [{ label, score: booking.evaluation[skill]! }] : [];
  });
  return (
    <div className="family-view">
      {!program && (
        <section className="panel role-welcome">
          <div>
            <small>{program ? "Program Saya" : "Area Siswa / Wali"}</small>
            <h2>{program ? s.name : "Halo, " + s.name + "!"}</h2>
            <p>
              {program
                ? "Detail paket dan pemakaian sesi."
                : "Ringkasan kehadiran dan progres latihanmu."}
            </p>
          </div>
          <span className="avatar">
            {s.name
              .split(" ")
              .slice(0, 2)
              .map((w) => w[0])
              .join("")}
          </span>
        </section>
      )}
      <section className="member-card" aria-label="Kartu membership siswa">
        <header>
          <img src="/fsc-logo.webp" alt="Fun Swimming Course" />
          <span>
            {active.length ? "Anggota aktif" : p ? passStatus(p) : "Terdaftar"}
          </span>
        </header>
        {program && p ? (
          <>
            <small>Kartu Member · {p.name}</small>
            <h2>{s.name}</h2>
            <div className="member-fields">
              <div>
                <small>Pelatih program</small>
                <strong>
                  {next?.coach ||
                    reports[0]?.lesson.coach ||
                    "Belum ditentukan"}
                </strong>
              </div>
              <div>
                <small>Mulai program</small>
                <strong>{displayDate(p.start)}</strong>
              </div>
              <div>
                <small>Berakhir</small>
                <strong>
                  {p.end ? displayDate(p.end) : "Tanpa batas tanggal"}
                </strong>
              </div>
            </div>
            <footer>
              {p.credits - p.remaining} dari {p.credits} sesi digunakan{" "}
              <b>{p.remaining} sesi tersisa</b>
            </footer>
          </>
        ) : (
          <>
            {" "}
            <small>Member ID</small>
            <h2>{memberId}</h2>
            <div className="member-fields">
              <div>
                <small>Nama pemegang</small>
                <strong>{s.name}</strong>
              </div>
              <div>
                <small>Program aktif</small>
                <strong>
                  {active.map((p) => p.name).join(", ") || "Belum ada"}
                </strong>
              </div>
            </div>
            <footer>
              Kartu anggota Fun Swimming Course <b>Sejak {year}</b>
            </footer>
          </>
        )}
      </section>
      <div className="dashboard-panels">
        {!program && (
          <div className="family-attendance">
            <Panel title="Absensi Siswa" sub="Jadwal latihan berikutnya">
              <div className="portal-list">
                {displayed.length ? (
                  displayed.map((b) => (
                    <div key={b.id}>
                      <strong>{b.lesson.groupName || b.lesson.program}</strong>
                      <p>
                        {displayDate(b.lesson.date)} · {b.lesson.time} WIB ·{" "}
                        {b.lesson.duration} menit
                      </p>
                      <small>
                        {b.lesson.coach} · {b.lesson.location}
                      </small>
                      {b.status === "present" ? (
                        <span className="badge">Absensi tercatat</span>
                      ) : b.canCheckIn ? (
                        <Form
                          label="Absen sesi ini"
                          submit={async () => {
                            await api(
                              "bookings/" + b.id + "/check-in",
                              "POST",
                              { version: b.version },
                            );
                            setCheckedId(b.id);
                            await saved(
                              "Absensi tercatat. Satu sesi paket terpakai.",
                            );
                          }}
                        />
                      ) : (
                        <small>Absensi belum tersedia</small>
                      )}
                    </div>
                  ))
                ) : (
                  <p>Belum ada sesi terjadwal.</p>
                )}
              </div>
            </Panel>
            <Panel title="Riwayat Kehadiran">
              <Table
                rows={bks.filter((b) => b.status !== "scheduled")}
                filters={[String(s.id), String(p?.id)]}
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
          </div>
        )}
        {program && (
          <Panel title="Ringkasan Program">
            <div className="portal-list">
              {s.passes.length > 1 && (
                <Field label="Paket">
                  <select
                    value={p?.id}
                    onChange={(e) => choose(+e.target.value)}
                  >
                    {s.passes.map((x) => (
                      <option value={x.id} key={x.id}>
                        {x.name} · #{x.id}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {p ? (
                <>
                  <strong>
                    {p.name} · {passStatus(p)}
                  </strong>
                  <p>
                    {displayDate(p.start)} –{" "}
                    {p.end ? displayDate(p.end) : "Tanpa batas tanggal"}
                  </p>
                  <p>
                    {p.remaining} sesi tersisa dari {p.credits}
                  </p>
                  <label>
                    Pemakaian sesi · {usage}%
                    <progress max={100} value={usage} />
                  </label>
                  {p.access === "active" && elapsed !== null && (
                    <label>
                      Masa aktif · {daysRemaining} hari tersisa
                      <progress max={100} value={elapsed} />
                    </label>
                  )}
                  {next && (
                    <p>
                      {next.coach} · {displayDate(next.date)} · {next.time} WIB
                      · {next.location}
                    </p>
                  )}
                </>
              ) : (
                <p>Belum ada paket untuk siswa ini.</p>
              )}
            </div>
          </Panel>
        )}
        <Panel
          title={program ? "Riwayat dan Progres" : "Progres Renang"}
          action={
            <button className="secondary" onClick={() => window.print()}>
              Ekspor progres PDF
            </button>
          }
        >
          <div className="portal-list">
            {scoreRows.map((row) => (
              <label key={row.label}>
                {row.label} · {row.score}%
                <progress max={100} value={row.score} />
              </label>
            ))}
            {reports.find((b) => b.progress)?.progress && (
              <p>{reports.find((b) => b.progress)!.progress}</p>
            )}
            {!scoreRows.length && !reports.some((b) => b.progress) && (
              <p>Belum ada evaluasi dari pelatih.</p>
            )}
          </div>
        </Panel>
        {!program && (
          <Panel
            title="Program Aktif"
            action={shortButton("Detail program", onProgram)}
          >
            <div className="portal-list">
              {active.length ? (
                active.map((p) => (
                  <div key={p.id}>
                    <strong>{p.name}</strong>
                    <p>
                      {p.remaining} sesi tersisa
                      {p.end ? " · Berakhir " + displayDate(p.end) : ""}
                    </p>
                  </div>
                ))
              ) : (
                <p>Belum ada paket aktif.</p>
              )}
            </div>
          </Panel>
        )}
      </div>
      <Panel title="Report Setiap Pertemuan" sub={"Laporan latihan " + s.name}>
        <div className="portal-list">
          {reports.length ? (
            reports.map((b) => (
              <article key={b.id}>
                <h3>
                  {displayDate(b.lesson.date)} · {b.lesson.program}
                </h3>
                <small>
                  {b.lesson.coach} · {b.lesson.time} WIB
                </small>
                <p>
                  <b>Latihan</b> · {b.evaluation.exercise || b.lesson.material}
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
            ))
          ) : (
            <p>Belum ada laporan pertemuan untuk {s.name}.</p>
          )}
        </div>
      </Panel>
    </div>
  );
}
