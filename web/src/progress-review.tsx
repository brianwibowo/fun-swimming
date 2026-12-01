import { useState } from "react";
import { swimSkills } from "../../shared/workflow";
import { displayDate, type Lesson } from "./model";
import { Field } from "./forms";
import { Panel, Table } from "./club-view";

export function ProgressReview({ lessons }: { lessons: Lesson[] }) {
  const records = lessons
    .flatMap((l) =>
      l.bookings
        .filter((b) => b.reportedAt && b.status === "present")
        .map((b) => ({ b, l })),
    )
    .sort((a, b) => (b.l.date + b.l.time).localeCompare(a.l.date + a.l.time));
  const people = new Map(records.map((r) => [r.b.studentId, r.b.student.name]));
  const [selected, choose] = useState(0);
  const current = people.has(selected) ? selected : records[0]?.b.studentId;
  const items = records.filter((r) => r.b.studentId === current);
  return (
    <Panel title="Riwayat Progress & Analisis Perkembangan">
      <div className="portal-list">
        {items.length ? (
          <>
            <Field label="Murid">
              <select value={current} onChange={(e) => choose(+e.target.value)}>
                {[...people].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            {(Object.keys(swimSkills) as (keyof typeof swimSkills)[]).map(
              (k) => {
                const scored = items.filter(
                  (r) => r.b.evaluation[k] !== undefined,
                );
                if (!scored.length) return null;
                const latest = scored[0].b.evaluation[k]!,
                  prev = scored[1]?.b.evaluation[k];
                return (
                  <label key={k}>
                    {swimSkills[k]} · {latest}%
                    {prev !== undefined && (
                      <small>
                        Sebelumnya {prev}% · {displayDate(scored[1].l.date)}
                      </small>
                    )}
                    <progress max={100} value={latest} />
                  </label>
                );
              },
            )}
          </>
        ) : (
          <p>Belum ada evaluasi murid yang tersimpan.</p>
        )}
      </div>
      {items.length > 0 && (
        <>
          <h3>Detail riwayat evaluasi</h3>
          <Table
            rows={items}
            filters={[String(current)]}
            heads={[
              "Tanggal",
              "Latihan",
              "Hasil",
              "Target berikutnya",
              "Pelatih",
            ]}
            empty="Belum ada laporan."
          >
            {({ b, l }) => (
              <tr key={b.id}>
                <td>{displayDate(l.date)}</td>
                <td>{b.evaluation.exercise || l.material}</td>
                <td>{b.progress || "—"}</td>
                <td>{b.evaluation.next || "—"}</td>
                <td>{l.coach}</td>
              </tr>
            )}
          </Table>
        </>
      )}
    </Panel>
  );
}
