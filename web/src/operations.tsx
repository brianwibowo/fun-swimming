import { ProgressReview } from "./progress-review";
import { LessonCalendar } from "./lesson-calendar";
import { TableFilters, options, FilterViews } from "./table-filters";
import { Fragment, useState } from "react";
import {
  statuses,
  swimSkills,
  type SwimEvaluation,
} from "../../shared/workflow";
import { Panel, Table, StatusBadge, shortButton } from "./club-view";
import { Field, Form } from "./forms";
import { api, displayDate, type Coach, type Desk, type Lesson } from "./model";

import { exportCsv } from "./export";
export function Coaches({
  desk,
  edit,
}: {
  desk: Desk;
  edit: (id?: number) => void;
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("");
  const rows = desk.coaches
    .map((c) => ({
      c,
      lessons: desk.lessons.filter((l) => l.coach === c.name),
    }))
    .filter(
      ({ c, lessons }) =>
        (!filter || lessons.some((l) => l.program === filter)) &&
        [c.name, c.license, c.specialties]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase()),
    );
  return (
    <Panel title="Daftar pelatih">
      <TableFilters
        hint="Cari nama, lisensi, atau spesialisasi"
        search={search}
        changeSearch={setSearch}
        fields={[
          {
            label: "Kelas penugasan",
            all: "Semua kelas",
            value: filter,
            options: options(
              [...new Set(desk.lessons.map((l) => l.program))].sort(),
            ),
            change: setFilter,
          },
        ]}
        count={rows.length}
        unit="pelatih"
        onExport={() =>
          exportCsv(
            "pelatih",
            ["Pelatih", "Gelar", "Lisensi", "Spesialisasi", "Status"],
            rows.map(({ c }) => [
              c.name,
              c.qualification,
              c.license,
              c.specialties,
              c.active ? "Aktif" : "Nonaktif",
            ]),
          )
        }
      />
      <Table
        rows={rows}
        filters={[search, filter]}
        heads={[
          "Pelatih",
          "Gelar / kualifikasi",
          "Kategori kelas / penugasan",
          "Lisensi",
          "Status",
        ]}
        empty={
          !rows.length
            ? "Belum ada pelatih yang cocok. Tambah profil untuk menyiapkan penugasan."
            : undefined
        }
      >
        {({ c, lessons }) => (
          <tr key={c.id}>
            <td>
              <button className="link" onClick={() => edit(c.id)}>
                {c.name}
              </button>
            </td>
            <td>{c.qualification || "—"}</td>
            <td>
              {c.specialties ||
                [...new Set(lessons.map((l) => l.program))].join(", ") ||
                "—"}
              <small>{lessons.length} pertemuan</small>
            </td>
            <td>{c.license || "—"}</td>
            <td>
              <StatusBadge label={c.active ? "Aktif" : "Nonaktif"} />
            </td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}
export function CoachForm({
  coach,
  saved,
}: {
  coach?: Coach;
  saved: () => Promise<void>;
}) {
  return (
    <Form
      label="Simpan pelatih"
      submit={async (v) => {
        await api(
          coach ? "coaches/" + coach.id : "coaches",
          coach ? "PUT" : "POST",
          { ...v, active: v.active === "on" },
        );
        await saved();
      }}
    >
      <Field label="Nama pelatih">
        <input name="name" required defaultValue={coach?.name} />
      </Field>
      <Field label="Gelar / kualifikasi">
        <input name="qualification" defaultValue={coach?.qualification} />
      </Field>
      <Field label="Lisensi / sertifikasi">
        <input name="license" defaultValue={coach?.license} />
      </Field>
      <Field label="Spesialisasi">
        <textarea name="specialties" defaultValue={coach?.specialties} />
      </Field>
      <label>
        <input
          type="checkbox"
          name="active"
          defaultChecked={coach?.active ?? true}
        />{" "}
        Aktif untuk penugasan baru
      </label>
    </Form>
  );
}
export function Reports({
  desk,
  edit,
  openStudent,
}: {
  desk: Desk;
  edit: (id: number) => void;
  openStudent: (id: number) => void;
}) {
  const [section, setSection] = useState("Kalender");
  const [tab, setTab] = useState("Laporan latihan"),
    [q, setQ] = useState(""),
    [filter, setFilter] = useState("");
  const rows = desk.lessons.filter(
    (l) =>
      (!filter || (filter === "Selesai") === !!l.reportVersion) &&
      [l.coach, l.program, l.groupName, l.date]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const progress = desk.lessons
    .flatMap((l) =>
      l.bookings
        .filter((b) => b.reportedAt || b.progress)
        .map((b) => ({ b, l })),
    )
    .filter(({ b, l }) =>
      [b.student.name, l.program, l.date]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
    );
  const folders = Array.from(
    new Set(desk.lessons.map((l) => l.groupName || l.program)),
  ).sort();
  return (
    <>
      <FilterViews
        label="Bagian laporan"
        views={["Kalender", "Per kelas", "Evaluasi murid", "Riwayat laporan"]}
        value={section}
        change={setSection}
      />
      {section === "Kalender" && (
        <LessonCalendar lessons={desk.lessons} reports open={edit} />
      )}
      {section === "Per kelas" && (
        <Panel title="Laporan per kelas atau kelompok">
          <div className="portal-list">
            {folders.map((n) => {
              const records = desk.lessons.filter(
                (l) => (l.groupName || l.program) === n && l.reportVersion > 0,
              );
              return (
                <details key={n}>
                  <summary>
                    {n} · {records.length} laporan
                  </summary>
                  {records.length ? (
                    records.map((l) => (
                      <button
                        className="lesson-row"
                        key={l.id}
                        onClick={() => edit(l.id)}
                      >
                        {displayDate(l.date)} · {l.time} · {l.coach}
                      </button>
                    ))
                  ) : (
                    <p>Belum ada laporan tersimpan.</p>
                  )}
                </details>
              );
            })}
            {!folders.length && <p>Folder muncul setelah kelas dijadwalkan.</p>}
          </div>
        </Panel>
      )}
      {section === "Evaluasi murid" && (
        <ProgressReview lessons={desk.lessons} />
      )}
      {section === "Riwayat laporan" && (
        <Panel
          title="Riwayat Progress"
          sub="Laporan per pertemuan dan perkembangan per murid."
        >
          <TableFilters
            hint={
              tab === "Laporan latihan"
                ? "Cari kelas, tanggal, atau pelatih"
                : "Cari murid, kelas, atau tanggal"
            }
            search={q}
            changeSearch={setQ}
            views={
              <FilterViews
                label="Jenis laporan"
                views={["Laporan latihan", "Progress murid"]}
                value={tab}
                change={(v) => {
                  setTab(v);
                  setQ("");
                }}
              />
            }
            fields={
              tab === "Laporan latihan"
                ? [
                    {
                      label: "Status laporan",
                      all: "Semua status",
                      value: filter,
                      options: options(["Selesai", "Belum diisi"]),
                      change: setFilter,
                    },
                  ]
                : []
            }
            count={tab === "Laporan latihan" ? rows.length : progress.length}
            unit={tab === "Laporan latihan" ? "pertemuan" : "evaluasi"}
          />
          {tab === "Laporan latihan" ? (
            <Table
              rows={rows}
              filters={[tab, q, filter]}
              heads={[
                "Tanggal",
                "Kelas",
                "Pelatih",
                "Hadir",
                "Status",
                "Laporan",
              ]}
              empty={
                !rows.length
                  ? q || filter
                    ? "Tidak ada laporan yang sesuai dengan filter."
                    : "Buat pertemuan di Kelas & Jadwal untuk memulai laporan latihan."
                  : undefined
              }
            >
              {(l) => (
                <tr key={l.id}>
                  <td>
                    {displayDate(l.date)} · {l.time}
                  </td>
                  <td>
                    {l.program}
                    <small>{l.groupName}</small>
                  </td>
                  <td>{l.coach}</td>
                  <td>
                    {l.bookings.filter((b) => b.status === "present").length}
                  </td>
                  <td>
                    <StatusBadge
                      label={l.reportVersion ? "Selesai" : "Belum diisi"}
                    />
                  </td>
                  <td>
                    {shortButton(
                      l.reportVersion ? "Lihat / edit" : "Isi laporan",
                      () => edit(l.id),
                    )}
                  </td>
                </tr>
              )}
            </Table>
          ) : (
            <Table
              rows={progress}
              filters={[tab, q]}
              heads={["Murid", "Tanggal", "Kelas", "Perkembangan", "Sesi"]}
              empty={
                !progress.length
                  ? "Evaluasi yang diisi pada laporan latihan muncul di sini."
                  : undefined
              }
            >
              {({ b, l }) => (
                <tr key={b.id}>
                  <td>
                    <button
                      className="link"
                      onClick={() => openStudent(b.studentId)}
                    >
                      {b.student.name}
                    </button>
                  </td>
                  <td>{displayDate(l.date)}</td>
                  <td>{l.program}</td>
                  <td className="long-text">{b.progress}</td>
                  <td>{shortButton("Lihat sesi", () => edit(l.id))}</td>
                </tr>
              )}
            </Table>
          )}
        </Panel>
      )}
    </>
  );
}
export function ReportForm({
  lesson: l,
  history = [],
  saved,
}: {
  lesson: Lesson;
  history?: Lesson[];
  saved: () => Promise<void>;
}) {
  const upcoming =
    new Date(l.date + "T" + l.time + ":00+07:00").getTime() > Date.now();
  const roster = l.bookings.filter(
    (b) => !["moved", "cancelled"].includes(b.status),
  );
  const [id, choose] = useState(roster[0]?.id ?? 0);
  const b = roster.find((b) => b.id === id);
  const [changes, setChanges] = useState<Record<number, string>>({});
  const status = b
    ? (changes[b.id] ?? (b.status === "scheduled" ? "present" : b.status))
    : "";
  const prior = history
    .filter((p) => p.id !== l.id && p.reportVersion && p.date <= l.date)
    .flatMap((p) =>
      p.bookings
        .filter(
          (x) =>
            x.studentId === b?.studentId &&
            x.reportedAt &&
            x.status === "present",
        )
        .map((x) => ({ l: p, b: x })),
    );
  return (
    <Form
      key={l.reportVersion}
      disabled={upcoming}
      label={
        upcoming
          ? "Laporan tersedia saat sesi dimulai"
          : "Simpan Daily Progress Report"
      }
      submit={async (v) => {
        const evaluation: SwimEvaluation = {
          exercise: v.exercise || "",
          next: v.next || "",
        };
        for (const key of Object.keys(
          swimSkills,
        ) as (keyof typeof swimSkills)[])
          if (v[key]) evaluation[key] = Number(v[key]);
        await api("lessons/" + l.id + "/report", "PUT", {
          version: l.reportVersion,
          material: v.material,
          notes: v.notes,
          progress: b
            ? [
                {
                  bookingId: b.id,
                  attendance: { version: b.version, status },
                  text: status === "present" ? v.result || "" : "",
                  evaluation: status === "present" ? evaluation : undefined,
                },
              ]
            : [],
        });
        await saved();
      }}
    >
      <p className="inset">
        {l.groupName || l.program} · {displayDate(l.date)} · {l.time} WIB
        <br />
        {l.coach} · {l.location}
      </p>
      <Field label="Materi latihan kelas">
        <input name="material" defaultValue={l.material} maxLength={3000} />
      </Field>
      <Field label="Catatan sesi internal">
        <textarea name="notes" rows={2} defaultValue={l.notes} />
      </Field>
      {b ? (
        <Fragment key={id}>
          <Field label="Murid">
            <select value={id} onChange={(e) => choose(+e.target.value)}>
              {roster.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.student.name}
                </option>
              ))}
            </select>
          </Field>
          <p className="inset">
            Tanggal lahir · {displayDate(b.student.birthDate)}
            <br />
            Jenis kelamin · {b.student.gender || "Belum diisi"}
            <br />
            Orang tua / wali · {b.student.guardian || "—"}
          </p>
          <Field label="Kehadiran murid">
            <select
              value={status}
              onChange={(e) =>
                setChanges({ ...changes, [b.id]: e.target.value })
              }
            >
              <option value="present">Hadir</option>
              <option value="excused">Izin</option>
              <option value="absent">Alpa</option>
            </select>
          </Field>
          <details>
            <summary>Riwayat progress · {prior.length} pertemuan</summary>
            {prior.map((x) => (
              <p key={x.b.id}>
                {displayDate(x.l.date)} ·{" "}
                {x.b.evaluation.exercise || x.l.material} ·{" "}
                {x.b.progress || "—"} · {x.l.coach}
              </p>
            ))}
            {!prior.length && <p>Belum ada laporan sebelumnya.</p>}
          </details>
          {status === "present" && (
            <>
              <Field label="Latihan (Exercise)">
                <input
                  name="exercise"
                  maxLength={180}
                  defaultValue={b.evaluation.exercise}
                />
              </Field>
              <Field label="Hasil latihan (Result)">
                <textarea
                  name="result"
                  rows={3}
                  maxLength={3000}
                  defaultValue={b.progress}
                />
              </Field>
              <Field label="Target pertemuan berikutnya">
                <textarea
                  name="next"
                  maxLength={1500}
                  defaultValue={b.evaluation.next}
                />
              </Field>
              <details>
                <summary>Penilaian keterampilan (%)</summary>
                {(Object.keys(swimSkills) as (keyof typeof swimSkills)[]).map(
                  (k) => (
                    <Field key={k} label={swimSkills[k]}>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        name={k}
                        defaultValue={b.evaluation[k]}
                      />
                    </Field>
                  ),
                )}
              </details>
            </>
          )}
        </Fragment>
      ) : (
        <p className="inset">Belum ada peserta pada pertemuan ini.</p>
      )}
    </Form>
  );
}
