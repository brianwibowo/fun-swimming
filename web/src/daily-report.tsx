import { useEffect, useState, type ChangeEvent } from "react";
import { statuses } from "../../shared/workflow";
import { Table } from "./club-view";
import { Field, Form } from "./forms";
import { api, displayDate, type Booking, type Lesson } from "./model";
import "./daily-report.css";

type PreviousReport = {
  id: number;
  date: string;
  exercise: string;
  result: string;
  coach: string;
};

type Draft = { exercise: string; result: string; reportedAt: string | null };

function ReportEntries({
  booking,
  date,
  upcoming,
  draft,
  onEdit,
}: {
  booking: Booking;
  date: string;
  upcoming: boolean;
  draft: Draft;
  onEdit: (event: ChangeEvent<HTMLTextAreaElement>) => void;
}) {
  const [history, setHistory] = useState<PreviousReport[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    api<PreviousReport[]>("bookings/" + booking.id + "/progress-history")
      .then((rows) => {
        if (current) setHistory(rows);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [booking.id, attempt]);

  return (
    <>
      <div className="daily-section-title">
        <h4>Riwayat Progress</h4>
        {history && <small>{history.length} laporan sebelumnya</small>}
      </div>
      {failed ? (
        <p role="alert" className="error">
          Riwayat belum bisa dimuat.{" "}
          <button
            type="button"
            className="link"
            onClick={() => setAttempt(attempt + 1)}
          >
            Coba lagi
          </button>
        </p>
      ) : (
        <div
          className={
            history && history.length > 15 ? undefined : "daily-history"
          }
        >
          <Table
            heads={["NO", "DATE", "EXERCISE", "RESULT", "COACH"]}
            rows={
              history?.map((row, index) => ({
                ...row,
                number: history.length - index,
              })) ?? []
            }
            filters={[String(booking.id)]}
            empty={
              history
                ? "Belum ada riwayat laporan sebelumnya."
                : "Memuat riwayat…"
            }
          >
            {(entry) => (
              <tr key={entry.id}>
                <td>{entry.number}</td>
                <td>{displayDate(entry.date)}</td>
                <td>{entry.exercise || "—"}</td>
                <td>{entry.result || "—"}</td>
                <td>{entry.coach || "Belum ditentukan"}</td>
              </tr>
            )}
          </Table>
        </div>
      )}
      <div className="daily-section-title">
        <h4>Input hasil pertemuan</h4>
        <small>{displayDate(date)}</small>
      </div>
      {upcoming ? (
        <p className="inset">Laporan dapat diisi saat sesi dimulai.</p>
      ) : booking.status !== "present" ? (
        <p className="inset">
          {booking.status === "scheduled"
            ? "Catat kehadiran murid sebelum mengisi laporan."
            : "Status murid " +
              statuses[booking.status] +
              ". Laporan hanya tersedia untuk murid yang hadir."}
        </p>
      ) : (
        <div className="table-scroll daily-entry">
          <table aria-label="Input hasil pertemuan">
            <thead>
              <tr>
                <th>No</th>
                <th>Date</th>
                <th>Exercise</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{history ? history.length + 1 : "—"}</td>
                <td>{displayDate(date)}</td>
                <td>
                  <textarea
                    aria-label="Exercise"
                    name="exercise"
                    value={draft.exercise}
                    onChange={onEdit}
                    rows={3}
                    maxLength={180}
                    placeholder="Latihan hari ini"
                    required
                  />
                </td>
                <td>
                  <textarea
                    aria-label="Result"
                    name="result"
                    value={draft.result}
                    onChange={onEdit}
                    rows={3}
                    maxLength={3000}
                    placeholder="Jelaskan hasil latihan murid"
                    required
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export function ReportForm({
  lesson,
  bookingId,
  selectBooking,
  active,
  saved,
}: {
  lesson: Lesson;
  bookingId?: number;
  selectBooking: (bookingId: number) => void;
  active: boolean;
  saved: () => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [savedFor, markSaved] = useState<number | null>(null);
  if (!active) return null;

  const upcoming =
    Date.parse(lesson.date + "T" + lesson.time + ":00+07:00") > Date.now();
  const roster = lesson.bookings.filter(
    (b) => !["moved", "cancelled"].includes(b.status),
  );
  const booking =
    roster.find((b) => b.id === bookingId) ??
    roster.find((b) => b.status === "present") ??
    roster[0];
  if (!booking)
    return <p className="inset">Belum ada peserta pada pertemuan ini.</p>;

  const { student, id } = booking;
  const original = {
    exercise: booking.evaluation.exercise ?? "",
    result: booking.progress,
    reportedAt: booking.reportedAt,
  };
  const draft = drafts[id] ?? original;
  // A background refresh may deliver a newer publication for this student.
  // Keep the text until the coach explicitly chooses which version to use.
  const conflict = draft.reportedAt !== original.reportedAt;
  const birth = [
    student.birthPlace,
    student.birthDate && displayDate(student.birthDate),
  ]
    .filter(Boolean)
    .join(", ");
  const otherDrafts = roster.filter((b) => b.id !== id && drafts[b.id]);
  const feedback = drafts[id]
    ? "Perubahan belum disimpan."
    : savedFor === id
      ? "Laporan dipublikasikan."
      : booking.reportedAt
        ? "Sudah dipublikasikan."
        : "";

  function edit(event: ChangeEvent<HTMLTextAreaElement>) {
    const { name, value } = event.currentTarget;
    markSaved(null);
    setDrafts((current) => {
      const edited = { ...(current[id] ?? original), [name]: value };
      const next = { ...current };
      if (
        edited.exercise === original.exercise &&
        edited.result === original.result
      )
        delete next[id];
      else next[id] = edited;
      return next;
    });
  }

  return (
    <div className="daily-report">
      <header className="daily-heading">
        <strong>FUN SWIMMING COURSE</strong>
        <h3>Daily Progress Report</h3>
      </header>
      <dl className="daily-summary">
        <div>
          <dt>Tanggal sesi</dt>
          <dd>{displayDate(lesson.date)}</dd>
        </div>
        <div>
          <dt>Kelas / kelompok</dt>
          <dd>{lesson.groupName || lesson.program}</dd>
        </div>
        <div>
          <dt>Coach</dt>
          <dd>{lesson.coach || "Belum ditentukan"}</dd>
        </div>
        <div>
          <dt>Jam</dt>
          <dd>{lesson.time} WIB</dd>
        </div>
      </dl>
      {lesson.location && <p className="daily-location">{lesson.location}</p>}
      <div className="daily-identity">
        <Field label="Name">
          <select
            value={id}
            onChange={(event) => selectBooking(Number(event.target.value))}
          >
            {roster.map((other) => (
              <option key={other.id} value={other.id}>
                {other.student.name}
                {roster.some(
                  (b) =>
                    b.id !== other.id && b.student.name === other.student.name,
                ) && " · #" + other.studentId}
              </option>
            ))}
          </select>
        </Field>
        <dl>
          <dt>DOB</dt>
          <dd>{birth || "Belum diisi"}</dd>
        </dl>
        <dl>
          <dt>Gender</dt>
          <dd>{student.gender || "Belum diisi"}</dd>
        </dl>
        <dl>
          <dt>Parent’s name</dt>
          <dd>{student.guardian || "—"}</dd>
        </dl>
      </div>
      {otherDrafts.length > 0 && (
        <small className="daily-drafts">
          Draf belum disimpan ·{" "}
          {otherDrafts.map((entry) => entry.student.name).join(", ")}
        </small>
      )}
      {conflict && (
        <div className="inset" role="alert">
          <strong>Laporan murid ini telah diperbarui.</strong>
          <p>Latihan terbaru · {original.exercise || "—"}</p>
          <p>Hasil terbaru · {original.result || "—"}</p>
          <div className="toolbar">
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setDrafts((current) => {
                  const next = { ...current };
                  delete next[id];
                  return next;
                })
              }
            >
              Gunakan laporan terbaru
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() =>
                setDrafts((current) => ({
                  ...current,
                  [id]: { ...draft, reportedAt: original.reportedAt },
                }))
              }
            >
              Pertahankan draf saya
            </button>
          </div>
        </div>
      )}
      <Form
        key={id}
        feedback={feedback}
        disabled={
          upcoming || booking.status !== "present" || !drafts[id] || conflict
        }
        label="Simpan & publikasikan"
        submit={async () => {
          if (
            upcoming ||
            booking.status !== "present" ||
            !drafts[id] ||
            conflict
          )
            return;
          const exercise = draft.exercise.trim();
          const result = draft.result.trim();
          if (!exercise || !result)
            throw new Error("Lengkapi Exercise dan Result.");
          await api("lessons/" + lesson.id + "/report", "PUT", {
            version: lesson.reportVersion,
            material: lesson.material,
            notes: lesson.notes,
            progress: [
              {
                bookingId: id,
                text: result,
                evaluation: { ...booking.evaluation, exercise },
              },
            ],
          });
          await saved();
          setDrafts((current) => {
            if (current[id] !== draft) return current;
            const next = { ...current };
            delete next[id];
            return next;
          });
          markSaved(id);
        }}
      >
        <ReportEntries
          booking={booking}
          date={lesson.date}
          upcoming={upcoming}
          draft={draft}
          onEdit={edit}
        />
      </Form>
    </div>
  );
}
