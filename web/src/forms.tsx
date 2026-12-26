import { AssignmentFields, assignmentValues } from "./swim-groups";
import { availability, stillOpen } from "./availability";
import { reservationSchedule } from "./reservations";
import { parseRupiah, RupiahInput } from "./rupiah-input";
import React, { useState } from "react";
import {
  dayInJakarta,
  endDate,
  questions,
  statuses,
  type Status,
} from "../../shared/workflow";
import {
  api,
  defaultBillAmount,
  displayDate,
  rupiah,
  type Desk,
  type Detail,
  type Lesson,
  type Plan,
  type Pass,
  type ServiceReservation,
} from "./model";

type RecordValues = Record<string, string>;
export type ButtonTone = "accent" | "success" | "warning" | "danger";
type FormProps = {
  children?: React.ReactNode;
  submit: (v: RecordValues) => Promise<void>;
  label?: React.ReactNode;
  disabled?: boolean;
  tone?: ButtonTone;
  onClose?: () => void;
  feedback?: string;
};
export function Form({
  children,
  submit,
  label = "Simpan",
  disabled = false,
  tone,
  onClose,
  feedback,
}: FormProps) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const values = Object.fromEntries(
          new FormData(e.currentTarget),
        ) as RecordValues;
        setError("");
        setBusy(true);
        try {
          await submit(values);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="form-foot">
        {feedback !== undefined && (
          <small className="form-feedback" role="status">
            {feedback}
          </small>
        )}
        {onClose && (
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Tutup formulir
          </button>
        )}
        <button
          disabled={busy || disabled}
          className="primary"
          data-tone={tone}
        >
          {busy ? "Menyimpan…" : label}
        </button>
      </div>
    </form>
  );
}
export function SelectAttendance({
  lessons,
  open,
}: {
  lessons: Lesson[];
  open: (id: number) => void;
}) {
  const today = dayInJakarta();
  const choices = [...lessons].sort(
    (a, b) =>
      Number(b.date === today) - Number(a.date === today) ||
      Math.abs(Date.parse(a.date) - Date.parse(today)) -
        Math.abs(Date.parse(b.date) - Date.parse(today)) ||
      a.time.localeCompare(b.time),
  );
  if (!choices.length)
    return <p className="inset">Belum ada jadwal latihan.</p>;
  return (
    <Form label="Buka daftar hadir" submit={async (v) => open(+v.lesson)}>
      <Field label="Pilih sesi latihan">
        <select name="lesson">
          {choices.map((l) => (
            <option key={l.id} value={l.id}>
              {displayDate(l.date)} · {l.time} · {l.groupName || l.program} ·{" "}
              {l.coach}
            </option>
          ))}
        </select>
      </Field>
    </Form>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
type Saved = (message: string, id?: number) => Promise<void>;
export function Register({
  saved,
  initial,
}: {
  saved: Saved;
  initial?: Detail;
}) {
  const [kind, setKind] = useState<"child" | "adult">(initial?.kind ?? "child"),
    [birth, setBirth] = useState(initial?.birthDate ?? "");
  const today = dayInJakarta();
  let age = Number(today.slice(0, 4)) - Number(birth.slice(0, 4));
  if (today.slice(5) < birth.slice(5)) age--;
  return (
    <Form
      label={initial ? "Simpan profil" : "Daftarkan murid"}
      submit={async (v) => {
        const answers = Object.fromEntries(
          questions[kind].map((q) => [q.key, v[q.key] || ""]),
        );
        const result = await api<{ id: number }>(
          initial ? "students/" + initial.id : "students",
          initial ? "PUT" : "POST",
          {
            kind,
            name: v.name,
            birthPlace: v.place,
            gender: v.gender || null,
            birthDate: v.birth,
            guardian: v.guardian,
            address: v.address,
            phone: v.phone,
            answers,
          },
        );
        await saved(
          initial ? "Profil diperbarui." : "Murid berhasil didaftarkan.",
          result.id,
        );
      }}
    >
      <div className="switcher">
        {(["child", "adult"] as const).map((k) => (
          <button
            type="button"
            key={k}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {k === "child" ? "Anak" : "Dewasa / Lansia"}
          </button>
        ))}
      </div>
      <Field label="Nama lengkap">
        <input
          name="name"
          defaultValue={initial?.name ?? ""}
          required
          maxLength={180}
        />
      </Field>
      <div className="pair">
        <Field label="Tempat lahir">
          <input
            name="place"
            defaultValue={initial?.birthPlace ?? ""}
            required
          />
        </Field>
        <Field label="Tanggal lahir">
          <input
            type="date"
            name="birth"
            defaultValue={initial?.birthDate ?? ""}
            max={today}
            min="1900-01-01"
            onInput={(e) => setBirth(e.currentTarget.value)}
            required
          />
        </Field>
      </div>
      <Field label="Jenis kelamin">
        <select name="gender" defaultValue={initial?.gender ?? ""}>
          <option value="">Belum diisi</option>
          <option>Laki-laki</option>
          <option>Perempuan</option>
        </select>
      </Field>
      {birth && age >= 0 && <small>Usia saat ini {age} tahun</small>}
      <div hidden={kind !== "child"}>
        <Field label="Nama orang tua / wali">
          <input
            name="guardian"
            defaultValue={initial?.guardian ?? ""}
            disabled={kind !== "child"}
            required
          />
        </Field>
      </div>
      <Field
        label={
          kind === "child" ? "WhatsApp orang tua / wali" : "Nomor WhatsApp"
        }
      >
        <input
          type="tel"
          name="phone"
          defaultValue={initial?.contact?.phone ?? ""}
          placeholder="08…"
          required
        />
      </Field>
      <div hidden={kind !== "child"}>
        <Field label="Alamat">
          <textarea
            name="address"
            defaultValue={initial?.address ?? ""}
            disabled={kind !== "child"}
            required
            rows={2}
          />
        </Field>
      </div>
      <details className="intake-questions" open={!!initial}>
        <summary>Pertanyaan tambahan (opsional)</summary>
        {(["child", "adult"] as const).map((category) => (
          <section hidden={category !== kind} key={category}>
            {questions[category].map((q) => {
              const value =
                initial?.kind === category
                  ? (initial.answers[q.key] ?? "")
                  : "";
              return (
                <Field key={q.key} label={q.label}>
                  {q.choices ? (
                    <select
                      name={q.key}
                      defaultValue={value}
                      disabled={category !== kind}
                    >
                      <option value="">Belum diisi</option>
                      {q.choices.map((choice) => (
                        <option key={choice}>{choice}</option>
                      ))}
                    </select>
                  ) : (
                    <textarea
                      name={q.key}
                      defaultValue={value}
                      disabled={category !== kind}
                      rows={2}
                      maxLength={1500}
                    />
                  )}
                </Field>
              );
            })}
          </section>
        ))}
      </details>
    </Form>
  );
}
export function Issue({
  desk,
  studentId,
  initialPlanId,
  previous,
  saved,
}: {
  desk: Desk;
  studentId?: number;
  initialPlanId?: number;
  previous?: Pass;
  saved: Saved;
}) {
  const plans = desk.plans.filter((p) => p.enabled);
  const [requestKey] = useState(() => crypto.randomUUID());
  const renewal =
    previous &&
    (plans.find((p) => p.name === previous.name) ??
      plans.find((p) => p.program === previous.program));
  const defaultStart =
    previous?.end && previous.remaining && previous.end >= dayInJakarta()
      ? endDate(previous.end, 2)!
      : dayInJakarta();
  const [planId, setPlanId] = useState(
      initialPlanId ?? renewal?.id ?? (previous ? 0 : plans[0]?.id),
    ),
    [start, setStart] = useState(defaultStart);
  const p = desk.plans.find((x) => x.id === planId);
  const end = p && start ? endDate(start, p.days) : null;
  return (
    <Form
      label="Aktifkan paket"
      tone="success"
      submit={async (v) => {
        await api("passes", "POST", {
          studentId: studentId ?? Number(v.student),
          requestKey,
          bill: { amount: parseRupiah(v.amount), due: v.due },
          planId: Number(v.planId),
          start: v.start,
        });
        await saved(
          "Paket dan invoice tersimpan.",
          studentId ?? Number(v.student),
        );
      }}
    >
      {studentId && (
        <p className="inset">
          <b>{desk.students.find((s) => s.id === studentId)?.name}</b>
          {previous && " · Perpanjangan " + previous.name}
        </p>
      )}
      {!studentId && (
        <Field label="Murid">
          <select name="student" required defaultValue="">
            <option value="">Pilih murid</option>
            {desk.students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · #{s.id}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Paket dari katalog">
        <select
          name="planId"
          required
          value={planId}
          onChange={(e) => setPlanId(+e.target.value)}
        >
          <option value="">Pilih paket</option>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tanggal mulai">
        <input
          type="date"
          required
          name="start"
          defaultValue={defaultStart}
          onInput={(e) => setStart(e.currentTarget.value)}
        />
      </Field>
      <div className="pair">
        <Field label="Tagihan murid ini (Rp)">
          <RupiahInput
            key={planId}
            name="amount"
            defaultValue={p && defaultBillAmount(p)}
          />
        </Field>
        <Field label="Jatuh tempo invoice">
          <input
            type="date"
            name="due"
            min={dayInJakarta()}
            defaultValue={dayInJakarta()}
            required
          />
        </Field>
      </div>
      {p && (
        <div className="inset">
          <b>{p.credits} sesi per peserta</b>
          <p>
            {end ? "Berlaku s.d. " + displayDate(end) : "Tanpa batas tanggal"} ·
            Harga katalog {rupiah(p.price)}
          </p>
        </div>
      )}
    </Form>
  );
}
export function EditPlan({ plan: p, saved }: { plan?: Plan; saved: Saved }) {
  return (
    <Form
      label="Simpan paket"
      submit={async (v) => {
        await api(p ? "plans/" + p.id : "plans", p ? "PUT" : "POST", {
          program: v.program,
          enabled: v.enabled === "on",
          description: v.description,
          duration: v.duration ? +v.duration : null,
          name: v.name,
          credits: +v.credits,
          capacity: +v.capacity,
          price: parseRupiah(v.price),
          days: v.days ? +v.days : null,
        });
        await saved("Katalog diperbarui.");
      }}
    >
      <p className="subtle">
        Perubahan berlaku untuk paket dan pertemuan yang dibuat berikutnya.
      </p>
      {!p && (
        <Field label="Program">
          <input name="program" required placeholder="Contoh: Privat Gold" />
        </Field>
      )}
      <Field label="Deskripsi">
        <textarea name="description" defaultValue={p?.description} />
      </Field>
      <Field label="Durasi (menit)">
        <input
          name="duration"
          type="number"
          min="1"
          max="720"
          defaultValue={p?.duration ?? ""}
        />
      </Field>
      <label>
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={p?.enabled ?? true}
        />{" "}
        Tersedia untuk pendaftaran baru
      </label>
      <Field label="Nama paket">
        <input name="name" defaultValue={p?.name} required />
      </Field>
      {(
        [
          ["credits", "Jumlah sesi", p?.credits ?? 4, 1, 1000],
          ["capacity", "Kapasitas pertemuan", p?.capacity ?? 1, 1, 200],
          ["days", "Masa berlaku (hari, opsional)", p?.days, 1, 3650],
        ] as const
      ).map(([name, label, v, min, max]) => (
        <Field key={name} label={label}>
          <input
            name={name}
            type="number"
            min={min}
            max={max}
            required={name !== "days"}
            defaultValue={v ?? ""}
          />
        </Field>
      ))}
      <Field label="Harga katalog (Rp)">
        <RupiahInput name="price" defaultValue={p?.price} />
      </Field>
    </Form>
  );
}
export function NewLesson({
  desk,
  saved,
  lesson,
  forPass,
  requested,
}: {
  desk: Desk;
  saved: Saved;
  lesson?: Lesson;
  forPass?: Pass;
  requested?: ServiceReservation;
}) {
  const plans = desk.plans.filter(
    (p) => p.enabled && (!forPass || p.program === forPass.program),
  );
  const [plan, setPlan] = useState(
    (forPass && plans.find((p) => p.name === forPass.name)?.id) || plans[0]?.id,
  );
  const today = dayInJakarta();
  const firstDate = forPass && forPass.start > today ? forPass.start : today;
  const p = plans.find((p) => p.id === plan);
  const [groupId, setGroup] = useState(lesson?.groupId ?? 0);
  const [date, setDate] = useState(
    lesson?.date ?? requested?.date ?? firstDate,
  );
  const schedule = React.useMemo(
    () => availability(desk.lessons),
    [desk.lessons],
  );
  const requestedCoach = desk.coaches.find(
    (c) => c.id === requested?.coachId && c.active,
  );
  const groups = desk.swimGroups.filter(
    (g) => g.program === (lesson?.program ?? p?.program),
  );
  const group = groups.find((g) => g.id === groupId);
  const useDefaults = group && group.id !== lesson?.groupId;
  const roster = group && !lesson && !forPass ? group.members : [];
  return (
    <Form
      label={
        lesson
          ? "Simpan jadwal"
          : forPass
            ? "Buat pertemuan dan daftarkan murid"
            : "Buat pertemuan"
      }
      submit={async (v) => {
        const slot = {
          date: v.date,
          time: v.time,
          duration: Number(v.duration),
        };
        if (forPass && !stillOpen(slot))
          throw new Error("Pilih waktu pertemuan yang masih akan berlangsung.");
        if (forPass && schedule.clashes(forPass.studentId, slot))
          throw new Error(
            "Murid sudah memiliki jadwal pada waktu ini. Pilih waktu lain.",
          );
        const l = await api<Lesson>(
          lesson ? "lessons/" + lesson.id : "lessons",
          lesson ? "PUT" : "POST",
          {
            ...(!lesson ? { planId: Number(v.plan) } : {}),
            singlePassId: forPass?.id,
            ...assignmentValues(v),
            groupId: group?.id ?? null,
            groupVersion: group?.version,
            memberPassIds: roster
              .map((m) => Number(v["member-" + m.studentId]))
              .filter(Boolean),
            date: v.date,
            time: v.time,
            duration: +v.duration,
            groupName: group?.name ?? v.groupName,
            location: v.location,
          },
        );
        await saved("Jadwal tersimpan.", l.id);
      }}
    >
      {lesson ? (
        <p className="inset">
          {lesson.program} · {lesson.capacity} peserta
        </p>
      ) : (
        <Field label="Program dan kapasitas">
          <select
            name="plan"
            required
            value={plan}
            onChange={(e) => {
              setPlan(+e.target.value);
              setGroup(0);
            }}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.capacity} peserta
              </option>
            ))}
          </select>
        </Field>
      )}
      {groups.length > 0 && (
        <Field label="Grup terdaftar">
          <select
            value={group?.id ?? 0}
            onChange={(e) => setGroup(Number(e.target.value))}
          >
            <option value="0">Tanpa grup / buat grup baru</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} · {g.members.length} murid
              </option>
            ))}
          </select>
        </Field>
      )}
      {!group && (
        <Field label="Kelompok (opsional)">
          <input
            name="groupName"
            defaultValue={!lesson?.groupId ? lesson?.groupName : ""}
            maxLength={180}
            placeholder="Contoh: Grup Anak A"
          />
        </Field>
      )}
      <AssignmentFields
        key={groupId}
        desk={desk}
        coachId={
          useDefaults ? group.coachId : (lesson?.coachId ?? requestedCoach?.id)
        }
        manualCoach={
          useDefaults
            ? group.manualCoach
            : !lesson?.coachId && lesson?.coach !== "Belum ditentukan"
              ? lesson?.coach
              : null
        }
        location={
          useDefaults
            ? group.location
            : (lesson?.location ?? requested?.location)
        }
      />
      <div className="pair">
        <Field label="Tanggal">
          <input
            type="date"
            name="date"
            required
            min={forPass ? firstDate : undefined}
            max={forPass?.end ?? undefined}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Mulai (WIB)">
          <input
            type="time"
            name="time"
            required
            defaultValue={lesson?.time ?? requested?.time}
          />
        </Field>
      </div>
      <Field label="Durasi (menit)">
        <input
          key={plan}
          type="number"
          min="1"
          max="720"
          name="duration"
          required
          defaultValue={lesson?.duration ?? p?.duration ?? 60}
        />
      </Field>
      {roster.length > 0 && (
        <div className="schedule-members" key={groupId + date}>
          <h3>Peserta dari grup</h3>
          <p className="subtle">
            Pilih paket untuk memasukkan anggota ke sesi ini. Saldo terpotong
            saat hadir.
          </p>
          {roster.map(({ studentId }) => {
            const passes = desk.passes.filter(
              (pass) =>
                pass.studentId === studentId &&
                pass.access === "active" &&
                schedule.remaining(pass) > 0 &&
                pass.start <= date &&
                (!pass.end || date <= pass.end) &&
                pass.program === p?.program,
            );
            return (
              <Field
                key={studentId}
                label={desk.students.find((s) => s.id === studentId)!.name}
              >
                <select name={"member-" + studentId} disabled={!passes.length}>
                  <option value="">
                    {passes.length
                      ? "Lewati sesi ini"
                      : "Tidak ada paket yang sesuai"}
                  </option>
                  {passes.map((pass) => (
                    <option key={pass.id} value={pass.id}>
                      {pass.name} #{pass.id} · tersedia{" "}
                      {schedule.remaining(pass)}
                    </option>
                  ))}
                </select>
              </Field>
            );
          })}
        </div>
      )}
    </Form>
  );
}
function archivedBooking(b: Lesson["bookings"][number]) {
  return !!(b.student.removedAt || b.pass.removedAt);
}
function canMove(b: Lesson["bookings"][number]) {
  return !b.replacement && !archivedBooking(b);
}
function canConfirm(b: Lesson["bookings"][number]) {
  return (
    !archivedBooking(b) &&
    b.status === "scheduled" &&
    b.pass.access === "active" &&
    b.pass.remaining > 0 &&
    !b.confirmedAt &&
    !!b.confirmBy &&
    Date.parse(b.confirmBy) > Date.now()
  );
}
function rosterSize(l: Lesson) {
  return l.bookings.filter(
    (b) => b.status !== "cancelled" && b.status !== "moved",
  ).length;
}

