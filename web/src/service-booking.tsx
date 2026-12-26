import { useState } from "react";
import { dayInJakarta } from "../../shared/workflow";
import { api, type Plan, type Desk, displayDate, rupiah } from "./model";
import { Field, Form } from "./forms";
import { Panel, Table, StatusBadge, shortButton } from "./club-view";
import { invoiceStatus } from "./finance";
import { ServiceThumbnail } from "./service-thumbnail";
import { parseRupiah, RupiahInput } from "./rupiah-input";
import { coachConflict, reservationSchedule } from "./reservations";
export function ServiceBooking({
  plan,
  desk,
  saved,
}: {
  plan: Plan;
  desk: Desk;
  saved: (id: number) => Promise<void>;
}) {
  const [studentId, choose] = useState(""),
    [key] = useState(() => crypto.randomUUID());
  const student = desk.students.find((s) => String(s.id) === studentId);
  const [date, setDate] = useState(() => dayInJakarta());
  const [time, setTime] = useState("");
  const [coachId, setCoachId] = useState(0);
  const conflict = coachConflict(desk, plan, coachId, date, time);
  return (
    <Form
      label="Simpan booking layanan"
      submit={async (v) => {
        const r = await api<{ id: number }>("service-bookings", "POST", {
          requestKey: key,
          planId: plan.id,
          studentId: student?.id,
          name: v.name,
          guardian: v.guardian,
          phone: v.phone,
          date: v.date,
          time: v.time,
          coachId: v.coach ? +v.coach : undefined,
          location: v.location,
          notes: v.notes,
          amount: parseRupiah(v.amount),
        });
        await saved(r.id);
      }}
    >
      <div className="booking-service">
        <ServiceThumbnail plan={plan} />
        <div>
          <strong>{plan.name}</strong>
          <p>
            {plan.credits} sesi · {rupiah(plan.price)}
          </p>
        </div>
      </div>
      <Field label="Nominal tagihan (Rp)">
        <RupiahInput name="amount" defaultValue={plan.price} />
      </Field>
      <Field label="Ambil dari data murid">
        <select value={studentId} onChange={(e) => choose(e.target.value)}>
          <option value="">Peserta baru</option>
          {desk.students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · #{s.id}
            </option>
          ))}
        </select>
      </Field>
      <div key={studentId}>
        <Field label="Nama peserta">
          <input
            name="name"
            required
            defaultValue={student?.name}
            readOnly={!!student}
          />
        </Field>
        <Field label="Nama wali / pemesan">
          <input name="guardian" defaultValue={student?.guardian ?? ""} />
        </Field>
        <Field label="Nomor WhatsApp">
          <input
            type="tel"
            name="phone"
            required
            defaultValue={student?.contact?.phone}
          />
        </Field>
      </div>
      <p className="inset">
        Booking ini membuat invoice. Waktu yang diminta belum mengunci slot.
        Jadwalkan sesi dari detail invoice setelah profil murid tertaut.
      </p>
      <div className="pair">
        <Field label="Tanggal layanan">
          <input
            type="date"
            name="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Jam mulai (WIB)">
          <input
            type="time"
            name="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Pelatih">
        <select
          name="coach"
          value={coachId || ""}
          onChange={(e) => setCoachId(Number(e.target.value))}
        >
          <option value="">Ditentukan kemudian</option>
          {desk.coaches
            .filter((c) => c.active)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </select>
      </Field>
      {conflict && (
        <p role="alert" className="error">
          {conflict} Pilih waktu atau pelatih lain, atau simpan sebagai
          permintaan tanpa kepastian slot.
        </p>
      )}
      <Field label="Lokasi">
        <input name="location" defaultValue={desk.settings.location} required />
      </Field>
      <Field label="Catatan booking">
        <textarea name="notes" rows={2} />
      </Field>
    </Form>
  );
}
export function RecentBookings({
  desk,
  open,
}: {
  desk: Desk;
  open: (id: number) => void;
}) {
  const schedule = reservationSchedule(desk);
  return (
    <Panel title="Booking layanan terbaru">
      <Table
        rows={desk.invoices.filter((i) => i.reservation)}
        filters={[]}
        heads={[
          "Peserta",
          "Layanan",
          "Waktu permintaan",
          "Status jadwal",
          "Tagihan",
          "Status pembayaran",
          "",
        ]}
        empty="Belum ada booking layanan."
      >
        {(i) => (
          <tr key={i.id}>
            <td>{i.reservation!.name}</td>
            <td>{i.reservation!.plan}</td>
            <td>
              {displayDate(i.reservation!.date)} · {i.reservation!.time}
            </td>
            <td>{!i.cancelled ? schedule(i).label : "—"}</td>
            <td>{rupiah(i.amount)}</td>
            <td>
              <StatusBadge label={invoiceStatus(i)} />
            </td>
            <td>{shortButton("Detail pembayaran", () => open(i.id))}</td>
          </tr>
        )}
      </Table>
    </Panel>
  );
}
