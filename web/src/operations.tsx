import { ProgressReview } from "./progress-review";
import { TableFilters, options, FilterViews } from "./table-filters";
import { Fragment, useState, type ChangeEvent } from "react";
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
  edit: (id: number, bookingId?: number) => void;
  openStudent: (id: number) => void;
}) {
  const [section, setSection] = useState("Evaluasi murid");
  const [query, setQuery] = useState("");
  const [reportStatus, setReportStatus] = useState("");
  const [group, setGroup] = useState("");
  const groups = [
    ...new Set(desk.lessons.map((l) => l.groupName || l.program)),
  ].sort();
  const rows = desk.lessons.filter(
    (l) =>
      (!group || group === (l.groupName || l.program)) &&
      (!reportStatus || (reportStatus === "Tersimpan") === !!l.reportVersion) &&
      [l.coach, l.program, l.groupName, l.date, displayDate(l.date)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <FilterViews
        label="Bagian laporan"
        views={["Evaluasi murid", "Riwayat laporan"]}
        value={section}
        change={setSection}
      />
      {section === "Evaluasi murid" ? (
        <ProgressReview
          lessons={desk.lessons}
          openStudent={openStudent}
          openReport={edit}
        />
      ) : (
        <Panel title="Laporan per pertemuan">
          <TableFilters
            hint="Cari kelas, tanggal, atau pelatih"
            search={query}
            changeSearch={setQuery}
            fields={[
              {
                label: "Kelas atau kelompok",
                all: "Semua kelas",
                value: group,
                options: options(groups),
                change: setGroup,
              },
              {
                label: "Status laporan",
                all: "Semua status",
                value: reportStatus,
                options: options(["Tersimpan", "Belum diisi"]),
                change: setReportStatus,
              },
            ]}
            count={rows.length}
            unit="pertemuan"
          />
          <Table
            rows={rows}
            filters={[query, group, reportStatus]}
            heads={[
              "Tanggal",
              "Kelas",
              "Pelatih",
              "Hadir",
              "Status",
              "Laporan",
            ]}
            empty="Belum ada pertemuan yang sesuai."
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
                    label={l.reportVersion ? "Tersimpan" : "Belum diisi"}
                  />
                </td>
                <td>
                  {shortButton(
                    l.reportVersion ? "Buka laporan" : "Isi laporan",
                    () => edit(l.id),
                  )}
                </td>
              </tr>
            )}
          </Table>
        </Panel>
      )}
    </>
  );
}
export function ReportForm({
  lesson: l,
  bookingId,
  selectBooking,
  history = [],
  saved,
}: {
  lesson: Lesson;
  bookingId?: number;
  selectBooking: (bookingId: number) => void;
  history?: Lesson[];
  saved: () => Promise<void>;
}) {
  const upcoming =
    new Date(l.date + "T" + l.time + ":00+07:00").getTime() > Date.now();
  const roster = l.bookings.filter(
    (b) => !["moved", "cancelled"].includes(b.status),
  );
  const b = roster.find((entry) => entry.id === bookingId) ?? roster[0];
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>(
    {},
  );
  const [savedFor, markSaved] = useState<number | null>(null);
  // Class notes belong to the lesson; each evaluation belongs to its booking.
  function field(
    scope: number | "class",
    name: string,
    original?: string | number,
  ) {
    const initial = String(original ?? "");
    return {
      name,
      value: drafts[scope]?.[name] ?? initial,
      onChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
        const value = event.currentTarget.value;
        markSaved(null);
        setDrafts((current) => {
          const next = { ...current };
          const edited = { ...current[scope] };
          if (value === initial) delete edited[name];
          else edited[name] = value;
          if (Object.keys(edited).length) next[scope] = edited;
          else delete next[scope];
          return next;
        });
      },
    };
  }
  const dirtyStudents = roster.filter((entry) => drafts[entry.id]);
  const currentDirty = drafts.class || (b && drafts[b.id]);
  const feedback = currentDirty
    ? "Perubahan belum disimpan."
    : savedFor === (b?.id ?? 0)
      ? "Laporan tersimpan."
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
      feedback={feedback}
      disabled={upcoming}
      label={upcoming ? "Laporan tersedia saat sesi dimulai" : "Simpan laporan"}
      submit={async (v) => {
        const evaluation: SwimEvaluation = {
          exercise: v.exercise || "",
          next: v.next || "",
        };
        const skills = Object.keys(swimSkills) as (keyof typeof swimSkills)[];
        for (const key of skills) if (v[key]) evaluation[key] = Number(v[key]);
        const result = v.result || "";
        const evaluationChanged =
          b?.status === "present" &&
          (result !== b.progress ||
            evaluation.exercise !== (b.evaluation.exercise || "") ||
            evaluation.next !== (b.evaluation.next || "") ||
            skills.some((key) => evaluation[key] !== b.evaluation[key]));
        await api("lessons/" + l.id + "/report", "PUT", {
          version: l.reportVersion,
          material: v.material,
          notes: v.notes,
          progress: evaluationChanged
            ? [
                {
                  bookingId: b.id,
                  text: result,
                  evaluation,
                },
              ]
            : [],
        });
        await saved();
        setDrafts((current) => {
          const next = { ...current };
          if (current.class === drafts.class) delete next.class;
          if (b?.status === "present" && current[b.id] === drafts[b.id])
            delete next[b.id];
          return next;
        });
        markSaved(b?.id ?? 0);
      }}
    >
      <p className="inset">
        {l.groupName || l.program} · {displayDate(l.date)} · {l.time} WIB
        <br />
        {l.coach} · {l.location}
      </p>
      <Field label="Materi latihan kelas">
        <input {...field("class", "material", l.material)} maxLength={3000} />
      </Field>
      <Field label="Catatan sesi internal">
        <textarea {...field("class", "notes", l.notes)} rows={2} />
      </Field>
      {b ? (
        <Fragment key={b.id}>
          <Field label="Murid">
            <select
              value={b.id}
              onChange={(e) => selectBooking(Number(e.target.value))}
            >
              {roster.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.student.name}
                </option>
              ))}
            </select>
          </Field>
          {dirtyStudents.length > 0 && (
            <p className="subtle">
              Draf evaluasi ·{" "}
              {dirtyStudents.map((entry) => entry.student.name).join(", ")}
            </p>
          )}
          <p className="inset">
            Tanggal lahir · {displayDate(b.student.birthDate)}
            <br />
            Jenis kelamin · {b.student.gender || "Belum diisi"}
            <br />
            Orang tua / wali · {b.student.guardian || "—"}
          </p>
          <p className="inset">
            Kehadiran murid ·{" "}
            {b.status === "scheduled" ? "Belum dicatat" : statuses[b.status]}
            {b.status === "scheduled" &&
              ". Simpan kehadiran sebelum mengisi evaluasi murid."}
          </p>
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
          {b.status === "present" && (
            <>
              <Field label="Latihan (Exercise)">
                <input
                  {...field(b.id, "exercise", b.evaluation.exercise)}
                  maxLength={180}
                />
              </Field>
              <Field label="Hasil latihan (Result)">
                <textarea
                  {...field(b.id, "result", b.progress)}
                  rows={3}
                  maxLength={3000}
                />
              </Field>
              <Field label="Target pertemuan berikutnya">
                <textarea
                  {...field(b.id, "next", b.evaluation.next)}
                  maxLength={1500}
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
                        {...field(b.id, k, b.evaluation[k])}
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
