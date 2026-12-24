import { useState } from "react";
import { swimSkills } from "../../shared/workflow";
import { displayDate, type Lesson } from "./model";
import { Panel, shortButton, Table } from "./club-view";
import { TableFilters } from "./table-filters";

export function ProgressReview({
  lessons,
  openStudent,
  openReport,
}: {
  lessons: Lesson[];
  openStudent?: (id: number) => void;
  openReport?: (lessonId: number, bookingId: number) => void;
}) {
  const [studentId, setStudentId] = useState("");
  const [query, setQuery] = useState("");
  const records = lessons
    .flatMap((l) =>
      l.bookings
        .filter((b) => b.status === "present" && (b.reportedAt || b.progress))
        .map((b) => ({ b, l })),
    )
    .sort((a, b) => (b.l.date + b.l.time).localeCompare(a.l.date + a.l.time));
  const people = new Map(
    records.map(({ b }) => [String(b.studentId), b.student.name]),
  );
  const selected = records.filter(({ b }) => String(b.studentId) === studentId);
  const items = (studentId ? selected : records).filter(({ b, l }) =>
    [
      b.student.name,
      l.groupName,
      l.program,
      l.date,
      displayDate(l.date),
      l.coach,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const chooseStudent = (id: string) => {
    setStudentId(id);
    setQuery("");
  };

  return (
    <Panel
      title={people.get(studentId) || "Riwayat evaluasi murid"}
      action={
        studentId && openStudent
          ? shortButton("Profil murid", () => openStudent(Number(studentId)))
          : undefined
      }
    >
      <TableFilters
        hint="Cari murid, kelas, atau tanggal"
        search={query}
        changeSearch={setQuery}
        fields={[
          {
            label: "Murid",
            all: "Semua murid",
            value: studentId,
            options: [...people]
              .map(([value, label]) => ({ value, label }))
              .sort((a, b) => a.label.localeCompare(b.label)),
            change: chooseStudent,
          },
        ]}
        count={items.length}
        unit="evaluasi"
      />
      {selected.length > 0 && (
        <div className="portal-list">
          {(Object.keys(swimSkills) as (keyof typeof swimSkills)[]).map(
            (skill) => {
              const scored = selected.filter(
                ({ b }) => b.evaluation[skill] != null,
              );
              if (!scored.length) return null;
              const latest = scored[0].b.evaluation[skill]!;
              const prior = scored[1];
              return (
                <label key={skill}>
                  {swimSkills[skill]} · {latest}%
                  {prior && (
                    <small>
                      Sebelumnya {prior.b.evaluation[skill]}% ·{" "}
                      {displayDate(prior.l.date)}
                    </small>
                  )}
                  <progress max={100} value={latest} />
                </label>
              );
            },
          )}
        </div>
      )}
      <Table
        rows={items}
        filters={[query, studentId]}
        heads={[
          "Pertemuan",
          ...(!studentId ? ["Murid"] : []),
          "Latihan",
          "Hasil",
          "Target berikutnya",
          ...(openReport ? ["Sesi"] : []),
        ]}
        empty="Belum ada evaluasi yang sesuai."
      >
        {({ b, l }) => (
          <tr key={b.id}>
            <td>
              {displayDate(l.date)} · {l.time}
              <small>
                {l.groupName || l.program} · {l.coach}
              </small>
            </td>
            {!studentId && (
              <td>
                <button
                  className="link"
                  onClick={() => chooseStudent(String(b.studentId))}
                >
                  {b.student.name}
                </button>
              </td>
            )}
            <td>{b.evaluation.exercise || l.material || "—"}</td>
            <td>{b.progress || "—"}</td>
            <td>{b.evaluation.next || "—"}</td>
            {openReport && (
              <td>
                {shortButton("Buka sesi", () => openReport(l.id, b.id), "accent")}
              </td>
            )}
          </tr>
        )}
      </Table>
    </Panel>
  );
}
