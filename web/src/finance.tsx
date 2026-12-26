import { PayrollSummary, Expenses } from "./payroll";
import { TableFilters, options, FilterViews } from "./table-filters";
import { exportCsv } from "./export";
import { useEffect, useMemo, useRef, useState } from "react";
import { PaymentEntry, PaymentHistory } from "./invoice-payments";
import {
  ChevronRight,
  CreditCard,
  Plus,
  Trash2,
  Banknote,
  CalendarClock,
  FileText,
  MessageCircle,
  Printer,
  Wallet,
} from "lucide-react";
import { dayInJakarta } from "../../shared/workflow";
import {
  api,
  defaultBillAmount,
  displayDate,
  memberNumber,
  rupiah,
  type Desk,
  type Invoice,
} from "./model";
import { BillingPicker, type BillingChoice } from "./billing-picker";
import { Field, Form } from "./forms";
import { parseRupiah, RupiahInput } from "./rupiah-input";
import { reservationSchedule } from "./reservations";
import { Metrics, Panel, Table, StatusBadge, shortButton } from "./club-view";

export const invoiceNumber = (i: Invoice) =>
  "INV-FSC-" + i.issued.slice(0, 4) + "-" + String(i.id).padStart(4, "0");
const received = (i: Invoice) =>
  i.payments.reduce((n, p) => n + (p.voidReason ? 0 : p.amount), 0);
export const invoiceBalance = (i: Invoice) =>
  i.cancelled ? 0 : i.amount - received(i);