export function ScheduleStudent({
  desk,
  pass,
  booked,
}: {
  desk: Desk;
  pass: Pass;
  booked: (lessonId: number) => Promise<void>;
}) {
  const [creating, setCreating] = useState(false);
  const schedule = availability(desk.lessons);
  const free = schedule.remaining(pass);
  const invoice = desk.invoices.find(
    (i) => !i.cancelled && i.passId === pass.id,
  );
  const requested =
    invoice?.reservation &&
    invoice.reservation.date >= dayInJakarta() &&
    reservationSchedule(desk)(invoice).pass
      ? invoice.reservation
      : undefined;
  const choices = desk.lessons
    .filter(
      (l) =>
        stillOpen(l) && rosterSize(l) < l.capacity && schedule.matches(pass, l),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const suggested =
    requested &&
    choices.find(
      (l) =>
        l.date === requested.date &&
        l.time === requested.time &&
        (!requested.coachId || l.coachId === requested.coachId) &&
        l.location === requested.location,
    );
  const canCreate = desk.plans.some(
    (p) => p.enabled && p.program === pass.program,
  );
  const student = desk.students.find((s) => s.id === pass.studentId);
  return (
    <>
      <p className="inset">
        <b>{student?.name}</b> · {pass.name} · {pass.remaining} sesi tersisa
        <small>
          {pass.remaining - free} terjadwal · {Math.max(free, 0)} bisa
          dijadwalkan
        </small>
        {requested && (
          <small>
            Permintaan booking · {displayDate(requested.date)} ·{" "}
            {requested.time} WIB · {requested.location} ·{" "}
            {requested.coach || "Belum ada pelatih"}
          </small>
        )}
      </p>
      {free <= 0 ? (
        <p>
          Seluruh sisa sesi sudah terjadwal. Pindahkan peserta dari sesi asal
          atau gunakan paket lain.
        </p>
      ) : creating ? (
        <>
          <button className="secondary" onClick={() => setCreating(false)}>
            Kembali ke pilihan sesi
          </button>
          <NewLesson
            desk={desk}
            forPass={pass}
            requested={requested}
            saved={(_msg, id) => booked(id!)}
          />
        </>
      ) : (
        <>
          {choices.length ? (
            <Form
              label="Tambahkan ke sesi"
              submit={async (v) => {
                const id = Number(v.lesson);
                await api("lessons/" + id + "/bookings", "POST", {
                  passId: pass.id,
                });
                await booked(id);
              }}
            >
              <Field label="Sesi yang tersedia">
                <select
                  name="lesson"
                  required
                  defaultValue={
                    suggested?.id ?? (requested ? "" : choices[0].id)
                  }
                >
                  {requested && !suggested && (
                    <option value="">Pilih jadwal alternatif</option>
                  )}
                  {choices.map((l) => (
                    <option key={l.id} value={l.id}>
                      {displayDate(l.date)} · {l.time} WIB ·{" "}
                      {l.groupName || l.program} · {l.coach} · {l.location}
                    </option>
                  ))}
                </select>
              </Field>
            </Form>
          ) : (
            <p>Belum ada sesi tersedia dalam masa berlaku paket ini.</p>
          )}
          {canCreate && (
            <button
              className={choices.length ? "secondary" : "primary"}
              onClick={() => setCreating(true)}
            >
              Buat pertemuan baru
            </button>
          )}
        </>
      )}
    </>
  );
}
export function Attendance({
  desk,
  lesson: l,
  refresh,
  openStudent,
}: {
  desk?: Desk;
  lesson: Lesson;
  refresh: Saved;
  openStudent?: (id: number) => void;
}) {
  const [draft, setDraft] = useState<
    Record<number, { status: Status; version: number }>
  >({});
  const [coach, setCoach] = useState<{ status: Status; previous: Status }>();
  const schedule = React.useMemo(
    () => availability(desk?.lessons ?? []),
    [desk?.lessons],
  );
  const options = desk?.passes.filter((p) => schedule.matches(p, l)) ?? [];
  const stale =
    l.bookings.some((b) => draft[b.id] && draft[b.id].version !== b.version) ||
    (coach && coach.previous !== l.coachAttendance);
  const canVerify = (b: Lesson["bookings"][number]) => {
    if (!desk || !canConfirm(b)) return false;
    const pass = desk.passes.find((p) => p.id === b.passId);
    // This booking is already included in reservations for its pass.
    return (
      pass &&
      schedule.remaining(pass) >= 0 &&
      !schedule.clashes(b.studentId, l, l.id)
    );
  };
  const confirmable = l.bookings.filter(canVerify);
  const pending = l.bookings.filter(
    (b) => !archivedBooking(b) && b.status === "scheduled",
  );
  const occupied = rosterSize(l);
  return (
    <>
      <p className="subtle">
        {displayDate(l.date)} · {l.time} WIB · {l.coach} · {l.location}
      </p>
      <h3>
        Daftar hadir{" "}
        <span className="count">
          {occupied}/{l.capacity}
        </span>
      </h3>
      {
        <Form
          label="Simpan kehadiran"
          tone="success"
          disabled={stale}
          submit={async (v) => {
            if (stale) return;
            const entries = l.bookings
              .filter((b) => draft[b.id] && draft[b.id].status !== b.status)
              .map((b) => ({
                bookingId: b.id,
                ...draft[b.id],
              }));
            if (
              entries.length ||
              (v.coachStatus && v.coachStatus !== l.coachAttendance)
            )
              await api("lessons/" + l.id + "/attendance", "PUT", {
                entries,
                coachStatus: v.coachStatus,
                previousCoachStatus: l.coachAttendance,
              });
            setDraft({});
            setCoach(undefined);
            await refresh("Kehadiran tersimpan.", l.id);
          }}
        >
          {l.coachId && (
            <Field label={"Kehadiran pelatih · " + l.coach}>
              <select
                name="coachStatus"
                value={coach?.status ?? l.coachAttendance}
                onChange={(event) =>
                  setCoach({
                    status: event.target.value as Status,
                    previous: l.coachAttendance,
                  })
                }
              >
                {(["scheduled", "present", "excused", "absent"] as const).map(
                  (k) => (
                    <option key={k} value={k}>
                      {statuses[k]}
                    </option>
                  ),
                )}
              </select>
            </Field>
          )}
          {l.bookings.map((b) => (
            <div className="roster" key={b.id}>
              <div>
                {openStudent && !b.student.removedAt ? (
                  <button
                    type="button"
                    className="link"
                    onClick={() => openStudent(b.studentId)}
                  >
                    {b.student.name}
                  </button>
                ) : (
                  <strong>{b.student.name}</strong>
                )}
                <small>
                  {b.pass.name} · sisa {b.pass.remaining} sesi
                  {b.confirmedAt && " · Terkonfirmasi"}
                  {archivedBooking(b) && " · Data dihapus, hanya bisa dilihat"}
                </small>
              </div>
              <select
                aria-label={"Kehadiran " + b.student.name}
                disabled={!!b.replacement || archivedBooking(b)}
                value={draft[b.id]?.status ?? b.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [b.id]: {
                      status: e.target.value as Status,
                      version: b.version,
                    },
                  })
                }
              >
                {Object.entries(statuses).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {stale && (
            <p role="alert" className="inset">
              Ada perubahan sejak draf ini dibuat. Periksa data terbaru sebelum
              menyimpan.
              <button
                type="button"
                className="link"
                onClick={() => {
                  setDraft({});
                  setCoach(undefined);
                }}
              >
                Gunakan kehadiran terbaru
              </button>
            </p>
          )}
        </Form>
      }
      {desk && pending.length > 0 && (
        <ChangeBookingPass
          desk={desk}
          lesson={l}
          pending={pending}
          refresh={refresh}
        />
      )}
      {desk && confirmable.length > 0 && (
        <details>
          <summary>Catat konfirmasi WhatsApp</summary>
          {confirmable.map((b) => (
            <Form
              key={b.id}
              label={"Konfirmasi · " + b.student.name}
              tone="success"
              submit={async () => {
                await api("bookings/" + b.id + "/confirm", "POST");
                await refresh("Konfirmasi tercatat.", l.id);
              }}
            />
          ))}
        </details>
      )}
      {desk && l.bookings.some(canMove) && (
        <details>
          <summary>Pindahkan peserta ke pertemuan lain</summary>
          <MoveBooking desk={desk} lesson={l} refresh={refresh} />
        </details>
      )}
      {desk && occupied < l.capacity && (
        <>
          <h3>Tambahkan peserta</h3>
          {options.length ? (
            <Form
              label="Masukkan ke jadwal"
              submit={async (v) => {
                await api("lessons/" + l.id + "/bookings", "POST", {
                  passId: +v.pass,
                });
                await refresh("Peserta masuk jadwal.", l.id);
              }}
            >
              <Field label="Peserta dengan paket yang sesuai">
                <select name="pass">
                  {options.map((p) => (
                    <option key={p.id} value={p.id}>
                      {desk.students.find((s) => s.id === p.studentId)?.name} ·{" "}
                      {p.name} #{p.id} · tersedia {schedule.remaining(p)}
                    </option>
                  ))}
                </select>
              </Field>
            </Form>
          ) : (
            <p className="inset">
              Belum ada peserta lain dengan paket aktif yang sesuai pada tanggal
              ini.
            </p>
          )}
        </>
      )}
    </>
  );
}

function ChangeBookingPass({
  desk,
  lesson,
  pending,
  refresh,
}: {
  desk: Desk;
  lesson: Lesson;
  pending: Lesson["bookings"];
  refresh: Saved;
}) {
  const issue = pending.find(
    (b) => !b.pass.remaining || b.pass.access !== "active",
  );
  const [choice, choose] = useState<number>();
  const booking = pending.find((b) => b.id === choice) ?? issue ?? pending[0];
  const slots = availability(desk.lessons, booking);
  const choices = desk.passes.filter(
    (p) =>
      p.studentId === booking.studentId &&
      p.id !== booking.passId &&
      slots.matches(p, lesson),
  );
  return (
    <>
      {issue && (
        <p role="status" className="inset">
          Paket {issue.student.name} habis atau tidak aktif. Pilih paket lain
          sebelum mencatat hadir.
        </p>
      )}
      <details>
        <summary>Ganti paket peserta</summary>
        <Field label="Peserta terjadwal">
          <select value={booking.id} onChange={(e) => choose(+e.target.value)}>
            {pending.map((b) => (
              <option key={b.id} value={b.id}>
                {b.student.name} · {b.pass.name} #{b.passId}
              </option>
            ))}
          </select>
        </Field>
        {choices.length ? (
          <Form
            key={booking.id + "-" + booking.version}
            label="Simpan penggantian paket"
            submit={async (v) => {
              await api("bookings/" + booking.id + "/pass", "PUT", {
                passId: Number(v.pass),
                version: booking.version,
              });
              await refresh(
                "Paket peserta diganti. Saldo terpotong saat hadir.",
                lesson.id,
              );
            }}
          >
            <Field label="Paket pengganti">
              <select name="pass" required defaultValue="">
                <option value="">Pilih paket lain</option>
                {choices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} #{p.id} · tersedia {slots.remaining(p)}
                  </option>
                ))}
              </select>
            </Field>
          </Form>
        ) : (
          <small>
            Belum ada paket lain yang sesuai. Periksa jadwal dan tanggal aktif
            paket di profil murid.
          </small>
        )}
      </details>
    </>
  );
}

