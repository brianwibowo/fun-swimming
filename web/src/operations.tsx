import { ProgressReview } from "./progress-review";
import { RemoveButton } from "./roster-removal";
import { TableFilters, options, FilterViews } from "./table-filters";
import { useState } from "react";
export { ReportForm } from "./daily-report";
import { Panel, Table, StatusBadge, shortButton } from "./club-view";
import { Field, Form } from "./forms";
import {
  api,
  displayDate,
  lessonReportStatus,
  type Coach,
  type Desk,
} from "./model";

import { exportCsv } from "./export";
export function Coaches({
  desk,
  edit,
  remove,
}: {
  desk: Desk;
  edit: (id?: number) => void;
  remove: (id: number) => void;
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("");
  const rows = desk.coaches
    .map((c) => ({
      c,
      lessons: desk.lessons.filter((l) => l.coachId === c.id),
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
          "Aksi",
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
            <td>
              <RemoveButton name={"pelatih " + c.name} onClick={() => remove(c.id)} />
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
        Pelatih aktif
      </label>
      <small>
        Pelatih nonaktif tidak bisa membuka sesi di portal. Alihkan jadwal
        mendatang dan selesaikan sesi yang sedang berjalan lebih dulu.
      </small>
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
      (!reportStatus || reportStatus === lessonReportStatus(l)) &&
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
                options: options(["Tersimpan", "Sebagian", "Belum diisi"]),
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
                  <StatusBadge label={lessonReportStatus(l)} />
                </td>
                <td>
                  {lessonReportStatus(l) === "Belum diisi"
                    ? shortButton("Isi laporan", () => edit(l.id), "accent")
                    : shortButton("Buka laporan", () => edit(l.id))}
                </td>
              </tr>
            )}
          </Table>
        </Panel>
      )}
    </>
  );
}