function status(i: Invoice) {
  if (i.cancelled) return "Dibatalkan";
  const paid = received(i);
  if (paid === i.amount) return "Lunas";
  if (i.due < dayInJakarta()) return "Jatuh tempo";
  return paid ? "Sebagian" : "Belum dibayar";
}
export { status as invoiceStatus };
// Historical invoices still refer to their original pass and student.
function billingProfiles(desk: Desk) {
  return {
    students: new Map(
      [...desk.students, ...(desk.removed?.students ?? [])].map((s) => [
        s.id,
        s,
      ]),
    ),
    passes: new Map(
      [...desk.passes, ...(desk.removed?.passes ?? [])].map((p) => [p.id, p]),
    ),
  };
}
export function Finance({
  desk,
  reload,
  receive,
  open,
  create,
}: {
  desk: Desk;
  reload: () => Promise<void>;
  receive: () => void;
  open: (id: number) => void;
  create: () => void;
}) {
  const [view, setView] = useState("Pembayaran");
  const [filter, setFilter] = useState(""),
    [search, setSearch] = useState("");
  const monthlyReceipts = desk.invoices
    .flatMap((i) => i.payments)
    .filter(
      (p) => !p.voidReason && p.date.startsWith(dayInJakarta().slice(0, 7)),
    );
  const revenue = monthlyReceipts.reduce((n, p) => n + p.amount, 0);
  const month = dayInJakarta().slice(0, 7);
  const profiles = useMemo(() => billingProfiles(desk), [desk]);
  const outgoing = desk.payrolls
    .filter((p) => p.expense?.date.startsWith(month))
    .reduce((sum, p) => sum + p.amount, 0);
  const pending = desk.payrolls
    .filter((p) => !p.expense)
    .reduce((sum, p) => sum + p.amount, 0);
  const rows = desk.invoices
    .map((i) => {
      const p = i.passId === null ? undefined : profiles.passes.get(i.passId);
      const student = p && profiles.students.get(p.studentId);
      const name = i.reservation?.name ?? student?.name ?? "—";
      const memberId = student ? memberNumber(student) : "";
      return { i, plan: i.reservation?.plan ?? p?.name ?? "—", name, student, memberId };
    })
    .filter(
      ({ i, plan, name, student, memberId }) =>
        (!filter || status(i) === filter) &&
        [invoiceNumber(i), name, plan, student?.name, memberId]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    );
  return (
    <>
      <FilterViews
        label="Tampilan keuangan"
        views={["Pembayaran", "Rekap penggajian", "Pengeluaran", "Ringkasan"]}
        value={view}
        change={setView}
      />
      {view === "Rekap penggajian" ? (
        <PayrollSummary desk={desk} reload={reload} />
      ) : view === "Ringkasan" || view === "Pengeluaran" ? (
        <>
          <Metrics
            items={[
              {
                name: "Penerimaan bulan ini",
                value: rupiah(revenue),
                icon: Banknote,
              },
              {
                name: "Pengeluaran bulan ini",
                value: rupiah(outgoing),
                icon: FileText,
              },
              {
                name: "Saldo bersih bulan ini",
                value: rupiah(revenue - outgoing),
                icon: Wallet,
              },
              {
                name: "Honor belum dibayar",
                value: rupiah(pending),
                icon: CalendarClock,
              },
            ]}
          />
          {view === "Pengeluaran" ? (
            <Expenses desk={desk} />
          ) : (
            <Revenue desk={desk} />
          )}
        </>
      ) : (
        <Panel
          title="Tagihan dan pembayaran"
          action={
            <div className="head-actions">
              {shortButton("Buat invoice", create, "accent")}
              <button className="primary" onClick={receive}>
                Tambah transaksi
              </button>
            </div>
          }
        >
          <Metrics
            items={[
              {
                name: "Total invoice",
                value: desk.invoices.length,
                icon: FileText,
              },
              {
                name: "Nilai lunas",
                value: rupiah(
                  desk.invoices.reduce(
                    (n, i) => n + (status(i) === "Lunas" ? i.amount : 0),
                    0,
                  ),
                ),
                icon: Banknote,
              },
              {
                name: "Belum dibayar",
                value: rupiah(
                  desk.invoices.reduce(
                    (n, i) => n + (i.cancelled ? 0 : i.amount - received(i)),
                    0,
                  ),
                ),
                icon: Wallet,
              },
              {
                name: "Jatuh tempo",
                value: desk.invoices.filter((i) => status(i) === "Jatuh tempo")
                  .length,
                icon: CalendarClock,
                selected: filter === "Jatuh tempo",
                go: () =>
                  setFilter(filter === "Jatuh tempo" ? "" : "Jatuh tempo"),
              },
            ]}
          />
          <TableFilters
            hint="Cari nomor invoice, murid, atau paket"
            search={search}
            changeSearch={setSearch}
            fields={[
              {
                label: "Status pembayaran",
                all: "Semua status",
                value: filter,
                change: setFilter,
                options: options([
                  "Belum dibayar",
                  "Sebagian",
                  "Lunas",
                  "Jatuh tempo",
                  "Dibatalkan",
                ]),
              },
            ]}
            count={rows.length}
            unit="invoice"
            onExport={() =>
              exportCsv(
                "invoice",
                [
                  "Invoice",
                  "Murid",
                  "Paket",
                  "Terbit",
                  "Jatuh tempo",
                  "Tagihan",
                  "Diterima",
                  "Status",
                  "Profil murid",
                  "ID anggota",
                ],
                rows.map(({ i, plan, name, student, memberId }) => [
                  invoiceNumber(i),
                  name,
                  plan,
                  i.issued,
                  i.due,
                  i.amount,
                  received(i),
                  status(i),
                  student?.name ?? "",
                  memberId,
                ]),
              )
            }
          />
          <Table
            rows={rows}
            filters={[search, filter]}
            heads={[
              "Nomor invoice",
              "Murid / paket",
              "Jatuh tempo",
              "Tagihan",
              "Diterima",
              "Status",
            ]}
            empty={!rows.length ? "Belum ada invoice yang cocok." : undefined}
          >
            {({ i, plan, name, student, memberId }) => (
              <tr key={i.id}>
                <td>
                  <button
                    className="link invoice-number"
                    onClick={() => open(i.id)}
                  >
                    {invoiceNumber(i)}
                  </button>
                </td>
                <td>
                  {name}
                  {student && student.name !== name && (
                    <small>Profil · {student.name} · {memberId}</small>
                  )}
                  <small>{plan}</small>
                </td>
                <td>{displayDate(i.due)}</td>
                <td>{rupiah(i.amount)}</td>
                <td>{rupiah(received(i))}</td>
                <td>
                  <StatusBadge label={status(i)} />
                </td>
              </tr>
            )}
          </Table>
        </Panel>
      )}
    </>
  );
}
function phoneKeywords(phone?: string) {
  if (!phone) return [];
  const digits = phone.replace(/\D/g, "").replace(/^0/, "62");
  return [digits, digits.replace(/^62/, "0")];
}