function MoveBooking({
  desk,
  lesson,
  refresh,
}: {
  desk: Desk;
  lesson: Lesson;
  refresh: Saved;
}) {
  const eligible = lesson.bookings.filter(canMove);
  const [id, setId] = useState(eligible[0]?.id);
  const b = eligible.find((b) => b.id === id) ?? eligible[0];
  if (!b) return null;
  const pass = desk.passes.find((p) => p.id === b.passId)!;
  const slots = availability(desk.lessons, b);
  const options = desk.lessons.filter(
    (l) =>
      l.id !== lesson.id &&
      stillOpen(l) &&
      slots.matches(pass, l) &&
      rosterSize(l) < l.capacity,
  );
  return (
    <Form
      label="Simpan pemindahan"
      tone="warning"
      submit={async (v) => {
        await api("bookings/" + b.id + "/move", "POST", {
          targetId: +v.target,
          version: b.version,
        });
        await refresh("Peserta dipindahkan ke pertemuan pengganti.", +v.target);
      }}
    >
      <Field label="Peserta yang dipindahkan">
        <select value={b.id} onChange={(e) => setId(+e.target.value)}>
          {eligible.map((x) => (
            <option key={x.id} value={x.id}>
              {x.student.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Pertemuan pengganti">
        <select name="target" required defaultValue="" key={b.id}>
          <option value="">
            {options.length
              ? "Pilih pertemuan"
              : "Buat jadwal lain yang sesuai paket terlebih dahulu"}
          </option>
          {options.map((l) => (
            <option key={l.id} value={l.id}>
              {displayDate(l.date)} · {l.time} WIB · {l.coach}
            </option>
          ))}
        </select>
      </Field>
    </Form>
  );
}
