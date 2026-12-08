import { TableFilters, options, FilterViews } from "./table-filters";
import { exportCsv } from "./export";
import { useState } from "react";
import { Banknote, CalendarClock, FileText, Wallet } from "lucide-react";
import { dayInJakarta } from "../../shared/workflow";
import { api, displayDate, rupiah, type Desk, type Invoice } from "./model";
import { Field, Form } from "./forms";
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
export function Finance({
  desk,
  open,
  create,
}: {
  desk: Desk;
  open: (id: number) => void;
  create: () => void;
}) {
  const [view, setView] = useState("Invoice");
  const [filter, setFilter] = useState(""),
    [search, setSearch] = useState("");
  const monthlyReceipts = desk.invoices
    .flatMap((i) => i.payments)
    .filter(
      (p) => !p.voidReason && p.date.startsWith(dayInJakarta().slice(0, 7)),
    );
  const revenue = monthlyReceipts.reduce((n, p) => n + p.amount, 0);
  const rows = desk.invoices
    .map((i) => {
      const p = desk.passes.find((p) => p.id === i.passId);
      const name =
        i.reservation?.name ??
        desk.students.find((s) => s.id === p?.studentId)?.name ??
        "—";
      return { i, pass: { name: i.reservation?.plan ?? p?.name ?? "—" }, name };
    })
    .filter(
      ({ i, pass, name }) =>
        (!filter || status(i) === filter) &&
        (invoiceNumber(i) + name + pass.name)
          .toLowerCase()
          .includes(search.toLowerCase()),
    );
  return (
    <>
      <FilterViews
        label="Tampilan keuangan"
        views={["Invoice", "Ringkasan pendapatan"]}
        value={view}
        change={setView}
      />
      {view === "Ringkasan pendapatan" ? (
        <>
          <Metrics
            items={[
              {
                name: "Penerimaan bulan ini",
                value: rupiah(revenue),
                icon: Banknote,
              },
              {
                name: "Pembayaran tercatat",
                value: monthlyReceipts.length,
                icon: FileText,
              },
              {
                name: "Menunggu pembayaran",
                value: desk.invoices.filter(
                  (i) => !i.cancelled && received(i) < i.amount,
                ).length,
                icon: Wallet,
              },
              {
                name: desk.demoPreview
                  ? "Estimasi biaya pelatih (demo)"
                  : "Estimasi biaya pelatih",
                value: desk.demoPreview ? rupiah(2100000) : "Belum diisi",
                icon: CalendarClock,
              },
            ]}
          />
          <div className="dashboard-panels">
            <Revenue desk={desk} />
            <Panel title="Data yang perlu disiapkan">
              <div className="portal-list">
                <div>
                  <strong>Tarif setiap layanan</strong>
                  <p>
                    Harga paket, trial, dan tarif satuan ada di Katalog Layanan.
                  </p>
                </div>
                <div>
                  <strong>Riwayat pembayaran</strong>
                  <p>
                    Pembayaran dan koreksi tercatat di masing-masing invoice.
                  </p>
                </div>
                <div>
                  <strong>Tarif pelatih</strong>
                  <p>Estimasi biaya memerlukan tarif per sesi atau per jam.</p>
                </div>
              </div>
            </Panel>
          </div>
        </>
      ) : (
        <Panel
          title="Daftar invoice"
          action={shortButton("Buat invoice", create)}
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
                ],
                rows.map(({ i, pass, name }) => [
                  invoiceNumber(i),
                  name,
                  pass.name,
                  i.issued,
                  i.due,
                  i.amount,
                  received(i),
                  status(i),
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
            {({ i, pass, name }) => (
              <tr key={i.id}>
                <td>
                  <button className="link invoice-number" onClick={() => open(i.id)}>
                    {invoiceNumber(i)}
                  </button>
                </td>
                <td>
                  {name}
                  <small>{pass.name}</small>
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
export function NewInvoice({
  desk,
  open,
  issue,
}: {
  desk: Desk;
  open: (id: number) => Promise<void>;
  issue: () => void;
}) {
  const available = desk.passes.filter(
    (p) => !desk.invoices.some((i) => i.passId === p.id && !i.cancelled),
  );
  const [id, setId] = useState(available[0]?.id);
  const p = available.find((x) => x.id === id);
  if (!p)
    return (
      <>
        <p className="inset">
          Setiap paket terbitan sudah memiliki invoice, atau belum ada paket
          murid. Aktifkan paket untuk membuat invoice baru.
        </p>
        {shortButton("Aktifkan paket murid", issue)}
      </>
    );
  return (
    <Form
      label="Terbitkan invoice"
      submit={async (v) => {
        const i = await api<Invoice>("invoices", "POST", {
          passId: Number(v.passId),
          amount: Number(v.amount),
          due: v.due,
        });
        await open(i.id);
      }}
    >
      <Field label="Paket tanpa invoice">
        <select
          name="passId"
          value={id}
          onChange={(e) => setId(+e.target.value)}
        >
          {available.map((p) => (
            <option key={p.id} value={p.id}>
              {desk.students.find((s) => s.id === p.studentId)?.name} · {p.name}{" "}
              #{p.id}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Tagihan murid ini (Rp)">
        <input
          key={id}
          name="amount"
          type="number"
          min="0"
          max="2000000000"
          required
          placeholder={String(p.price)}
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
  const unpaid = desk.invoices.filter(
    (i) => !i.cancelled && i.amount > received(i),
  );
  if (!unpaid.length)
    return (
      <>
        <p className="inset">Semua tagihan sudah lunas.</p>
        {shortButton("Buat invoice", create)}
      </>
    );
  return (
    <Form label="Lanjut ke pembayaran" submit={async (v) => open(+v.invoice)}>
      <Field label="Invoice yang dibayar">
        <select name="invoice">
          {unpaid.map((i) => {
            const pass = desk.passes.find((p) => p.id === i.passId);
            const student = desk.students.find((s) => s.id === pass?.studentId);
            return (
              <option key={i.id} value={i.id}>
                {invoiceNumber(i)} · {i.reservation?.name || student?.name} ·{" "}
                {rupiah(i.amount - received(i))}
              </option>
            );
          })}
        </select>
      </Field>
    </Form>
  );
}
export function InvoiceDetail({
  desk,
  invoice: i,
  pay = false,
  refresh,
}: {
  desk: Desk;
  invoice: Invoice;
  pay?: boolean;
  refresh: () => Promise<void>;
}) {
  const pass = desk.passes.find((p) => p.id === i.passId);
  const student = desk.students.find((s) => s.id === pass?.studentId);
  const r = i.reservation;
  const balance = invoiceBalance(i);
  const [action, setAction] = useState<"pay" | "cancel" | number | null>(
      pay ? "pay" : null,
    ),
    [key, setKey] = useState(() => crypto.randomUUID());
  const saved = async () => {
    await refresh();
    setAction(null);
    setKey(crypto.randomUUID());
  };
  return (
    <>
      <article className="invoice-print">
        <header>
          <img src="/fsc-logo.webp" alt="" width="96" />
          <div>
            <b>{desk.settings.name}</b>
            <h2>{invoiceNumber(i)}</h2>
            <StatusBadge label={status(i)} />
          </div>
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
            {displayDate(r.date)} · {r.time} WIB · {r.location}
            <br />
            {r.coach || "Pelatih belum ditentukan"} · WhatsApp {r.phone}
            {r.notes && <small>{r.notes}</small>}
          </p>
        )}
        <div className="invoice-totals">
          <span>
            Tagihan <b>{rupiah(i.amount)}</b>
          </span>
          <span>
            Diterima <b>{rupiah(received(i))}</b>
          </span>
          <span>
            Sisa tagihan <b>{rupiah(i.cancelled ? 0 : balance)}</b>
          </span>
        </div>
        {i.cancelled && <p>Alasan pembatalan: {i.cancelled}</p>}
        <h3>Riwayat pembayaran</h3>
        {i.payments.length ? (
          i.payments.map((p) => (
            <div className="pass" key={p.id}>
              <div>
                <b>
                  {rupiah(p.amount)} · {p.method}
                </b>
                <small>
                  {displayDate(p.date)} {p.reference && " · " + p.reference}
                </small>
                {p.voidReason && <small>Dikoreksi · {p.voidReason}</small>}
              </div>
              {!p.voidReason && !i.cancelled && (
                <button
                  className="link no-print"
                  onClick={() => setAction(p.id)}
                >
                  Koreksi
                </button>
              )}
            </div>
          ))
        ) : (
          <p>Belum ada pembayaran tercatat.</p>
        )}
      </article>
      <div className="toolbar no-print">
        {shortButton("Cetak invoice", () => window.print())}
        {(r?.phone || student?.contact.phone) && (
          <a
            className="secondary"
            target="_blank"
            rel="noreferrer"
            href={
              "https://wa.me/" +
              (r?.phone ?? student?.contact.phone) +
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
            Bagikan via WhatsApp
          </a>
        )}
        {!i.cancelled &&
          balance > 0 &&
          shortButton("Catat pembayaran", () => setAction("pay"))}
        {!i.cancelled &&
          !received(i) &&
          shortButton("Batalkan invoice", () => setAction("cancel"))}
      </div>
      {r && !pass && !i.cancelled && (
        <details>
          <summary>Tautkan booking ke profil murid</summary>
          <Form
            label="Aktifkan paket untuk murid"
            submit={async (v) => {
              await api("invoices/" + i.id + "/enroll", "POST", {
                studentId: +v.student,
              });
              await saved();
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
      {action === "pay" && (
        <Form
          key={key}
          label="Simpan pembayaran"
          submit={async (v) => {
            await api("invoices/" + i.id + "/payments", "POST", {
              amount: +v.amount,
              date: v.date,
              method: v.method,
              reference: v.reference,
              requestKey: key,
            });
            await saved();
          }}
        >
          <Field label="Nominal diterima (Rp)">
            <input
              type="number"
              name="amount"
              required
              min="1"
              max={balance}
              defaultValue={balance}
            />
          </Field>
          <div className="pair">
            <Field label="Tanggal penerimaan">
              <input
                type="date"
                name="date"
                required
                defaultValue={dayInJakarta()}
                max={dayInJakarta()}
              />
            </Field>
            <Field label="Metode pembayaran">
              <select name="method">
                {["Transfer", "Tunai", "QRIS", "Lainnya"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Referensi pembayaran (opsional)">
            <input name="reference" />
          </Field>
        </Form>
      )}
      {(action === "cancel" || typeof action === "number") && (
        <Form
          label={
            action === "cancel" ? "Konfirmasi pembatalan" : "Konfirmasi koreksi"
          }
          submit={async (v) => {
            await api(
              action === "cancel"
                ? "invoices/" + i.id + "/cancel"
                : "payments/" + action + "/void",
              "PUT",
              { reason: v.reason },
            );
            await saved();
          }}
        >
          <Field
            label={
              action === "cancel"
                ? "Alasan pembatalan invoice"
                : "Alasan membatalkan catatan penerimaan"
            }
          >
            <textarea required name="reason" />
          </Field>
        </Form>
      )}
      {action !== null && shortButton("Tutup formulir", () => setAction(null))}
    </>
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