export function NewInvoice({
  desk,
  initialPassId,
  open,
  issue,
}: {
  desk: Desk;
  initialPassId?: number;
  open: (id: number) => Promise<void>;
  issue: () => void;
}) {
  const options = useMemo(() => {
    const billed = new Set(
      desk.invoices.filter((i) => !i.cancelled).map((i) => i.passId),
    );
    const students = new Map(desk.students.map((s) => [s.id, s]));
    return desk.passes
      .filter(
        (p) =>
          !billed.has(p.id) &&
          (initialPassId === undefined || p.id === initialPassId),
      )
      .map((p): BillingChoice => {
        const student = students.get(p.studentId);
        return {
          id: p.id,
          name: student?.name ?? "Murid #" + p.studentId,
          reference: student ? memberNumber(student) : "Paket",
          plan: p.name + " #" + p.id,
          date: "Mulai " + displayDate(p.start),
          amount: defaultBillAmount(p),
          keywords: phoneKeywords(student?.contact?.phone),
        };
      });
  }, [desk, initialPassId]);
  const [id, setId] = useState(initialPassId);
  const selected = options.find((o) => o.id === id);
  if (!options.length && initialPassId !== undefined)
    return (
      <p className="inset">
        Paket ini sudah memiliki invoice atau tidak tersedia.
      </p>
    );
  if (!options.length)
    return (
      <>
        <p className="inset">
          Setiap paket terbitan sudah memiliki invoice, atau belum ada paket
          murid. Aktifkan paket untuk membuat invoice baru.
        </p>
        {shortButton("Aktifkan paket murid", issue, "success")}
      </>
    );
  return (
    <Form
      label="Terbitkan invoice"
      disabled={!selected}
      submit={async (v) => {
        if (!selected) return;
        const i = await api<Invoice>("invoices", "POST", {
          passId: selected.id,
          amount: parseRupiah(v.amount),
          due: v.due,
        });
        await open(i.id);
      }}
    >
      <BillingPicker
        options={options}
        selected={selected}
        onSelect={setId}
        locked={initialPassId !== undefined}
      />
      <div className="pair">
        <Field label="Tagihan murid ini (Rp)">
          <RupiahInput
            key={selected?.id}
            name="amount"
            disabled={!selected}
            defaultValue={selected?.amount}
          />
        </Field>
        <Field label="Jatuh tempo">
          <input
            type="date"
            name="due"
            required
            min={dayInJakarta()}
            defaultValue={dayInJakarta()}
          />
        </Field>
      </div>
    </Form>
  );
}
export function SelectPayment({
  desk,
  open,
  create,
}: {
  desk: Desk;
  open: (id: number) => void;
  create: () => void;
}) {
  const unpaid = useMemo(() => {
    const { students, passes } = billingProfiles(desk);
    return desk.invoices.flatMap((i): BillingChoice[] => {
      const balance = invoiceBalance(i);
      if (balance <= 0) return [];
      const pass = i.passId === null ? undefined : passes.get(i.passId);
      const student = pass && students.get(pass.studentId);
      const booking = i.reservation;
      return [
        {
          id: i.id,
          name: booking?.name || student?.name || "Peserta",
          reference: invoiceNumber(i),
          plan: booking?.plan ?? pass?.name ?? "Layanan",
          date: "Jatuh tempo " + displayDate(i.due),
          amount: balance,
          keywords: [
            ...(student ? [student.name, memberNumber(student)] : []),
            ...phoneKeywords(student?.contact?.phone),
            ...phoneKeywords(booking?.phone),
          ],
        },
      ];
    });
  }, [desk]);
  const [id, setId] = useState<number>();
  const selected = unpaid.find((o) => o.id === id);
  if (!unpaid.length)
    return (
      <>
        <p className="inset">Semua tagihan sudah lunas.</p>
        {shortButton("Buat invoice", create, "primary")}
      </>
    );
  return (
    <Form
      label="Lanjut ke pembayaran"
      disabled={!selected}
      submit={async () => {
        if (selected) open(selected.id);
      }}
    >
      <BillingPicker
        payment
        options={unpaid}
        selected={selected}
        onSelect={setId}
      />
    </Form>
  );
}
export function InvoiceDetail({
  desk,
  invoice: i,
  pay = false,
  refresh,
  schedule,
}: {
  desk: Desk;
  invoice: Invoice;
  pay?: boolean;
  refresh: () => Promise<void>;
  schedule: (passId: number) => void;
}) {
  const { students, passes } = useMemo(() => billingProfiles(desk), [desk]);
  const pass = i.passId === null ? undefined : passes.get(i.passId);
  const student = pass && students.get(pass.studentId);
  const r = i.reservation;
  const booking = useMemo(
    () => r && !i.cancelled ? reservationSchedule(desk)(i) : null,
    [desk, i, r],
  );
  const balance = invoiceBalance(i);
  const [action, setAction] = useState<"cancel" | number | null>(null);
  const [message, setMessage] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<HTMLElement>(null);
  const correcting = i.payments.find((p) => p.id === action);
  function focusPayment() {
    const field = amountRef.current;
    if (!field) return;
    field.focus({ preventScroll: true });
    field.select();
    field.closest("section")?.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    if (!pay) return;
    const frame = requestAnimationFrame(focusPayment);
    return () => cancelAnimationFrame(frame);
  }, [pay]);
  const saved = async (notice: string) => {
    await refresh();
    setAction(null);
    setMessage(notice);
    requestAnimationFrame(() =>
      historyRef.current?.scrollIntoView({ block: "nearest" }),
    );
  };
  return (
    <article className="invoice-print">
      <header>
        <img src="/fsc-logo.webp" alt="" width="76" />
        <div>
          <b>{desk.settings.name}</b>
          <h2>{invoiceNumber(i)}</h2>
        </div>
        <StatusBadge label={status(i)} />
      </header>
      <dl className="fact-grid">
        <div>
          <dt>Ditagihkan kepada</dt>
          <dd>{r?.name ?? student?.name}</dd>
        </div>
        <div>
          <dt>Paket</dt>
          <dd>
            {r?.plan ?? pass?.name} · {r?.credits ?? pass?.credits} sesi
          </dd>
        </div>
        <div>
          <dt>Terbit</dt>
          <dd>{displayDate(i.issued)}</dd>
        </div>
        <div>
          <dt>Jatuh tempo</dt>
          <dd>{displayDate(i.due)}</dd>
        </div>
      </dl>
      {r && (
        <p className="inset">
          <span>
            Permintaan · {displayDate(r.date)} · {r.time} WIB · {r.location}
          </span>{" "}
          <span>
            {r.coach || "Pelatih belum ditentukan"} · WhatsApp {r.phone}
          </span>
          {r.notes && <small>{r.notes}</small>}
        </p>
      )}
      {r && student && (
        <p className="no-print">
          Profil tertaut · <b>{student.name}</b> · {memberNumber(student)}
        </p>
      )}
      {booking && (
        <div className="inset">
          <strong>{booking.label}</strong>
          {booking.lesson ? (
            <span>
              {displayDate(booking.lesson.date)} · {booking.lesson.time} WIB ·{" "}
              {booking.lesson.coach} · {booking.lesson.location}
            </span>
          ) : (
            <span>Slot latihan belum dikonfirmasi.</span>
          )}
          {booking.pass && action === null && (
            <button
              className="secondary no-print"
              type="button"
              data-tone="accent"
              onClick={() => schedule(booking.pass.id)}
            >
              Jadwalkan sesi
            </button>
          )}
        </div>
      )}
      <div className="invoice-totals">
        <span>
          Tagihan <b>{rupiah(i.amount)}</b>
        </span>
        <span>
          Diterima <b>{rupiah(received(i))}</b>
        </span>
        <span>
          Sisa tagihan <b>{rupiah(balance)}</b>
        </span>
      </div>
      {i.cancelled && (
        <p>
          Alasan pembatalan · {i.cancelled}
          {pass && " Pembatalan invoice tidak mengubah paket atau jadwal murid."}
        </p>
      )}
      <div className="payment-heading no-print">
        <CreditCard size={20} aria-hidden />
        <div>
          <h3>Pembayaran</h3>
          <p>
            {balance > 0 && action === null
              ? "Untuk cicilan, isi nominal sesuai jumlah yang diterima."
              : "Lihat transaksi yang tercatat pada invoice ini."}
          </p>
          {balance > 0 && i.payments.length > 0 && (
            <button
              className="link payment-to-history"
              type="button"
              onClick={() => {
                historyRef.current?.focus({ preventScroll: true });
                historyRef.current?.scrollIntoView({ block: "start" });
              }}
            >
              Lihat riwayat ({i.payments.length})
            </button>
          )}
        </div>
      </div>
      <div
        className="invoice-actions no-print"
        role="group"
        aria-label="Aksi invoice"
      >
        <button
          type="button"
          className="secondary"
          aria-label="Cetak invoice"
          title="Cetak invoice"
          onClick={() => window.print()}
        >
          <Printer size={16} aria-hidden="true" />
          Cetak invoice
        </button>
        {(r?.phone || student?.contact?.phone) && (
          <a
            className="secondary"
            data-tone="success"
            aria-label="Bagikan via WhatsApp"
            title="Bagikan via WhatsApp"
            target="_blank"
            rel="noreferrer"
            href={
              "https://wa.me/" +
              (r?.phone ?? student?.contact?.phone) +
              "?text=" +
              encodeURIComponent(
                "Invoice " +
                  invoiceNumber(i) +
                  " · " +
                  desk.settings.name +
                  "\n" +
                  (r?.name ?? student?.name) +
                  " · " +
                  (r?.plan ?? pass?.name) +
                  "\nTagihan " +
                  rupiah(i.amount) +
                  " · " +
                  status(i) +
                  "\nJatuh tempo " +
                  displayDate(i.due),
              )
            }
          >
            <MessageCircle size={16} aria-hidden="true" />
            Bagikan via WhatsApp
          </a>
        )}
        {action === null && balance > 0 && (
          <button type="button" className="primary" onClick={focusPayment}>
            <Plus size={17} aria-hidden /> Catat pembayaran
          </button>
        )}
        {action === null && !i.cancelled && !received(i) && (
          <button
            type="button"
            className="secondary"
            data-tone="danger"
            onClick={() => setAction("cancel")}
          >
            <Trash2 size={16} aria-hidden="true" />
            Batalkan invoice
          </button>
        )}
      </div>
      {r && !pass && !i.cancelled && (
        <details className="invoice-link no-print" hidden={action !== null}>
          <summary>
            <ChevronRight size={17} aria-hidden /> Tautkan booking ke profil
            murid
          </summary>
          <p>
            Menautkan profil akan mengaktifkan paket murid. Pembayaran bisa
            dicatat tanpa menautkan profil.
          </p>
          <Form
            label="Aktifkan paket untuk murid"
            tone="success"
            submit={async (v) => {
              await api("invoices/" + i.id + "/enroll", "POST", {
                studentId: +v.student,
              });
              await refresh();
            }}
          >
            <Field label="Profil murid terdaftar">
              <select name="student" required defaultValue="">
                <option value="">Pilih murid</option>
                {desk.students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · #{s.id}
                  </option>
                ))}
              </select>
            </Field>
          </Form>
        </details>
      )}
      <div className="payment-grid">
        {balance > 0 && (
          <PaymentEntry
            key={balance}
            hidden={action !== null}
            invoiceId={i.id}
            balance={balance}
            program={r?.program ?? pass?.program ?? "Paket latihan"}
            amountRef={amountRef}
            saved={saved}
          />
        )}
        {action !== null && (
          <section className="payment-confirmation no-print">
            <h3>
              <Trash2 size={18} aria-hidden />
              {correcting ? "Koreksi pembayaran" : "Batalkan invoice"}
            </h3>
            {correcting ? (
              <p>
                Pembayaran <b>{rupiah(correcting.amount)}</b> pada{" "}
                {displayDate(correcting.date)} akan dikeluarkan dari total
                penerimaan.
              </p>
            ) : (
              <p>
                Invoice <b>{invoiceNumber(i)}</b> untuk{" "}
                {r?.name ?? student?.name} akan dibatalkan.
                {pass && (
                  <strong>
                    {" "}Paket dan jadwal murid tetap tersimpan. Bila pesanan
                    juga batal, periksa jadwal dan keanggotaan murid.
                  </strong>
                )}
              </p>
            )}
            <Form
              key={action}
              tone="danger"
              onClose={() => setAction(null)}
              label={
                action === "cancel"
                  ? "Konfirmasi pembatalan"
                  : "Konfirmasi koreksi"
              }
              submit={async (v) => {
                await api(
                  action === "cancel"
                    ? "invoices/" + i.id + "/cancel"
                    : "payments/" + action + "/void",
                  "PUT",
                  { reason: v.reason },
                );
                await saved(
                  action === "cancel"
                    ? "Invoice dibatalkan."
                    : "Pembayaran dikoreksi.",
                );
              }}
            >
              <Field
                label={
                  action === "cancel"
                    ? "Alasan pembatalan invoice"
                    : "Alasan membatalkan catatan penerimaan"
                }
              >
                <textarea
                  autoFocus
                  required
                  name="reason"
                  rows={3}
                  maxLength={3000}
                />
              </Field>
            </Form>
          </section>
        )}
        <PaymentHistory
          historyRef={historyRef}
          invoice={i}
          message={message}
          correct={action === null ? setAction : undefined}
        />
      </div>
    </article>
  );
}

function Revenue({ desk }: { desk: Desk }) {
  const today = dayInJakarta();
  const [end, setEnd] = useState(today.slice(0, 7));
  const [period, choose] = useState("Bulanan");
  const payments = desk.invoices.flatMap((i) =>
    i.payments.filter((p) => !p.voidReason),
  );
  const buckets = Array.from({ length: 6 }, (_, idx) => {
    const month = new Date(
      Date.UTC(+end.slice(0, 4), +end.slice(5, 7) - 6 + idx, 1),
    )
      .toISOString()
      .slice(0, 7);
    const key =
      period === "Bulanan" ? month : String(Number(end.slice(0, 4)) - 5 + idx);
    return {
      month: key,
      total: payments
        .filter((p) => p.date.startsWith(key))
        .reduce((sum, p) => sum + p.amount, 0),
    };
  });
  const max = Math.max(1, ...buckets.map((b) => b.total));
  return (
    <Panel
      title="Tren pendapatan"
      sub="Berdasarkan pembayaran yang diterima."
      action={
        <label>
          Bulan akhir{" "}
          <input
            aria-label="Bulan akhir"
            type="month"
            value={end}
            onChange={(e) => {
              if (e.target.value) setEnd(e.target.value);
            }}
          />
        </label>
      }
    >
      <FilterViews
        label="Periode pendapatan"
        views={["Bulanan", "Tahunan"]}
        value={period}
        change={choose}
      />
      <div className="monthly-revenue">
        {buckets.map((b) => (
          <div key={b.month}>
            <span>
              {period === "Tahunan"
                ? b.month
                : new Intl.DateTimeFormat("id-ID", {
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(b.month + "-01T00:00:00Z"))}
            </span>
            <div className="rail">
              <i style={{ width: (b.total / max) * 100 + "%" }} />
            </div>
            <b>{rupiah(b.total)}</b>
          </div>
        ))}
      </div>
    </Panel>
  );
}
